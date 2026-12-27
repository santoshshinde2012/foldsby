import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { t } from "@/i18n";
import { Button, type ButtonSize } from "./Button";

interface TwoStepConfirm {
  /** True between `arm()` and either `confirm()` or `cancel()`. */
  armed: boolean;
  arm: () => void;
  cancel: () => void;
  /** Disarms, then runs `onConfirm`. Safe to call when not armed: it still
   *  runs — a keyboard user who reached the confirm control did arm it. */
  confirm: () => void;
}

export function useTwoStepConfirm({
  onConfirm,
  resetMs,
}: {
  onConfirm: () => void | Promise<void>;
  /** Disarm on its own after this long. Omit for "until cancelled". */
  resetMs?: number | undefined;
}): TwoStepConfirm {
  const [armed, setArmed] = useState(false);
  // The latest callback, so `confirm` is stable even when the caller passes a
  // fresh closure every render (which, capturing the row it deletes, it does).
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  useEffect(() => {
    if (!armed || resetMs === undefined) return;
    const handle = window.setTimeout(() => setArmed(false), resetMs);
    return () => window.clearTimeout(handle);
  }, [armed, resetMs]);

  const arm = useCallback((): void => setArmed(true), []);
  const cancel = useCallback((): void => setArmed(false), []);
  const confirm = useCallback((): void => {
    setArmed(false);
    void onConfirmRef.current();
  }, []);

  return { armed, arm, cancel, confirm };
}

interface ConfirmActionsProps {
  armed: boolean;
  /** The armed pair's destructive-or-not button. "Delete for good", "Reset". */
  confirmLabel: string;
  /** The way out. "Keep" reads better than "Cancel" beside a Delete; that is
   *  the default, in the interface language. */
  cancelLabel?: string;
  /** Accessible name for the confirm control when the visible label is not
   *  specific enough on its own — "Confirm deleting Summarise" tells a
   *  screen-reader user WHICH row the "Delete for good" button belongs to. */
  confirmAriaLabel?: string | undefined;
  /** The trigger that arms the pair, shown while not armed. Omit both to render
   *  nothing until armed (the surface draws its own trigger). */
  armLabel?: string | undefined;
  armAriaLabel?: string | undefined;
  onArm?: (() => void) | undefined;
  /** The confirm is in flight: both buttons disable and the pair reports busy. */
  busy?: boolean | undefined;
  onConfirm: () => void;
  onCancel: () => void;
  /** Red confirm (the default — this is for destructive actions). `false` gives
   *  the main (`primary`) button, for a two-step that only replaces. */
  danger?: boolean;
  size?: ButtonSize;
  className?: string;
}

/**
 * The armed pair, or the trigger that arms it.
 *
 * Focus is managed, because the trigger the user just pressed is REPLACED by
 * the pair: without moving focus it lands on `<body>` and a keyboard user is
 * lost on a page that just asked them a question. Focus goes to the way OUT,
 * not the destructive button — Enter, held a beat too long, must not delete
 * twice. Cancelling puts focus back on the trigger when this component drew
 * it.
 */
export function ConfirmActions({
  armed,
  confirmLabel,
  cancelLabel,
  confirmAriaLabel,
  armLabel,
  armAriaLabel,
  onArm,
  busy = false,
  onConfirm,
  onCancel,
  danger = true,
  size = "sm",
  className = "",
}: ConfirmActionsProps): JSX.Element | null {
  // One wrapper for both states so the focus target can be found by a data
  // attribute: `<Button>` does not forward refs, and it should not have to grow
  // a forwardRef for the one caller that needs to reach inside it.
  const wrapRef = useRef<HTMLSpanElement>(null);
  // Which side of the arm/disarm edge we are on, so focus moves only on a
  // transition and not on every re-render while armed.
  const wasArmed = useRef(armed);
  useEffect(() => {
    const focus = (sel: string): void =>
      wrapRef.current?.querySelector<HTMLButtonElement>(sel)?.focus();
    if (armed && !wasArmed.current) focus("[data-confirm-cancel]");
    if (!armed && wasArmed.current) focus("[data-confirm-arm]");
    wasArmed.current = armed;
  }, [armed]);

  if (!armed) {
    if (armLabel === undefined || onArm === undefined) return null;
    return (
      <span ref={wrapRef} className={`inline-flex ${className}`}>
        <Button
          type="button"
          variant="ghost"
          size={size}
          onClick={onArm}
          aria-label={armAriaLabel}
          data-confirm-arm=""
          className={danger ? "enabled:hover:bg-danger-soft enabled:hover:text-danger-ink" : ""}
        >
          {armLabel}
        </Button>
      </span>
    );
  }

  return (
    <span
      ref={wrapRef}
      className={`inline-flex items-center gap-1.5 ${className}`}
      role="group"
      aria-busy={busy || undefined}
    >
      <Button
        type="button"
        variant={danger ? "danger" : "primary"}
        size={size}
        onClick={onConfirm}
        disabled={busy}
        aria-label={confirmAriaLabel}
      >
        {confirmLabel}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size={size}
        onClick={onCancel}
        disabled={busy}
        data-confirm-cancel=""
      >
        {cancelLabel ?? t("components_confirm_keep")}
      </Button>
    </span>
  );
}
