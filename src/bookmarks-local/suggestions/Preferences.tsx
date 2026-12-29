import { useEffect, useId, useState, type JSX } from "react";
import { t } from "../../i18n";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import { Button } from "../../components/ui/Button";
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

function PreferenceSwitch({
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  help: string | undefined;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  const description = useId();
  return (
    <div className="space-y-1">
      <label className="flex min-h-8 cursor-pointer items-center justify-between gap-4 text-body font-medium text-ink">
        <span className="min-w-0 break-words">{label}</span>
        <input
          type="checkbox"
          role="switch"
          aria-describedby={help ? description : undefined}
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          className={`h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-faint p-1 transition-colors before:block before:h-4 before:w-4 before:rounded-full before:bg-surface checked:bg-accent checked:before:translate-x-4 disabled:cursor-wait disabled:opacity-60 motion-safe:before:transition-transform rtl:checked:before:-translate-x-4 forced-colors:appearance-auto forced-colors:before:hidden ${FOCUS}`}
        />
      </label>
      {help && (
        <p id={description} className="text-caption leading-relaxed text-muted">
          {help}
        </p>
      )}
    </div>
  );
}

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
  function changeAccess() {
    if (blocked) {
      void requestSiteAccess().then(
        (granted) => {
          setBlocked(!granted);
          setAccessNote(
            granted ? t("bookmarks_site_access_granted") : t("bookmarks_save_enable_failed"),
          );
        },
        () => setBlocked(true),
      );
    } else {
      void revokeSiteAccess().then(
        (removed) => {
          setBlocked(removed);
          setAccessNote(
            removed ? t("bookmarks_site_access_revoked") : t("bookmarks_source_switch_failed"),
          );
        },
        () => setAccessNote(t("bookmarks_source_switch_failed")),
      );
    }
  }
  return (
    <div className="space-y-4 text-body" aria-busy={busy}>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface px-4 sm:px-5">
        <div className="py-4">
          <PreferenceSwitch
            label={t("bookmarks_save_active")}
            help={active ? t("bookmarks_save_mute_help") : undefined}
            checked={active}
            disabled={busy}
            onChange={() => void toggle(false)}
          />
        </div>
        {active && (
          <div className="space-y-2 py-4">
            <PreferenceSwitch
              label={t("bookmarks_save_alerts")}
              help={t("bookmarks_save_alert_help")}
              checked={popups}
              disabled={busy}
              onChange={() => void toggle(true)}
            />
            {popups && blocked && (
              <p
                role="status"
                className="rounded-lg bg-warn-soft px-3 py-2 text-caption text-warn-ink"
              >
                {t("bookmarks_save_enable_failed")}
              </p>
            )}
          </div>
        )}
        <div className="space-y-2 py-4">
          <PreferenceSwitch
            label={t("bookmarks_metadata_capture")}
            help={t("bookmarks_metadata_help")}
            checked={metadata}
            disabled={busy}
            onChange={() => void toggleMetadata()}
          />
          {metadata && blocked && (
            <p
              role="status"
              className="rounded-lg bg-warn-soft px-3 py-2 text-caption text-warn-ink"
            >
              {t("bookmarks_save_enable_failed")}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 sm:px-5">
        <p role="status" className="flex min-w-0 items-center gap-2 text-caption text-muted">
          <Icon name="shield" className="shrink-0 text-accent-text" />
          {accessNote ||
            t(blocked ? "bookmarks_site_access_status_off" : "bookmarks_site_access_granted")}
        </p>
        <Button
          type="button"
          size="sm"
          className="max-w-full !h-auto min-h-8 !whitespace-normal py-1.5"
          disabled={busy}
          onClick={changeAccess}
        >
          {t(blocked ? "bookmarks_allow_site_access" : "bookmarks_revoke_site_access")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-caption text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
