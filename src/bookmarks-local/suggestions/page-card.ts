import type { CardAction, PageCardOptions } from "./page-contract";

// Chrome serializes just this function for the isolated world. All runtime
// dependencies must be locals or serialized inputs, including the icon paths.
export function mountPageCard(options: PageCardOptions): boolean {
  const currentPage = () =>
    window.top === window &&
    document.visibilityState === "visible" &&
    location.href === options.url;
  const proposed = options.folders.find((folder) => folder.id === options.proposedId);
  if (!currentPage() || !proposed || !(document.documentElement instanceof HTMLHtmlElement)) {
    return false;
  }
  const { labels } = options;
  const choices = options.folders;
  let selected = proposed;
  const host = document.createElement("div");
  host.setAttribute("data-foldsby-bookmarks", "");
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(options.css);
  root.adoptedStyleSheets = [sheet];

  function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text = "",
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function icon(name: "brand" | "close") {
    const namespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(namespace, "svg");
    svg.setAttribute("aria-hidden", "true");
    if (name === "brand") {
      svg.setAttribute("viewBox", options.icons.viewBox);
      for (const capsule of options.icons.capsules) {
        const rect = document.createElementNS(namespace, "rect");
        for (const [key, value] of Object.entries(capsule)) rect.setAttribute(key, String(value));
        svg.append(rect);
      }
      return svg;
    }
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", options.icons.stroke);
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    for (const d of options.icons[name]) {
      const path = document.createElementNS(namespace, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  const card = element("section", "card");
  card.dir = options.dir;
  card.lang = options.lang;
  card.contentEditable = "false";
  card.setAttribute("aria-label", options.heading);
  const heading = element("header", "heading");
  const mark = icon("brand");
  mark.classList.add("mark");
  const close = element("button", "close");
  close.setAttribute("aria-label", labels.dismiss);
  close.append(icon("close"));
  const identity = element("div", "identity");
  identity.append(element("span", "brand", options.brand), element("h2", "title", options.heading));
  heading.append(mark, identity, close);
  const bookmark = element("p", "bookmark", options.title);
  const current = element("p", "current", options.current);
  const path = element("p", "path", proposed.path);
  const reason = element("p", "reason", options.reason);
  const chooser = element("label", "chooser", labels.alternate);
  const select = element("select", "folders");
  // A short listbox makes all choices reachable without opening a second
  // native popup. Let the user return to the original suggestion here too.
  select.size = Math.min(4, choices.length);
  for (const folder of choices) {
    const option = element("option", "", folder.path);
    option.dir = "auto";
    select.append(option);
  }
  select.selectedIndex = -1;
  const selection = element("span", "selection");
  for (const item of [bookmark, path, selection]) item.dir = "auto";
  selection.setAttribute("aria-live", "polite");
  chooser.append(select, selection);
  chooser.hidden = true;
  const choose = element("button", "choose", labels.alternate);
  choose.hidden = choices.length < 2;
  const consent = element("label", "consent");
  const replace = element("input", "replace");
  replace.type = "checkbox";
  consent.hidden = !labels.replace;
  consent.append(replace, document.createTextNode(labels.replace));
  let approved = false;
  const actions = element("div", "actions");
  const move = element("button", "primary", labels.move);
  const keep = element("button", "secondary", labels.keep);
  move.disabled = !!labels.replace;
  actions.append(move, keep);
  const status = element("p", "status");
  status.setAttribute("role", "status");
  const error = element("p", "error");
  error.setAttribute("role", "alert");
  const recovery = element("div", "actions");
  const undo = element("button", "undo", labels.undo);
  const finish = element("button", "finish", labels.finish);
  recovery.append(undo, finish);
  recovery.hidden = true;
  card.append(
    heading,
    bookmark,
    current,
    path,
    reason,
    chooser,
    consent,
    actions,
    choose,
    status,
    error,
    recovery,
  );
  root.append(card);

  const lifetime = new AbortController();
  const { signal } = lifetime;
  const port = chrome.runtime.connect({ name: options.token });
  let busy = false;
  let done = false;
  let idleSince = performance.now();
  let armedAt = idleSince + 400;
  let visible = true;
  // As in the content click guard, observe occlusion in addition to an
  // immediate hit test. A pointer-transparent overlay defeats hit tests alone.
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const showing = (entry as IntersectionObserverEntry & { isVisible?: boolean }).isVisible;
        if (showing === undefined) continue;
        if (!visible && showing) armedAt = performance.now() + 400;
        visible = showing;
      }
    },
    { trackVisibility: true, delay: 100 } as IntersectionObserverInit,
  );
  function actionable(event: Event, control: HTMLElement): boolean {
    if (!event.isTrusted || busy || signal.aborted || !visible || !currentPage()) return false;
    if (host.parentNode !== document.documentElement || !control.checkVisibility()) return false;
    for (const ancestor of [host, document.documentElement]) {
      const style = getComputedStyle(ancestor);
      if (
        style.visibility !== "visible" ||
        Number(style.opacity) < 0.9 ||
        style.filter !== "none" ||
        style.clipPath !== "none" ||
        style.transform !== "none"
      ) {
        return false;
      }
    }
    const rect = control.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      document.elementFromPoint(x, y) === host &&
      control.contains(root.elementFromPoint(x, y))
    );
  }

  // The interval also catches a removed host or a same-document URL change
  // on a site where the Navigation API is unavailable in this world.
  const timer = window.setInterval(() => {
    if (!currentPage() || host.parentNode !== document.documentElement) return dispose();
    if (card.matches(":hover") || root.activeElement) idleSince = performance.now();
    if (performance.now() - idleSince >= (chooser.hidden ? 16_000 : 45_000)) dispose();
  }, 400);
  function dispose() {
    if (signal.aborted) return;
    lifetime.abort();
    window.clearInterval(timer);
    observer.disconnect();
    host.remove();
    port.onMessage.removeListener(receive);
    port.onDisconnect.removeListener(dispose);
    port.disconnect();
  }
  const checkPage = () => {
    if (!currentPage()) dispose();
  };
  document.addEventListener("visibilitychange", checkPage, { signal });
  window.addEventListener("pagehide", dispose, { signal });
  window.navigation?.addEventListener("currententrychange", checkPage, { signal });
  port.onDisconnect.addListener(dispose);
  port.onMessage.addListener(receive);

  function updateMove() {
    move.disabled =
      busy ||
      (!!labels.replace && !approved) ||
      (!chooser.hidden && !choices[select.selectedIndex]);
  }
  function setBusy(value: boolean) {
    busy = value;
    idleSince = performance.now();
    card.setAttribute("aria-busy", String(value));
    for (const control of [move, keep, close, choose, select, replace, undo, finish])
      control.disabled = value;
    updateMove();
  }
  function receive(value: unknown) {
    if (!currentPage()) return dispose();
    if (
      !busy ||
      !value ||
      typeof value !== "object" ||
      !("kind" in value) ||
      !("message" in value) ||
      typeof value.message !== "string"
    )
      return;
    setBusy(false);
    if (value.kind === "error") {
      error.textContent = value.message;
    } else if (value.kind === "done") {
      done = true;
      for (const item of [current, path, reason, chooser, consent, actions, choose])
        item.hidden = true;
      recovery.hidden = false;
      status.textContent = value.message;
      armedAt = performance.now() + 400;
    }
  }
  function send(message: CardAction) {
    if (performance.now() < armedAt) return;
    setBusy(true);
    error.textContent = "";
    try {
      port.postMessage(message);
    } catch {
      setBusy(false);
      error.textContent = labels.failed;
    }
  }

  // Scope all shortcut handling to the card. Do not steal page focus on
  // arrival. Native select navigation does not need a page-level key handler.
  for (const name of [
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "click",
    "dblclick",
    "keydown",
    "keyup",
    "keypress",
    "beforeinput",
    "input",
    "change",
  ]) {
    card.addEventListener(name, (event) => event.stopPropagation(), { signal });
  }
  card.addEventListener(
    "keydown",
    (event) => {
      if (event.isTrusted && event.key === "Escape") {
        event.preventDefault();
        dispose();
      }
    },
    { signal },
  );
  function onPress(button: HTMLButtonElement, run: () => void) {
    button.type = "button";
    button.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        // Closing the view aborts the card's listeners during this event.
        event.stopPropagation();
        if (actionable(event, button)) run();
      },
      { signal },
    );
  }
  onPress(choose, () => {
    choose.hidden = path.hidden = reason.hidden = true;
    chooser.hidden = false;
    move.textContent = labels.confirm;
    move.disabled = true;
    select.focus({ preventScroll: true });
  });
  select.addEventListener(
    "change",
    (event) => {
      if (!actionable(event, select)) return;
      const folder = choices[select.selectedIndex];
      if (folder) selected = folder;
      selection.textContent = folder?.path ?? "";
      updateMove();
    },
    { signal },
  );
  replace.addEventListener(
    "change",
    (event) => {
      approved = actionable(event, replace) && performance.now() >= armedAt && replace.checked;
      replace.checked = approved;
      updateMove();
    },
    { signal },
  );
  onPress(move, () => {
    // Confirm only the exact path displayed by a trusted selection change.
    if (!chooser.hidden && selected !== choices[select.selectedIndex]) return;
    if (labels.replace && (!approved || !replace.checked)) return;
    send({ kind: labels.replace ? "replace" : "move", id: selected.id });
  });
  onPress(keep, () => send({ kind: "keep" }));
  onPress(close, () => (done ? dispose() : send({ kind: "dismiss" })));
  onPress(undo, () => send({ kind: "undo" }));
  onPress(finish, () => send({ kind: "finish" }));

  // Chromium resolves fonts against the document even in a closed shadow
  // root. An independent family avoids changing page typography or using
  // a site's own Geist rules. Never name a face with the private port token.
  const family = "FoldsbyGeist-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
  const faces: FontFace[] = [];
  signal.addEventListener(
    "abort",
    () => {
      for (const face of faces) document.fonts.delete(face);
    },
    { once: true },
  );
  for (const data of options.fonts) {
    try {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const face = new FontFace(family, bytes, { weight: "100 900" });
      faces.push(face);
      document.fonts.add(face);
      void face.loaded.catch(() => {
        document.fonts.delete(face);
        console.warn("Foldsby could not load a bundled font. Using the local fallback.");
      });
    } catch {
      console.warn("Foldsby could not register a bundled font. Using the local fallback.");
    }
  }
  card.style.setProperty("--card-family", family);
  document.documentElement.append(host);
  observer.observe(card);
  return true;
}
