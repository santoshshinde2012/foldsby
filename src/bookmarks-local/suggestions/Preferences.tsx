import { useEffect, useId, useState, type JSX } from "react";
import { t } from "../../i18n";
import { FOCUS } from "../../bookmarks/components";
import { Icon } from "../../components/icons";
import type { IconName } from "../../ui/icons";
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
  icon,
  accessStatus,
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  icon: IconName;
  accessStatus?: string;
  label: string;
  help: string | undefined;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  const description = useId();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 sm:py-5">
      <Icon name={icon} size={18} className="row-span-2 mt-1.5 hidden text-muted sm:block" />
      <label className="col-span-2 grid min-h-8 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 text-body font-semibold text-ink">
        <span className="min-w-0 break-words">{label}</span>
        <input
          type="checkbox"
          role="switch"
          aria-describedby={
            help ? [description, accessStatus].filter(Boolean).join(" ") : undefined
          }
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          className={`h-6 w-10 cursor-pointer appearance-none rounded-full bg-faint p-1 transition-colors before:block before:h-4 before:w-4 before:rounded-full before:bg-surface before:shadow-sm checked:bg-accent checked:before:translate-x-4 disabled:cursor-wait disabled:opacity-60 motion-safe:before:transition-transform rtl:checked:before:-translate-x-4 forced-colors:appearance-auto forced-colors:before:hidden ${FOCUS}`}
        />
      </label>
      {help && (
        <p
          id={description}
          className="col-span-2 min-w-0 break-words text-caption leading-relaxed text-muted sm:pe-14"
        >
          {help}
        </p>
      )}
    </div>
  );
}

export function Preferences(): JSX.Element {
  const accessStatus = useId();
  const [active, setActive] = useState<boolean>();
  const [popups, setPopups] = useState(false);
  const [metadata, setMetadata] = useState(false);
  const [blocked, setBlocked] = useState<boolean>();
  const [revoked, setRevoked] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<
    | "recorder_settings_error_title"
    | "bookmarks_source_switch_failed"
    | "bookmarks_site_access_status_off"
  >();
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
          if (current === generation) setError("recorder_settings_error_title");
        },
      );
    };
    const onStorage = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes[ENABLED_KEY] || changes[POPUPS_KEY] || changes[METADATA_KEY]) read();
    };
    chrome.storage.local.onChanged.addListener(onStorage);
    const readAccess = () => {
      void hasSiteAccess().then(
        (granted) => {
          setBlocked(!granted);
          if (granted) setRevoked(false);
        },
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
  // Wait for both reads before reporting that site access is granted or
  // suggestions are disabled.
  if (active === undefined || blocked === undefined)
    return (
      <p role={error ? "alert" : "status"} className="text-body">
        {t(error ?? "common_working")}
      </p>
    );
  const toggle = async (cards: boolean) => {
    setBusy(true);
    setError(undefined);
    const [key, value, setValue] = cards
      ? ([POPUPS_KEY, popups, setPopups] as const)
      : ([ENABLED_KEY, active, setActive] as const);
    const next = !value;
    if (cards && next && !(await requestSiteAccess())) {
      setBusy(false);
      setBlocked(true);
      setError("bookmarks_site_access_status_off");
      return;
    }
    setValue(next);
    try {
      await chrome.storage.local.set({ [key]: next });
    } catch {
      setValue(value);
      setError("bookmarks_source_switch_failed");
    } finally {
      setBusy(false);
    }
  };
  const toggleMetadata = async () => {
    setBusy(true);
    setError(undefined);
    const next = !metadata;
    if (next && !(await requestSiteAccess())) {
      setBusy(false);
      setBlocked(true);
      setError("bookmarks_site_access_status_off");
      return;
    }
    setMetadata(next);
    try {
      await setMetadataCaptureEnabled(next);
    } catch {
      setMetadata(!next);
      setError("bookmarks_source_switch_failed");
    } finally {
      setBusy(false);
    }
  };
  async function changeAccess() {
    setBusy(true);
    setError(undefined);
    try {
      if (blocked) {
        const granted = await requestSiteAccess();
        setBlocked(!granted);
        setRevoked(false);
        if (!granted) setError("bookmarks_site_access_status_off");
      } else if (await revokeSiteAccess()) {
        setBlocked(true);
        setRevoked(true);
      } else {
        setError("bookmarks_source_switch_failed");
      }
    } finally {
      setBusy(false);
    }
  }
  const denied = blocked && error === "bookmarks_site_access_status_off";
  return (
    <div className="space-y-2 text-body" aria-busy={busy}>
      <div className="divide-y divide-line">
        <PreferenceSwitch
          icon="folder"
          label={t("bookmarks_save_active")}
          help={active ? t("bookmarks_save_mute_help") : undefined}
          checked={active}
          disabled={busy}
          onChange={() => void toggle(false)}
        />
        {active && (
          <PreferenceSwitch
            icon="bookmark"
            accessStatus={accessStatus}
            label={t("bookmarks_save_alerts")}
            help={t("bookmarks_save_alert_help")}
            checked={popups}
            disabled={busy}
            onChange={() => void toggle(true)}
          />
        )}
        <PreferenceSwitch
          icon="file-text"
          accessStatus={accessStatus}
          label={t("bookmarks_metadata_capture")}
          help={t("bookmarks_metadata_help")}
          checked={metadata}
          disabled={busy}
          onChange={() => void toggleMetadata()}
        />
      </div>
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 sm:gap-5 ${denied ? "bg-warn-soft text-warn-ink" : "bg-canvas text-ink"}`}
      >
        <div className="min-w-0 flex-1 basis-48 space-y-1 break-words">
          <p
            id={accessStatus}
            role={denied ? "alert" : "status"}
            className="flex items-center gap-2 text-caption font-semibold"
          >
            <Icon name="shield" size={17} className="shrink-0 text-accent-text" />
            {t(
              !blocked
                ? "bookmarks_site_access_granted"
                : revoked && !denied
                  ? "bookmarks_site_access_revoked"
                  : "bookmarks_site_access_status_off",
            )}
          </p>
          {active && popups && blocked && (
            <p role="status" className="text-caption leading-relaxed text-muted sm:ps-6">
              {t("bookmarks_save_enable_failed")}
            </p>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          className="max-w-full !h-auto min-h-9 !whitespace-normal py-1.5 max-sm:w-full"
          disabled={busy}
          onClick={() => void changeAccess()}
        >
          {t(blocked ? "bookmarks_allow_site_access" : "bookmarks_revoke_site_access")}
        </Button>
      </div>
      {error && error !== "bookmarks_site_access_status_off" && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-caption text-danger-ink">
          {t(error)}
        </p>
      )}
    </div>
  );
}
