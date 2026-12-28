import { useEffect, useState, type JSX } from "react";
import { t } from "../../i18n";
import { FOCUS } from "../../bookmarks/components";
import { ENABLED_KEY, POPUPS_KEY, popupsEnabled, suggestionsEnabled } from "./session";
import {
  hasSiteAccess,
  requestSiteAccess,
  revokeSiteAccess,
} from "../../lib/bookmarks/site-access";
import {
  METADATA_KEY,
  metadataCaptureEnabled,
  setMetadataCaptureEnabled,
} from "../../lib/bookmarks/page-metadata";

export function Preferences(): JSX.Element {
  const [active, setActive] = useState<boolean>();
  const [popups, setPopups] = useState(false);
  const [metadata, setMetadata] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [accessNote, setAccessNote] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let generation = 0;
    const read = () => {
      const current = ++generation;
      void Promise.all([suggestionsEnabled(), popupsEnabled(), metadataCaptureEnabled()]).then(
        ([enabled, cards, capture]) => {
          if (current !== generation) return;
          setActive(enabled);
          setPopups(cards);
          setMetadata(capture);
          setBusy(false);
        },
        () => {
          if (current === generation) setError(t("recorder_settings_error_title"));
        },
      );
    };
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[ENABLED_KEY] || changes[POPUPS_KEY] || changes[METADATA_KEY]) read();
    };
    chrome.storage.local.onChanged.addListener(onStorage);
    const readAccess = () => {
      void hasSiteAccess().then(
        (granted) => setBlocked(!granted),
        () => setBlocked(true),
      );
    };
    chrome.permissions.onAdded.addListener(readAccess);
    chrome.permissions.onRemoved.addListener(readAccess);
    readAccess();
    read();
    return () => {
      generation++;
      chrome.storage.local.onChanged.removeListener(onStorage);
      chrome.permissions.onAdded.removeListener(readAccess);
      chrome.permissions.onRemoved.removeListener(readAccess);
    };
  }, []);
  // Until storage resolves, an unchecked control would incorrectly imply
  // that suggestions are already off.
  if (active === undefined)
    return (
      <p role={error ? "alert" : "status"} className="text-body">
        {error || t("common_working")}
      </p>
    );
  const toggle = async (cards: boolean) => {
    setBusy(true);
    setError("");
    const [key, value, setValue] = cards
      ? ([POPUPS_KEY, popups, setPopups] as const)
      : ([ENABLED_KEY, active, setActive] as const);
    const next = !value;
    if (cards && next && !(await requestSiteAccess())) {
      setBusy(false);
      setBlocked(true);
      return;
    }
    setValue(next);
    try {
      await chrome.storage.local.set({ [key]: next });
    } catch {
      setValue(value);
      setError(t("bookmarks_source_switch_failed"));
    } finally {
      setBusy(false);
    }
  };
  const toggleMetadata = async () => {
    setBusy(true);
    setError("");
    const next = !metadata;
    if (next && !(await requestSiteAccess())) {
      setBusy(false);
      setBlocked(true);
      return;
    }
    setMetadata(next);
    try {
      await setMetadataCaptureEnabled(next);
    } catch {
      setMetadata(!next);
      setError(t("bookmarks_source_switch_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 text-body text-muted">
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
          {blocked && (
            <button
              type="button"
              className={`rounded-lg border border-line px-3 py-1.5 text-body text-ink ${FOCUS}`}
              disabled={busy}
              onClick={() =>
                void requestSiteAccess().then(
                  (granted) => {
                    setBlocked(!granted);
                    setAccessNote(
                      granted
                        ? t("bookmarks_site_access_granted")
                        : t("bookmarks_save_enable_failed"),
                    );
                  },
                  () => setBlocked(true),
                )
              }
            >
              {t("bookmarks_allow_site_access")}
            </button>
          )}
          {!blocked && (
            <button
              type="button"
              className={`rounded-lg border border-line px-3 py-1.5 text-body text-ink ${FOCUS}`}
              disabled={busy}
              onClick={() =>
                void revokeSiteAccess().then(
                  (removed) => {
                    setBlocked(removed);
                    setAccessNote(
                      removed
                        ? t("bookmarks_site_access_revoked")
                        : t("bookmarks_source_switch_failed"),
                    );
                  },
                  () => setAccessNote(t("bookmarks_source_switch_failed")),
                )
              }
            >
              {t("bookmarks_revoke_site_access")}
            </button>
          )}
        </>
      )}
      <label className="flex items-center justify-between gap-2 font-medium text-ink">
        {t("bookmarks_metadata_capture")}
        <input
          type="checkbox"
          role="switch"
          checked={metadata}
          disabled={busy}
          className={`h-4 w-4 shrink-0 accent-link ${FOCUS}`}
          onChange={() => void toggleMetadata()}
        />
      </label>
      <p>{t("bookmarks_metadata_help")}</p>
      {metadata && blocked && (
        <p role="status" className="text-warn-ink">
          {t("bookmarks_save_enable_failed")}
        </p>
      )}
      {blocked && !active && (
        <button
          type="button"
          className={`rounded-lg border border-line px-3 py-1.5 text-body text-ink ${FOCUS}`}
          disabled={busy}
          onClick={() =>
            void requestSiteAccess().then(
              (granted) => {
                setBlocked(!granted);
                setAccessNote(
                  granted ? t("bookmarks_site_access_granted") : t("bookmarks_save_enable_failed"),
                );
              },
              () => setBlocked(true),
            )
          }
        >
          {t("bookmarks_allow_site_access")}
        </button>
      )}
      {!blocked && !active && (
        <button
          type="button"
          className={`rounded-lg border border-line px-3 py-1.5 text-body text-ink ${FOCUS}`}
          disabled={busy}
          onClick={() =>
            void revokeSiteAccess().then(
              (removed) => {
                setBlocked(removed);
                setAccessNote(
                  removed
                    ? t("bookmarks_site_access_revoked")
                    : t("bookmarks_source_switch_failed"),
                );
              },
              () => setAccessNote(t("bookmarks_source_switch_failed")),
            )
          }
        >
          {t("bookmarks_revoke_site_access")}
        </button>
      )}
      <p role="status" className="text-caption text-muted">
        {accessNote ||
          t(blocked ? "bookmarks_site_access_status_off" : "bookmarks_site_access_granted")}
      </p>
      {error && (
        <p role="alert" className="text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
