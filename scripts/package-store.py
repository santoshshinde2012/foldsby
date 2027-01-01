"""Validate an existing production build and package it separately from listing assets."""
from base64 import b64encode
from hashlib import sha256
from html import escape
from pathlib import Path
from struct import unpack
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json
import re

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
STORE = ROOT / "store"
REQUIRED_APIS = ("bookmarks", "storage", "scripting", "sidePanel", "contextMenus")


def require(ok: bool, message: str) -> None:
    if not ok:
        raise ValueError(message)


def png(path: Path, size: tuple[int, int], color: int = 2) -> None:
    data = path.read_bytes()
    require(data[:8] == b"\x89PNG\r\n\x1a\n", f"Expected a PNG at {path}")
    require(unpack(">IIBB", data[16:26]) == (*size, 8, color), f"Invalid artwork at {path}")


def zip_bytes(files: dict[str, bytes], target: Path) -> None:
    # Consistent timestamps, modes and ordering make archive comparisons meaningful.
    temp = target.with_suffix(".zip.tmp")
    with ZipFile(temp, "w") as archive:
        for name, data in sorted(files.items()):
            item = ZipInfo(name)
            item.external_attr = 0o100644 << 16
            archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(temp) as archive:
        require(archive.testzip() is None, f"Invalid archive {target.name}")
        require(set(archive.namelist()) == set(files), "Unexpected ZIP entries")
        for name, data in files.items():
            require(archive.read(name) == data, f"Mismatch in {name}")
    temp.replace(target)
    print(target.name, len(files), "files", sha256(target.read_bytes()).hexdigest())


def policy_html(source: str) -> bytes:
    """Render only the heading, paragraph, list and inline syntax in docs/privacy.md."""
    def inline(text: str) -> str:
        value = escape(" ".join(line.strip() for line in text.splitlines()))
        value = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", value)
        value = re.sub(r"`([^`]+)`", r"<code>\1</code>", value)
        return re.sub(r"\[([^\]]+)\]\((https://[^\s)]+)\)", r'<a href="\2">\1</a>', value)

    blocks = []
    for block in source.strip().split("\n\n"):
        if block.startswith("## "):
            blocks.append(f"<h2>{inline(block[3:])}</h2>")
        elif block.startswith("# "):
            blocks.append(f"<h1>{inline(block[2:])}</h1>")
        elif block.startswith("- "):
            items = [f"<li>{inline(item)}</li>" for item in block[2:].split("\n- ")]
            blocks.append("<ul>" + "".join(items) + "</ul>")
        else:
            blocks.append(f"<p>{inline(block)}</p>")
    template = (ROOT / "scripts/privacy-page.html").read_text(encoding="utf8")
    require(template.count("FOLDSBY_POLICY") == 1, "Missing privacy placeholder")
    return template.replace("FOLDSBY_POLICY", "\n".join(blocks)).encode()


def media_files() -> dict[str, bytes]:
    """Keep optional store media outside the extension archive."""
    media = STORE / "demo"
    png(media / "foldsby-poster.png", (1920, 1080))
    alternates = [STORE / "alternates" / name for name in ("save.png", "topic-search.png")]
    for path in alternates:
        png(path, (1280, 800))
    paths = [media / name for name in (
        "foldsby-demo.mp4", "foldsby-demo.srt", "foldsby-poster.png", "youtube.txt"
    )]
    files = {path.relative_to(ROOT).as_posix(): path.read_bytes() for path in paths + alternates}
    video = files["store/demo/foldsby-demo.mp4"]
    require(video[4:8] == b"ftyp" and b"moov" in video and b"mdat" in video, "Invalid MP4 demo")
    subtitles = files["store/demo/foldsby-demo.srt"].decode()
    require(subtitles.startswith("1\n00:00:00,000 --> ") and "Foldsby" in subtitles,
            "Check English captions")
    title, description = files["store/demo/youtube.txt"].decode().strip().split("\n\n", 1)
    require(0 < len(title) <= 100 and 0 < len(description) <= 5000, "Check video copy")
    return files


def caption_cues(source: bytes) -> list[tuple[float, float, str]]:
    """Read the demo's numbered SRT cues so the guide works directly from disk."""
    def seconds(stamp: str) -> float:
        hours, minutes, rest = stamp.split(":")
        return int(hours) * 3600 + int(minutes) * 60 + float(rest.replace(",", "."))

    cues = []
    for block in source.decode("utf-8-sig").replace("\r\n", "\n").strip().split("\n\n"):
        _, times, text = block.split("\n", 2)
        start, end = map(seconds, times.split(" --> "))
        require(0 <= start < end and bool(text.strip()), f"Invalid English caption at {times}")
        cues.append((start, end, text))
    return cues


