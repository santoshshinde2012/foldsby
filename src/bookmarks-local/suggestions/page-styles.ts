import {
  DARK,
  LIGHT,
  OVERLAY_CONTROL,
  OVERLAY_SURFACE,
  Z,
  componentVars,
  elevation,
  scaleVars,
  sz,
} from "@/tokens";

/** The host is the only element the page can style. Reset it inside the
 * shadow boundary and put the tokens on the private card so that a page's
 * custom properties cannot override the theme. Only the card takes clicks. */
export function pageStyles(): string {
  return `
    :host {
      all: initial !important;
      direction: ltr !important;
      unicode-bidi: isolate !important;
      display: block !important;
      position: fixed !important;
      inset: 0 !important;
      width: 0 !important;
      height: 0 !important;
      overflow: visible !important;
      pointer-events: none !important;
      z-index: ${Z.hostPopover} !important;
    }
    :host::before, :host::after { content: none !important; }
    * { box-sizing: border-box; margin: 0; }
    [hidden] { display: none !important; }

    .card {
      ${scaleVars()}
      ${componentVars(OVERLAY_SURFACE, LIGHT)}
      ${componentVars(OVERLAY_CONTROL, LIGHT)}
      --edge: min(var(--tg-sp-4), 4vw, 4vh);
      color-scheme: light;
      box-shadow: ${elevation(LIGHT, 3)};
      position: fixed;
      inset-inline-end: var(--edge);
      inset-block-end: var(--edge);
      inline-size: min(${sz("86")}, calc(100dvw - 2 * var(--edge)));
      max-block-size: calc(100dvh - 2 * var(--edge));
      overflow: auto;
      overscroll-behavior: contain;
      pointer-events: auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--tg-sp-2);
      padding: var(--tg-sp-4);
      border: var(--tg-bw) solid var(--iw-line);
      border-radius: var(--tg-r-xl);
      background: var(--iw-surface);
      color: var(--iw-ink);
      font: var(--tg-t-body)/var(--tg-lh-ui) var(--card-family), var(--tg-font);
      text-align: start;
      overflow-wrap: anywhere;
      -webkit-font-smoothing: antialiased;
    }
    @media (prefers-color-scheme: dark) {
      .card {
        ${componentVars(OVERLAY_SURFACE, DARK)}
        ${componentVars(OVERLAY_CONTROL, DARK)}
        color-scheme: dark;
        box-shadow: ${elevation(DARK, 3)};
      }
    }

    .heading, .actions {
      display: flex;
      align-items: center;
      gap: var(--tg-gap-control);
    }
    svg { display: block; pointer-events: none; }
    .mark {
      flex: none;
      inline-size: var(--tg-h-sm);
      block-size: var(--tg-h-sm);
      padding: var(--tg-sp-2);
      border-radius: var(--tg-r-sm);
      background: ${LIGHT.tile};
    }
    .title, .bookmark { font-size: var(--tg-t-lead); font-weight: var(--tg-w-semibold); }
    .title { font-size: var(--tg-t-heading); letter-spacing: var(--tg-ls-tight); }
    .identity { flex: 1; min-inline-size: 0; }
    .brand { display: block; font-size: var(--tg-t-caption); color: var(--iw-muted); }
    .bookmark {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      margin-block-start: var(--tg-sp-1);
    }
    .current, .reason, .chooser { font-size: var(--tg-t-caption); color: var(--iw-muted); }
    .path, .selection {
      display: block;
      margin-block-start: var(--tg-sp-1);
      font-size: var(--tg-t-body);
      font-weight: var(--tg-w-semibold);
      color: var(--iw-ink);
    }
    .path {
      border-radius: var(--tg-r-sm);
      background: var(--iw-accent-soft);
      color: var(--iw-accent-text);
      padding: var(--tg-sp-2) var(--tg-sp-3);
    }
    .actions { flex-wrap: wrap; align-items: stretch; margin-block-start: var(--tg-sp-1_5); }
    .actions button { min-block-size: var(--tg-h-md); flex: 1 1 ${sz("28")}; }
    button, .folders {
      min-inline-size: 0;
      max-inline-size: 100%;
      min-block-size: var(--tg-btn-sm-h);
      padding: var(--tg-sp-1_5) var(--tg-btn-sm-px);
      border: var(--tg-bw) solid transparent;
      border-radius: var(--tg-btn-sm-r);
      background: transparent;
      color: var(--iw-ink);
      font: var(--tg-btn-w) var(--tg-btn-sm-t)/var(--tg-lh-ui) var(--card-family), var(--tg-font);
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    button:disabled, .folders:disabled { opacity: var(--tg-btn-off); cursor: not-allowed; }
    button:focus-visible, .folders:focus-visible {
      outline: var(--tg-focus-w) solid var(--iw-accent);
      outline-offset: var(--tg-focus-o);
    }
    .close {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--tg-btn-sm-h);
      padding: 0;
      color: var(--iw-muted);
    }
    .close svg { inline-size: var(--tg-icon-md); block-size: var(--tg-icon-md); }
    .close:hover:not(:disabled) { color: var(--iw-ink); background: var(--iw-control); }
    .secondary, .finish, .folders { border-color: var(--iw-line); background: var(--iw-chip); }
    .secondary:hover:not(:disabled), .finish:hover:not(:disabled), .folders:hover:not(:disabled) {
      border-color: var(--iw-line-strong);
      background: var(--iw-control);
    }
    .primary, .undo { color: var(--iw-cta-ink); background: var(--iw-cta); }
    .primary:hover:not(:disabled), .undo:hover:not(:disabled) { background: var(--iw-cta-hover); }
    .choose {
      inline-size: 100%;
      color: var(--iw-link);
      text-decoration: underline;
      text-underline-offset: var(--tg-ul-o);
    }
    .choose:hover:not(:disabled) { color: var(--iw-link-hover); }
    .folders {
      display: block;
      inline-size: 100%;
      margin-block-start: var(--tg-sp-1);
      font-size: var(--tg-t-body);
      text-overflow: ellipsis;
    }
    .folders { padding: var(--tg-sp-1); }
    .folders option {
      border-radius: var(--tg-r-sm);
      padding: var(--tg-sp-1_5) var(--tg-sp-2);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .folders option:checked { background: var(--iw-accent-soft); color: var(--iw-accent-text); }
    .consent {
      display: flex;
      align-items: center;
      gap: var(--tg-sp-2);
      font-size: var(--tg-t-caption);
      cursor: pointer;
    }
    .replace { accent-color: var(--iw-accent); }
    .selection:empty { display: none; }
    .status:empty, .error:empty { position: absolute; }
    .status:not(:empty), .error:not(:empty) {
      padding: var(--tg-sp-2) var(--tg-sp-3);
      border-radius: var(--tg-r-sm);
    }
    .status { color: var(--iw-success-ink); background: var(--iw-success-soft); }
    .error { color: var(--iw-danger-ink); background: var(--iw-danger-soft); }
    @media (pointer: coarse) {
      button, .folders { min-block-size: var(--tg-h-touch); }
      .close { inline-size: var(--tg-h-touch); }
    }
    @media (prefers-reduced-motion: no-preference) {
      button { transition: background-color var(--tg-dur-base), transform var(--tg-dur-fast); }
      button:active:not(:disabled) { transform: scale(var(--tg-btn-press)); }
    }
    @media (forced-colors: active) {
      .card { border-color: CanvasText; }
      .primary, .undo { border: var(--tg-bw-2) solid ButtonText; }
      button:focus-visible, .folders:focus-visible { outline-color: Highlight; }
    }
  `;
}
