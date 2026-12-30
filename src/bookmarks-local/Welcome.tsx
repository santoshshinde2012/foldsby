import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../components/icons";
import { BrandMark } from "../components/ui/BrandMark";
import { Button } from "../components/ui/Button";
import { t } from "../i18n";
import { BRAND_TILE } from "../tokens/scale";
import { MARK_FRONT_COLOR } from "../ui/mark";
import { CONSENT_KEY, grantConsent, hasConsent } from "./consent";

type Status = "checking" | "ask" | "saving" | "allowed" | "error";

function FolderIllustration() {
  return (
    <div aria-hidden="true" className="hidden place-items-center bg-accent-soft/70 p-6 md:grid">
      <svg viewBox="0 0 256 256" className="w-full max-w-64" fill="none">
        <circle cx="128" cy="128" r="119" className="stroke-accent/15" strokeDasharray="3 6" />
        <circle cx="128" cy="128" r="94" className="fill-accent/5" />
        <g transform="rotate(-6 128 128)">
          <path
            className="fill-accent-text"
            d="M34 88a12 12 0 0 1 12-12h45l17 15h92a12 12 0 0 1 12 12v80a12 12 0 0 1-12 12H46a12 12 0 0 1-12-12Z"
          />
          <rect
            x="62"
            y="61"
            width="124"
            height="112"
            rx="10"
            className="fill-raised stroke-line"
            transform="rotate(-9 124 117)"
          />
          <g transform="rotate(9 135 117)">
            <rect
              x="74"
              y="47"
              width="124"
              height="118"
              rx="10"
              className="fill-surface stroke-line"
            />
            <path d="M91 47h21v38l-10.5-7L91 85Z" fill={MARK_FRONT_COLOR} />
            <path
              d="M128 67h47M128 80h29M91 100h83"
              className="stroke-accent/30"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M34 110h69l16 12h95a10 10 0 0 1 10 12l-11 54a13 13 0 0 1-13 10H53a12 12 0 0 1-12-10l-13-68a8 8 0 0 1 6-10Z"
            className="fill-accent"
          />
          <path
            d="M57 139h29"
            className="stroke-surface/75"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
        <path d="m188 187 24 24" className="stroke-ink" strokeWidth="12" strokeLinecap="round" />
        <circle cx="166" cy="165" r="31" className="fill-surface/95 stroke-ink" strokeWidth="6" />
        <path
          d="m154 165 8 8 16-17"
          className="stroke-accent"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="m42 36 4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" className="fill-accent" />
        <circle cx="215" cy="61" r="5" fill={MARK_FRONT_COLOR} />
      </svg>
    </div>
  );
}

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
    <main className="grid min-h-screen grid-cols-1 place-items-center bg-surface text-ink sm:bg-canvas sm:p-6">
      <section
        className="grid w-full min-w-0 max-w-xl overflow-hidden bg-surface sm:rounded-2xl sm:border sm:border-line sm:shadow-sm md:max-w-4xl md:grid-cols-[35%_minmax(0,1fr)]"
        aria-labelledby="welcome"
      >
        <FolderIllustration />
        <div className="min-w-0 px-5 py-6 sm:p-9 lg:p-11">
          <div className="mb-5 flex items-center gap-2.5 text-heading font-semibold tracking-tight sm:mb-7">
            <BrandMark size={BRAND_TILE.lg.mark} />
            {t("bookmarks_local_brand")}
          </div>
          <h1
            id="welcome"
            className="mb-5 text-balance break-words text-title font-semibold leading-tight tracking-tight sm:mb-6 sm:text-display"
          >
            {t("welcome_title")}
          </h1>
          <ul className="space-y-4 text-caption leading-relaxed text-muted sm:space-y-5 sm:text-body">
            {(
              [
                ["folder", "welcome_library"],
                ["bookmark", "welcome_card"],
                ["shield", "welcome_local"],
              ] as const
            ).map(([icon, key]) => (
              <li key={key} className="flex items-start gap-3">
                <Icon name={icon} size={18} className="mt-0.5 shrink-0 text-accent-text" />
                <p className="min-w-0 break-words">{t(key)}</p>
              </li>
            ))}
          </ul>
          {status === "error" && (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-danger-soft p-3 text-body text-danger-ink"
            >
              {t("welcome_failed")}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2 border-t border-line pt-5 sm:mt-7 sm:flex-row sm:flex-wrap sm:gap-3 sm:pt-6">
            <Button
              variant="primary"
              className="!h-auto min-h-10 max-w-full !whitespace-normal py-2"
              disabled={saving}
              onClick={() => void accept()}
              trailingIcon={<Icon name="chevron-right" className="shrink-0" />}
            >
              {t(saving ? "common_working" : "welcome_accept")}
            </Button>
            <Button
              variant="ghost"
              className="!h-auto min-h-10 max-w-full !whitespace-normal py-2"
              disabled={saving}
              onClick={() => window.close()}
            >
              {t("welcome_later")}
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}
