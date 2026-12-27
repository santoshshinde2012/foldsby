import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangleIcon } from "../components/icons";
import { t } from "../i18n";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Surface in the panel's DevTools — the only place we can log inside a
    // chrome-extension:// page.
    console.error("[foldsby] React surface crashed:", error, info.componentStack);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  reload = (): void => {
    window.location.reload();
  };

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full items-center justify-center bg-canvas px-6 text-ink">
        <div className="motion-safe:animate-rise max-w-sm rounded-2xl border border-line bg-surface p-5 text-center shadow-float">
          {/* `-soft` / `-ink`, not an opacity step: Tailwind 3.4 generates
              nothing for a danger tint at step 12, so this tile shipped with
              no background at all. */}
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger-ink">
            <AlertTriangleIcon size={22} />
          </div>
          <div className="text-lead font-semibold tracking-tight text-ink">
            {t("common_crash_title")}
          </div>
          <p className="mt-1.5 text-caption leading-relaxed text-muted">{t("common_crash_body")}</p>
          {/* The product's one press model (`BUTTON_BASE` in components/ui/
              Button.tsx): a 0.97 scale on :active over 150ms, a 2px-offset
              focus ring. These are plain buttons rather than <Button> because
              the boundary must render even when the component tree that
              includes Button is the thing that just threw. */}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={this.reset}
              className="flex-1 rounded-xl border border-line-strong bg-canvas px-3 py-2 text-caption font-medium text-ink transition-[transform,background-color,border-color] duration-150 motion-safe:active:scale-[0.97] hover:border-line-strong hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t("common_crash_try_again")}
            </button>
            <button
              type="button"
              onClick={this.reload}
              className="bg-brand-cta flex-1 rounded-xl px-3 py-2 text-caption font-semibold text-cta-ink transition-[transform,background-color] duration-150 motion-safe:active:scale-[0.97] enabled:hover:bg-cta-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t("common_crash_reload")}
            </button>
          </div>
          {this.state.error.message && (
            <details className="mt-3 text-start">
              <summary className="cursor-pointer text-label text-faint hover:text-muted">
                {t("common_crash_details")}
              </summary>
              {/* The exception's own text, as the code wrote it: not
                  translated, and laid out by its own characters. */}
              <pre
                dir="auto"
                className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-canvas p-2 text-label text-danger"
              >
                {this.state.error.message}
              </pre>
            </details>
          )}
        </div>
      </div>
    );
  }
}
