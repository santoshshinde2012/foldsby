import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { t } from "@/i18n";
import { Icon } from "../icons";
import type { IconName } from "../../ui/icons";

function useAnnouncedLate(message: string): boolean {
  const [announced, setAnnounced] = useState<string | null>(null);
  useEffect(() => setAnnounced(message), [message]);
  return announced === message;
}

export type ToastTone = "success" | "error" | "info";

/** The way back out of what just happened, offered in the toast that announces
 *  it (Undo after a move or a delete). Same slot on every surface, so a user
 *  who has learned "the bar at the bottom can take it back" is right anywhere. */
export interface ToastAction {
  label: string;
  onAction: () => void;
}

/** Icon tile + ring + live-region treatment per tone. A failure has to look
 *  and announce differently from a success, or the one moment the page most
 *  needs to stand out is the moment it looks most ordinary.
 *
 *  The tints are opacity steps of the status colour rather than the `-soft`
 *  tokens: those are light tints for light surfaces, and this pill is ink in
 *  both themes. Every step here is on Tailwind's default opacity scale. */
export const TOAST_TONES: Record<
  ToastTone,
  { tile: string; icon: string; ring: string; glyph: IconName; role: "status" | "alert" }
> = {
  success: {
    tile: "bg-success/20",
    icon: "text-success",
    ring: "ring-white/10",
    glyph: "check",
    role: "status",
  },
  error: {
    tile: "bg-danger/25",
    icon: "text-danger",
    ring: "ring-danger/40",
    glyph: "alert-triangle",
    role: "alert",
  },
  info: {
    tile: "bg-canvas/20",
    icon: "text-canvas",
    ring: "ring-white/10",
    glyph: "info",
    role: "status",
  },
};

interface ToastProps {
  message: string;
  tone?: ToastTone;
  action?: ToastAction | undefined;
  /** When given, a dismiss control is shown — an offer you cannot decline sits
   *  on screen for its full window with no way to get rid of it. */
  onDismiss?: (() => void) | undefined;
}

export function Toast({ message, tone = "success", action, onDismiss }: ToastProps): JSX.Element {
  const look = TOAST_TONES[tone];
  const announced = useAnnouncedLate(message);
  // The label colour is `text-canvas` because the pill is `bg-ink`: on the
  // light theme that is paper-on-charcoal, on the dark theme charcoal-on-paper.
  // Either way the pill inverts its surface, which is what makes it float.
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
      <div
        className={`pointer-events-auto inline-flex items-center gap-2 rounded-full bg-ink/95 px-4 py-2 text-caption font-medium text-canvas shadow-float ring-1 backdrop-blur motion-safe:animate-rise ${look.ring}`}
      >
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full ${look.tile}`}
        >
          {/* 13px, not 12, at the shared stroke: the Options toast had bumped
              the success check to weight 3 through a spread that the
              icon-parity guard could not see. One size up keeps the tick
              legible inside a 20px tile without a private weight. */}
          <Icon name={look.glyph} size={13} className={look.icon} />
        </span>
        {/* The live region IS the label, so the message exists exactly once:
            a second sr-only copy would announce fine and then break every
            `getByText(<the message>)` in the surfaces' own suites, and read
            twice in browse mode.
            An error is interrupting news; a success is not — `alert` is
            assertive and needs no aria-live of its own. The `key` gives a tone
            change a fresh node rather than a live region whose role mutates
            underneath a screen reader mid-announcement. */}
        <span key={look.role} role={look.role}>
          {announced ? message : ""}
        </span>
        {action && (
          <button
            type="button"
            onClick={action.onAction}
            className="rounded font-semibold text-canvas underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {action.label}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t("components_toast_dismiss")}
            className="-me-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-canvas/60 hover:text-canvas focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Icon name="x" size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- the timer --- */

/**
 * How long a toast stays, by what it is saying.
 *
 * Options said 1.8s / 5s and Bookmarks 2.2s / 5s / 8s for the same three
 * situations; the one table is the longer of each pair. "Saved" does not need
 * to be read by someone who was not watching the corner of the screen, an
 * error does, and an offer to undo has to outlast the moment of "wait —".
 */
type ToastDurations = Record<ToastTone | "action", number>;

export const TOAST_DURATION: ToastDurations = {
  success: 2200,
  info: 2200,
  error: 5000,
  /** A toast carrying an action: long enough to read it AND decide. */
  action: 8000,
};

interface ToastState {
  message: string;
  tone: ToastTone;
  action?: ToastAction | undefined;
}

interface ToastTimer {
  /** The toast to render, or null. Pass straight into `<Toast>`. */
  toast: ToastState | null;
  /** Show a toast, replacing whatever is up and restarting the clock. */
  flash: (message: string, tone?: ToastTone, action?: ToastAction) => void;
  /** Clear it now — the dismiss control, or an action that has been taken. */
  dismiss: () => void;
}

/**
 * The flash-and-clear state every page with a toast had written for itself.
 *
 * The timer handle lives in a ref so back-to-back flashes do not pile up
 * overlapping timeouts (the second flash would otherwise be cleared by the
 * first flash's clock), and so unmount can clear the pending one before React
 * would warn about updating an unmounted component.
 *
 * `durations` lets a page keep a deliberate deviation without forking the
 * hook; nothing overrides today.
 */
export function useToastTimer(durations: Partial<ToastDurations> = {}): ToastTimer {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const ms = { ...TOAST_DURATION, ...durations };
  // Read through a ref so `flash` stays referentially stable even when a
  // caller builds the durations object inline on every render.
  const msRef = useRef(ms);
  msRef.current = ms;

  const clear = (): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clear, []);

  const dismiss = useCallback((): void => {
    clear();
    setToast(null);
  }, []);

  const flash = useCallback(
    (message: string, tone: ToastTone = "success", action?: ToastAction): void => {
      clear();
      setToast({ message, tone, action });
      const wait = action ? msRef.current.action : msRef.current[tone];
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setToast(null);
      }, wait);
    },
    [],
  );

  return { toast, flash, dismiss };
}
