import { useEffect, useState, type JSX } from "react";
import { t } from "../../i18n";
import { FOCUS } from "../../bookmarks/components";
import { ENABLED_KEY, POPUPS_KEY, popupsEnabled, suggestionsEnabled } from "./session";

export function Preferences(): JSX.Element {
  const [active, setActive] = useState(false);
  const [popups, setPopups] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const read = () => {
      void Promise.all([suggestionsEnabled(), popupsEnabled()]).then(
        ([enabled, cards]) => {
          setActive(enabled);
          setPopups(cards);
          setBusy(false);
        },
        () => setError(t("recorder_settings_error_title")),
      );
    };
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[ENABLED_KEY] || changes[POPUPS_KEY]) read();
    };
    chrome.storage.local.onChanged.addListener(onStorage);
    const readAccess = () => {
      void chrome.permissions.contains({ origins: ["https://*/*", "http://*/*"] }).then(
        (granted) => setBlocked(!granted),
        () => setBlocked(true),
      );
    };
    chrome.permissions.onAdded.addListener(readAccess);
    chrome.permissions.onRemoved.addListener(readAccess);
    readAccess();
    read();
    return () => {
      chrome.storage.local.onChanged.removeListener(onStorage);
      chrome.permissions.onAdded.removeListener(readAccess);
      chrome.permissions.onRemoved.removeListener(readAccess);
    };
  }, []);
  const toggle = async (cards: boolean) => {
    setBusy(true);
    setError("");
    const [key, value, setValue] = cards
      ? ([POPUPS_KEY, popups, setPopups] as const)
      : ([ENABLED_KEY, active, setActive] as const);
    setValue(!value);
    try {
      await chrome.storage.local.set({ [key]: !value });
    } catch {
      setValue(value);
      setError(t("bookmarks_source_switch_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 text-caption text-muted">
      <label className="flex items-center justify-between gap-2 font-medium text-ink">
        {t("bookmarks_save_active")}
        <input
          type="checkbox"
          role="switch"
          checked={active}
          disabled={busy}
          className={`h-4 w-4 shrink-0 accent-link ${FOCUS}`}
          onChange={() => void toggle(false)}
        />
      </label>
      {active && (
        <>
          <p>{t("bookmarks_save_mute_help")}</p>
          <label className="flex items-center justify-between gap-2 font-medium text-ink">
            {t("bookmarks_save_alerts")}
            <input
              type="checkbox"
              role="switch"
              checked={popups}
              disabled={busy}
              className={`h-4 w-4 shrink-0 accent-link ${FOCUS}`}
              onChange={() => void toggle(true)}
            />
          </label>
          <p>{t("bookmarks_save_alert_help")}</p>
          {popups && blocked && (
            <p role="status" className="text-warn-ink">
              {t("bookmarks_save_enable_failed")}
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
