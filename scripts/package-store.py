"""Validate an existing production build and package it separately from listing assets."""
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


def package() -> None:
    manifest = json.loads((DIST / "manifest.json").read_bytes())
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    require(manifest["version"] == version and manifest["manifest_version"] == 3, "Build first")
    require(set(manifest["permissions"]) == {"bookmarks", "storage", "scripting", "sidePanel"}, "Check disclosures")
    require(not manifest.get("host_permissions"), "Host access must stay optional")
    require(set(manifest["optional_host_permissions"]) == {"https://*/*", "http://*/*"}, "Check host access")
    require(manifest.get("omnibox") == {"keyword": "fb"}, "Check omnibox")
    require(manifest.get("side_panel") == {"default_path": "src/bookmarks-local/index.html"}, "Check side panel")
    require("connect-src 'none'" in manifest["content_security_policy"]["extension_pages"], "Check CSP")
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
    text = {}
    for locale in locales:
        messages = json.loads(files[f"_locales/{locale}/messages.json"])
        require(messages == json.loads((ROOT / "locales" / locale / "messages.json").read_bytes()),
                f"Stale locale: {locale}")
        for field, limit in (("title", 75), ("brand", 12), ("description", 132)):
            value = messages[f"bookmarks_local_{field}"]["message"]
            require(0 < len(value.encode("utf-16le")) // 2 <= limit, f"Check {locale} {field}")
        copy = (STORE / "descriptions" / f"{locale}.txt").read_text(encoding="utf8").strip()
        require(100 <= len(copy) <= 16000 and "Foldsby" in copy, f"Review description for {locale}")
        text[locale] = copy
    shots = sorted((STORE / "screenshots").glob("*.png"))
    require(len(shots) == 5, "Expected five screenshots")
    for shot in shots:
        png(shot, (1280, 800))
    png(STORE / "promos/small.png", (440, 280))
    png(STORE / "promos/marquee.png", (1400, 560))
    installer = ROOT / f"foldsby-{version}.zip"
    zip_bytes(files, installer)
    kit = {installer.name: installer.read_bytes(), "icons/icon-128.png": files["icons/icon-128.png"],
           "docs/privacy.md": (ROOT / "docs/privacy.md").read_bytes()}
    for path in [*shots, *sorted((STORE / "promos").glob("*.png")),
                 *[STORE / "descriptions" / f"{code}.txt" for code in locales],
                 STORE / "README.md", STORE / "permissions.md", STORE / "reviewer-notes.txt"]:
        kit[path.relative_to(ROOT).as_posix()] = path.read_bytes()
    disclosures = (STORE / "permissions.md").read_text(encoding="utf8")
    fields = re.findall(r"^## (.+?)\n(?:(?!^## ).)*?^> (.+?)$", disclosures, re.M | re.S)
    require(len(fields) == 7 and all(len(body) <= 1000 for _, body in fields), "Check privacy answers")
    data = {"version": version, "installer": installer.name, "descriptions": text, "fields": fields,
            "shots": [p.name for p in shots], "review": kit["store/reviewer-notes.txt"].decode().strip(),
            "title": json.loads(files["_locales/en/messages.json"])["bookmarks_local_title"]["message"],
            "summary": json.loads(files["_locales/en/messages.json"])["bookmarks_local_description"]["message"]}
    template = (ROOT / "scripts/store-guide.html").read_text(encoding="utf8")
    guide = template.replace("FOLDSBY_LISTING_DATA", escape(json.dumps(data, ensure_ascii=False), quote=True))
    kit["start.html"] = guide.encode()
    kit["SHA256SUMS.txt"] = "".join(
        f"{sha256(content).hexdigest()}  {path}\n" for path, content in sorted(kit.items())
    ).encode()
    zip_bytes(kit, ROOT / f"foldsby-{version}-store-kit.zip")


if __name__ == "__main__":
    package()
