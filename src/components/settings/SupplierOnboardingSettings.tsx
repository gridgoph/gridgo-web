"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, listAuditPage, updateSettings } from "@/lib/api/client";
import type {
  AuditEntry,
  PlatformSettings,
  SupplierOnboardingSwitches,
} from "@/lib/api/types";
import { expressSettingsError } from "@/lib/express-settings";
import { formatDateTime } from "@/lib/format";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

const switches = [
  {
    key: "autoApproveDocuments",
    label: "Auto-approve standard document prices at signup",
    help: "Standard document prices can go live when the shop finishes signup.",
  },
  {
    key: "unverifiedShopsEnabled",
    label: "Let new shops take orders while verification is pending",
    help: "A shop can take eligible orders before its verification is complete.",
  },
] as const;

function valueLabel(value: unknown) {
  if (typeof value !== "boolean") return "Not recorded";
  return value ? "On" : "Off";
}

function snapshotValue(snapshot: unknown, key: keyof SupplierOnboardingSwitches) {
  if (!snapshot || typeof snapshot !== "object" || !("supplierOnboarding" in snapshot))
    return;
  const values = snapshot.supplierOnboarding;
  if (values && typeof values === "object") return Reflect.get(values, key) as unknown;
}

function SwitchHistory({ version }: { version: number }) {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        const page = await listAuditPage({
          settingsSection: "supplierOnboarding",
          limit: 10,
        });
        setRows(page.audit);
        setError("");
      } catch (err) {
        setError(opsErrorMessage(err, "Could not load the switch history."));
      }
    }, []),
  );
  useEffect(() => {
    void load();
  }, [load, version]);
  return (
    <div className="mt-4 border-t border-outline pt-3">
      <h3 className="text-body font-medium">Last 10 changes</h3>
      {error ? (
        <div role="alert">
          {error}{" "}
          <Button variant="ghost" onClick={load}>
            Retry
          </Button>
        </div>
      ) : !rows ? (
        <p className="text-caption text-text-muted">Loading changes…</p>
      ) : !rows.length ? (
        <p className="text-caption text-text-muted">No switch changes recorded yet.</p>
      ) : (
        <ol className="divide-y divide-outline">
          {rows.map((row) => (
            <li key={row.id} className="space-y-1 py-2 text-body">
              <p className="text-caption text-text-secondary">
                {row.actorName || row.actorId || "Unknown"} ·{" "}
                <time dateTime={row.at}>{formatDateTime(row.at)}</time>
              </p>
              {switches.map(({ key, label }) => {
                const before = snapshotValue(row.before, key),
                  after = snapshotValue(row.after, key);
                if (before === after && typeof before === "boolean") return null;
                return (
                  <p key={key}>
                    {label} · {valueLabel(before)} → {valueLabel(after)}
                  </p>
                );
              })}
              <p className="break-words text-text-secondary">{row.reason}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

type Props = {
  settings: PlatformSettings;
  disabled: boolean;
  onSaved: (settings: PlatformSettings) => void;
  onReload: () => Promise<void>;
};

export function SupplierOnboardingSettings({
  settings,
  disabled,
  onSaved,
  onReload,
}: Props) {
  const [draft, setDraft] = useState<Partial<SupplierOnboardingSwitches>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [conflictVersion, setConflictVersion] = useState<number | null>(null);
  const [draftVersion, setDraftVersion] = useState(settings.version);
  const stored = settings.supplierOnboarding;
  if (draftVersion !== settings.version) {
    setDraftVersion(settings.version);
    const remaining = { ...draft };
    for (const { key } of switches) {
      if (remaining[key] === stored?.[key]) delete remaining[key];
    }
    setDraft(remaining);
    if (!Object.keys(remaining).length) setReason("");
  }
  const stale = conflictVersion === settings.version;
  const alert = stale ? expressSettingsError("settings_version_conflict") : error;
  const available = switches.every(({ key }) => typeof stored?.[key] === "boolean");
  const dirty = switches.some(
    ({ key }) => draft[key] !== undefined && draft[key] !== stored?.[key],
  );
  const locked = disabled || busy;
  async function save() {
    if (
      !available ||
      !stored ||
      !dirty ||
      locked ||
      inFlight.current ||
      !reason.trim() ||
      stale
    )
      return;
    inFlight.current = true;
    setConflictVersion(null);
    setBusy(true);
    setSaved(false);
    setError("");
    try {
      onSaved(
        await updateSettings({
          expectedVersion: settings.version,
          reason: reason.trim(),
          supplierOnboarding: { ...stored, ...draft },
        }),
      );
      setDraft({});
      setReason("");
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "settings_version_conflict") {
        setConflictVersion(settings.version);
      } else {
        setError(
          (err instanceof ApiError && expressSettingsError(err.code)) ||
            opsErrorMessage(err, "Could not save supplier onboarding settings."),
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="supplier-onboarding" className="gg-card p-3">
      <h2 id="supplier-onboarding" className="text-h3">
        Supplier onboarding
      </h2>
      {available && stored ? (
        <>
          <div className="mt-2 divide-y divide-outline">
            {switches.map(({ key, label, help }) => (
              <div key={key} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <label className="text-body font-medium" htmlFor={key}>
                    {label}
                  </label>
                  <p id={key + "-help"} className="text-caption text-text-secondary">
                    {help}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-caption text-text-secondary">
                    {draft[key] !== undefined && draft[key] !== stored[key]
                      ? "In force: "
                      : ""}
                    {valueLabel(stored[key])}
                  </span>
                  <Switch
                    id={key}
                    aria-describedby={key + "-help"}
                    checked={draft[key] ?? stored[key]}
                    disabled={locked}
                    onCheckedChange={(v) => {
                      setDraft((d) => {
                        const next = { ...d };
                        if (v === stored[key]) delete next[key];
                        else next[key] = v;
                        return next;
                      });
                      setSaved(false);
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-body text-text-secondary">
            New shops show on the Express map automatically only when both are on, from
            the moment they finish onboarding.
          </p>
          {dirty && (
            <div className="mt-3 grid max-w-prose gap-2">
              <label className="text-body font-medium" htmlFor="onboarding-reason">
                Reason for change
              </label>
              <Textarea
                id="onboarding-reason"
                required
                value={reason}
                disabled={locked}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                className="justify-self-start"
                variant="secondary"
                disabled={locked || !reason.trim() || stale}
                onClick={save}
              >
                {busy ? "Saving…" : "Save changes"}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p>Supplier onboarding settings are unavailable.</p>
      )}
      {alert && (
        <p role="alert" className="mt-2 text-body text-error">
          {alert}{" "}
          {stale && (
            <Button variant="secondary" onClick={onReload}>
              Reload
            </Button>
          )}
        </p>
      )}
      {saved && (
        <p role="status" className="mt-2 text-body text-success">
          Supplier onboarding settings saved.
        </p>
      )}
      <SwitchHistory version={settings.version} />
    </section>
  );
}