def review_guide(kit: dict[str, bytes], version: str, installer: str,
                 listing: dict[str, dict[str, str]], shots: list[Path]) -> bytes:
    """Use the same localized metadata and answers that will be handed to the reviewer."""
    privacy = kit["store/permissions.md"].decode()
    fields = re.findall(r"^## ([^\n]+)\n(?:(?!^## ).)*?^> ([^\n]+)$", privacy, re.M | re.S)
    labels = ["Single purpose", *REQUIRED_APIS, "Optional host permissions", "Remote code"]
    require([label for label, _ in fields] == labels, "Check privacy field names")
    require(all(0 < len(body) <= 1000 for _, body in fields), "Check privacy answer length")
    review = kit["store/reviewer-notes.txt"].decode().strip()
    require(0 < len(review) <= 1000, "Check reviewer instructions")
    for path in ("docs/privacy.md", "store/README.md", "store/permissions.md", "store/whats-new.txt"):
        require(version in kit[path].decode(), f"Update version in {path}")
    for path in ("docs/privacy.md", "store/whats-new.txt"):
        require("contextMenus" in kit[path].decode(), f"Disclose contextMenus in {path}")
    require(all(listing["en"][field] in kit["store/README.md"].decode()
                for field in ("title", "summary")), "Update listing metadata in the store guide")
    # Use the publisher's upload order and captions in both the guide and gallery.
    captions = dict(re.findall(r"\(screenshots/([^)]+)\)\s*\|\s*([^|\n]+?)\s*\|",
                               kit["store/README.md"].decode()))
    require(list(captions) == [shot.name for shot in shots], "Check screenshot order and captions")
    video_title, video_copy = kit["store/demo/youtube.txt"].decode().strip().split("\n\n", 1)
    data = {"version": version, "installer": installer, "digest": sha256(kit[installer]).hexdigest(),
            "apiCount": len(REQUIRED_APIS), "listing": listing, "fields": fields,
            "shots": list(captions), "captions": list(captions.values()),
            "videoTitle": video_title, "videoCopy": video_copy,
            "videoCues": caption_cues(kit["store/demo/foldsby-demo.srt"]),
            "changes": kit["store/whats-new.txt"].decode().strip(), "review": review}
    template = (ROOT / "scripts/store-guide.html").read_text(encoding="utf8")
    require(template.count("FOLDSBY_LISTING_DATA") == 1 and template.count("FOLDSBY_FONT") == 1,
            "Missing store guide placeholder")
    font = (ROOT / "src/ui/fonts/geist-latin.woff2").read_bytes()
    template = template.replace("FOLDSBY_FONT", b64encode(font).decode())
    return template.replace("FOLDSBY_LISTING_DATA", escape(json.dumps(data, ensure_ascii=False))).encode()


