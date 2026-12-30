// Some Linux builds of Chrome consume the L keydown in the address bar
// but still deliver its keyup and subsequent typing to the side panel.
// Observe only the focused search field. Never cancel a Chrome shortcut,
// capture the user's next query, or synthesize a replacement keystroke.
export function guardPanelSearch(input: HTMLInputElement, onGuard: (active: boolean) => void) {
  let controlOnly = false;
  let guarded = false;

  function reset() {
    controlOnly = false;
    if (guarded) {
      guarded = false;
      onGuard(false);
    }
  }

  function down(event: KeyboardEvent) {
    controlOnly = event.isTrusted && event.key === "Control" && !event.isComposing;
    if (guarded && event.key === "Escape") {
      event.preventDefault();
      reset();
    }
  }

  function up(event: KeyboardEvent) {
    const retained =
      controlOnly &&
      event.isTrusted &&
      event.ctrlKey &&
      !event.shiftKey &&
      !event.metaKey &&
      !event.altKey &&
      !event.isComposing &&
      event.key.toLowerCase() === "l";
    controlOnly = false;
    if (retained && input.ownerDocument.hasFocus() && input.ownerDocument.activeElement === input) {
      guarded = true;
      onGuard(true);
    }
  }

  input.addEventListener("keydown", down);
  input.addEventListener("keyup", up);
  input.addEventListener("pointerdown", reset);
  input.addEventListener("blur", reset);
  return () => {
    input.removeEventListener("keydown", down);
    input.removeEventListener("keyup", up);
    input.removeEventListener("pointerdown", reset);
    input.removeEventListener("blur", reset);
  };
}
