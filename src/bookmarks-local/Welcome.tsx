import { useEffect, useState, type ReactNode } from "react";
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
    <main className="grid min-h-screen place-items-center bg-surface p-5">
      <section
        className="w-full max-w-xl rounded-3xl border border-line bg-canvas p-6 sm:p-10"
        aria-labelledby="welcome"
      >
        <div className="mb-6 flex items-center gap-3 font-semibold text-heading">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-tile">
            <BrandMark size={BRAND_TILE.lg.mark} />
          </span>
          {t("bookmarks_local_brand")}
        </div>
        <h1 id="welcome" className="mb-5 text-display font-semibold tracking-tight">
          {t("welcome_title")}
        </h1>
        <div className="space-y-4 text-lead leading-relaxed text-muted">
          <p>{t("welcome_library")}</p>
          <p>{t("welcome_card")}</p>
          <p className="border-t border-line pt-4 text-ink">{t("welcome_local")}</p>
        </div>
        {status === "error" && (
          <p role="alert" className="mt-4 text-body text-danger">
            {t("welcome_failed")}
          </p>
        )}
        <div className="mt-7 flex flex-wrap gap-3">
          <Button
            variant="primary"
            className="!h-auto min-h-10 !whitespace-normal py-2"
            disabled={saving}
            onClick={() => void accept()}
          >
            {t("welcome_accept")}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => window.close()}>
            {t("welcome_later")}
          </Button>
        </div>
      </section>
    </main>
  );
}