def package() -> None:
    manifest = json.loads((DIST / "manifest.json").read_bytes())
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    require(manifest["version"] == version and manifest["manifest_version"] == 3, "Build first")
    require(manifest.get("minimum_chrome_version") == "116", "Review Chrome compatibility")
    require(manifest.get("default_locale") == "en", "Review listing language")
    require(not manifest.get("web_accessible_resources"), "Review exposed extension resources")
    require(sorted(manifest["permissions"]) == sorted(REQUIRED_APIS), "Check disclosures")
    require(not manifest.get("host_permissions"), "Host access must stay optional")
    require(set(manifest["optional_host_permissions"]) == {"https://*/*", "http://*/*"}, "Check host access")
    require(manifest.get("omnibox") == {"keyword": "fb"}, "Check omnibox")
    require(manifest.get("side_panel") == {"default_path": "src/bookmarks-local/index.html"}, "Check side panel")
    policy = manifest["content_security_policy"]["extension_pages"]
    require(all(rule in policy.split("; ") for rule in (
        "connect-src 'none'", "script-src 'self'", "font-src 'self'")), "Check CSP")
    require(not {"key", "externally_connectable", "content_scripts", "optional_permissions",
                 "update_url"} & manifest.keys(), "Unexpected manifest change")
    files = {}
    allowed = re.compile(
        r"(?:manifest\.json|(?:worker|bookmarks)\.js|src/bookmarks-local/index\.html|"
        r"assets/(?:[\w-]+\.css|[\w-]+\.js)|"
        r"assets/geist-latin(?:-ext)?-[\w-]+\.woff2|fonts/OFL\.txt|"
        r"icons/icon-(?:16|32|48|128)\.png|_locales/\w+/messages\.json)"
    )
    for path in DIST.rglob("*"):
        name = path.relative_to(DIST).as_posix()
        require(not path.is_symlink(), f"Symlink in production build: {name}")
        if path.is_file():
            require(bool(allowed.fullmatch(name)), f"Unexpected build file: {name}")
            files[name] = path.read_bytes()
    expected = {"manifest.json", "worker.js", "bookmarks.js", "src/bookmarks-local/index.html"}
    require(expected <= files.keys() and len(files) >= 26, "Incomplete or unexpected build")
    require(sum(k.startswith("assets/") and k.endswith(".css") for k in files) == 1, "Missing stylesheet")
    fonts = ROOT / "src" / "ui" / "fonts"
    require(files.get("fonts/OFL.txt") == (fonts / "OFL.txt").read_bytes(), "Missing Geist license")
    packaged = [data for path, data in files.items() if path.endswith(".woff2")]
    expected_fonts = [(fonts / name).read_bytes() for name in ("geist-latin.woff2", "geist-latin-ext.woff2")]
    require(sorted(packaged) == sorted(expected_fonts), "Check bundled Geist subsets")
    for name, data in files.items():
        if name.endswith((".js", ".html", ".css")):
            require(b"foldsby-eval-fixture-do-not-ship" not in data, f"Eval fixture leaked into {name}")
            require(b"foldsby-independent-eval-do-not-ship" not in data, f"Independent eval fixture leaked into {name}")
            require(b"foldsby-search-fixture-do-not-ship" not in data, f"Search fixture leaked into {name}")
            require(b"foldsby-search-hard-fixture-do-not-ship" not in data, f"Hard search fixture leaked into {name}")
    require(sum(k.startswith("assets/") and k.endswith(".js") for k in files) >= 1, "Missing script chunk")
    for size in (16, 32, 48, 128):
        path = manifest["icons"][str(size)]
        require(files[path] == (ROOT / path).read_bytes(), "Icon mismatch")
    png(DIST / "icons/icon-128.png", (128, 128), 6)
    locales = sorted(p.parent.name for p in (ROOT / "locales").glob("*/messages.json"))
    require(len(locales) == 16, "Review supported languages")
    listing = {}
    for locale in locales:
        messages = json.loads(files[f"_locales/{locale}/messages.json"])
        require(messages == json.loads((ROOT / "locales" / locale / "messages.json").read_bytes()),
                f"Stale locale: {locale}")
        for field, limit in (("title", 75), ("brand", 12), ("description", 132)):
            value = messages[f"bookmarks_local_{field}"]["message"]
            require(0 < len(value.encode("utf-16le")) // 2 <= limit, f"Check {locale} {field}")
        copy = (STORE / "descriptions" / f"{locale}.txt").read_text(encoding="utf8").strip()
        require(100 <= len(copy) <= 16000 and all(word in copy for word in ("Foldsby", "fb", "System Design", "Design Patterns")), f"Review description for {locale}")
        listing[locale] = {
            "title": messages["bookmarks_local_title"]["message"],
            "summary": messages["bookmarks_local_description"]["message"],
            "description": copy,
        }
    shots = sorted((STORE / "screenshots").glob("*.png"))
    require([s.name[:3] for s in shots] == ["01-", "02-", "03-", "04-", "05-"],
            "Expected five ordered screenshots")
    for shot in shots:
        png(shot, (1280, 800))
    png(STORE / "promos/small.png", (440, 280))
    png(STORE / "promos/marquee.png", (1400, 560))
    archive = f"foldsby-{version}"
    installer = ROOT / f"{archive}.zip"
    zip_bytes(files, installer)
    kit = {installer.name: installer.read_bytes(), "icons/icon-128.png": files["icons/icon-128.png"],
           "fonts/OFL.txt": files["fonts/OFL.txt"], "docs/privacy.md": (ROOT / "docs/privacy.md").read_bytes()}
    for path in [*shots, STORE / "promos/small.png", STORE / "promos/marquee.png",
                 *[STORE / "descriptions" / f"{code}.txt" for code in locales],
                 STORE / "README.md", STORE / "permissions.md", STORE / "reviewer-notes.txt",
                 STORE / "test-plan.txt", STORE / "whats-new.txt"]:
        kit[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    kit.update(media_files())
    kit["store/listing.json"] = json.dumps(listing, ensure_ascii=False, indent=2).encode()
    kit["docs/privacy.html"] = policy_html(kit["docs/privacy.md"].decode())
    kit["start.html"] = review_guide(kit, version, installer.name, listing, shots)
    kit["SHA256SUMS.txt"] = "".join(
        f"{sha256(content).hexdigest()}  {path}\n" for path, content in sorted(kit.items())
    ).encode()
    zip_bytes(kit, ROOT / f"{archive}-store-kit.zip")


if __name__ == "__main__":
    package()
