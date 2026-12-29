import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../components/icons";
import { BrandMark } from "../components/ui/BrandMark";
import { Button } from "../components/ui/Button";
import { t } from "../i18n";
import { BRAND_TILE } from "../tokens/scale";
import { CONSENT_KEY, grantConsent, hasConsent } from "./consent";

type Status = "checking" | "ask" | "saving" | "allowed" | "error";

export function Welcome({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");
  useEffect(() => {
    let active = true;
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (!changes[CONSENT_KEY]) return;
      active = false;
      setStatus(changes[CONSENT_KEY].newValue === true ? "allowed" : "ask");
    };
    chrome.storage.local.onChanged.addListener(changed);
    void hasConsent().then(
      (allowed) => {
        if (active) setStatus(allowed ? "allowed" : "ask");
      },
      () => {
        if (active) setStatus("error");
      },
    );
    return () => {
      active = false;
      chrome.storage.local.onChanged.removeListener(changed);
    };
  }, []);
  if (status === "checking") return null;
  if (status === "allowed") return children;
  async function accept() {
    setStatus("saving");
    try {
      await grantConsent();
      setStatus("allowed");
    } catch {
      setStatus("error");
    }
  }
  const saving = status === "saving";
  return (
    <main className="grid min-h-screen grid-cols-1 place-items-center bg-canvas p-3 text-ink sm:p-6">
      <section
        className="w-full min-w-0 max-w-xl rounded-2xl border border-line bg-surface p-5 sm:p-9"
        aria-labelledby="welcome"
      >
        <div className="mb-5 flex items-center gap-2 text-heading font-semibold tracking-tight">
          <BrandMark size={BRAND_TILE.lg.mark} />
          {t("bookmarks_local_brand")}
        </div>
        <h1
          id="welcome"
          className="mb-5 text-balance break-words text-title font-semibold leading-tight tracking-tight sm:text-display"
        >
          {t("welcome_title")}
        </h1>
        <div className="space-y-4 text-body leading-relaxed text-muted sm:text-lead">
          <p>{t("welcome_library")}</p>
          <p>{t("welcome_card")}</p>
          <div className="flex items-start gap-2.5 rounded-xl bg-accent-soft p-3.5 text-body leading-normal text-ink">
            <Icon name="shield" className="mt-0.5 shrink-0 text-accent-text" />
            <p>{t("welcome_local")}</p>
          </div>
        </div>
        {status === "error" && (
          <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-body text-danger-ink">
            {t("welcome_failed")}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-3">
          <Button
            variant="primary"
            className="!h-auto min-h-10 max-w-full !whitespace-normal py-2"
            disabled={saving}
            onClick={() => void accept()}
          >
            {t("welcome_accept")}
          </Button>
          <Button
            variant="secondary"
            className="!h-auto min-h-10 max-w-full !whitespace-normal py-2"
            disabled={saving}
            onClick={() => window.close()}
          >
            {t("welcome_later")}
          </Button>
        </div>
      </section>
    </main>
  );
}
