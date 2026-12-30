import { expect, it, vi } from "vitest";
import { guardPanelSearch } from "./panel-keyboard";

function setup() {
  const handlers = new Map<string, (event: Partial<KeyboardEvent>) => void>();
  const ownerDocument = { hasFocus: () => true, activeElement: null as HTMLElement | null };
  const input = {
    ownerDocument,
    addEventListener: (key: string, fn: (event: Partial<KeyboardEvent>) => void) =>
      handlers.set(key, fn),
    removeEventListener: (key: string, fn: (event: Partial<KeyboardEvent>) => void) => {
      if (handlers.get(key) === fn) handlers.delete(key);
    },
  } as unknown as HTMLInputElement;
  ownerDocument.activeElement = input;
  const change = vi.fn();
  const stop = guardPanelSearch(input, change);
  function emit(type: string, key = "", options: Partial<KeyboardEvent> = {}) {
    const preventDefault = vi.fn();
    handlers.get(type)?.({ key, ctrlKey: true, isTrusted: true, preventDefault, ...options });
    return preventDefault;
  }
  return { handlers, change, stop, emit, ownerDocument };
}

it("protects the focused panel only when Chrome consumed the L press but delivered its release", () => {
  const { emit, change } = setup();
  expect(emit("keydown", "Control")).not.toHaveBeenCalled();
  expect(emit("keyup", "l")).not.toHaveBeenCalled();
  expect(change.mock.calls).toEqual([[true]]);
  expect(emit("keydown", "Escape", { ctrlKey: false })).toHaveBeenCalled();
  expect(change.mock.calls).toEqual([[true], [false]]);
  expect(emit("keydown", "Escape", { ctrlKey: false })).not.toHaveBeenCalled();
});

it("leaves normal shortcuts, partial chords, composition and untrusted releases alone", () => {
  const { emit, change, ownerDocument } = setup();
  emit("keyup", "l");
  for (const key of ["l", "a", "Control"]) {
    emit("keydown", "Control");
    emit("keydown", key);
    emit("keyup", key === "Control" ? "Control" : key);
  }
  for (const options of [
    { isTrusted: false },
    { ctrlKey: false },
    { isComposing: true },
    { shiftKey: true },
    { altKey: true },
    { metaKey: true },
  ]) {
    emit("keydown", "Control");
    emit("keyup", "l", options);
  }
  emit("keydown", "Control");
  emit("blur");
  emit("keyup", "l");
  ownerDocument.hasFocus = () => false;
  emit("keydown", "Control");
  emit("keyup", "l");
  ownerDocument.hasFocus = () => true;
  ownerDocument.activeElement = null;
  emit("keydown", "Control");
  emit("keyup", "l");
  expect(change).not.toHaveBeenCalled();
});

it.each(["blur", "pointerdown"])(
  "resumes editing after %s and removes every listener on teardown",
  (event) => {
    const { emit, change, stop, handlers } = setup();
    emit("keydown", "Control");
    emit("keyup", "l");
    emit(event);
    expect(change.mock.calls).toEqual([[true], [false]]);
    stop();
    expect(handlers.size).toBe(0);
  },
);
