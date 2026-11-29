"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SkeletonLines } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getSettings, isApiError, listAuditPage, updateSettings } from "@/lib/api/client";
import type { AuditEntry } from "@/lib/api/types";
import { formatManilaDateTime } from "@/lib/early-access";
import { formatPhp } from "@/lib/format";
import {
  EXPRESS_FEE_ROUNDING_MINOR,
  expressSettingChanges,
  expressSettingsDraft,
  expressSettingsError,
  expressSettingsPatch,
  type ExpressFieldError,
  type ExpressSettingsDraft,
  type ExpressSettingsPatch,
  type ExpressSettingsSource,
} from "@/lib/express-settings";

function failureText(err: unknown, fallback: string): string {
  if (isApiError(err)) return expressSettingsError(err.code) ?? fallback;
  return fallback;
}

function sourceOf(settings: Awaited<ReturnType<typeof getSettings>>): ExpressSettingsSource {
  return {
    version: settings.version,
    expressCheckout: settings.expressCheckout,
    shopLeaderboard: settings.shopLeaderboard,
    expressLightColourMaxBps: settings.expressLightColourMaxBps,
    shopTeamJoinQrRefreshSeconds: settings.shopTeamJoinQrRefreshSeconds,
    supplierVerification: settings.supplierVerification,
  };
}

/**
 * Super Admin Express settings.
 *
 * Only values the API already accepts are shown. A missing key stays hidden
 * until that API item lands. Saving quotes the settings version and a reason;
 * the audit log is the change log.
 */
export function ExpressSettingsDesk() {
  const [source, setSource] = useState<ExpressSettingsSource | null>(null);
  const [draft, setDraft] = useState<ExpressSettingsDraft | null>(null);
  const [errors, setErrors] = useState<ExpressFieldError[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [log, setLog] = useState<ChangeRow[] | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const pending = useRef<ExpressSettingsPatch | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    setLoadError(null);
    try {
      const next = sourceOf(await getSettings());
      if (token !== request.current) return;
      setSource(next);
      setDraft(expressSettingsDraft(next));
      setErrors([]);
    } catch (err) {
      if (token !== request.current) return;
      setSource(null);
      setDraft(null);
      setLoadError(failureText(err, "Could not load Express settings. Try again."));
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function errorFor(field: string): string | null {
    return errors.find((error) => error.field === field)?.message ?? null;
  }

  function update(change: (current: ExpressSettingsDraft) => ExpressSettingsDraft) {
    setDraft((current) => (current ? change(current) : current));
    setNotice(null);
  }

  function reviewSave() {
    if (!source || !draft) return;
    const result = expressSettingsPatch(source, draft);
    setErrors(result.errors);
    if (result.errors.length) return;
    if (!Object.keys(result.patch).length) {
      setNotice("Nothing has changed.");
      return;
    }
    pending.current = result.patch;
    setConfirming(true);
  }

  const landed =
    draft !== null &&
    (draft.checkout ||
      draft.leaderboard ||
      draft.lightColourPercent !== null ||
      draft.joinQrSeconds !== null ||
      draft.verificationDays !== null);

  async function openLog() {
    if (log) {
      setLog(null);
      return;
    }
    setLogLoading(true);
    setLogError(null);
    try {
      const page = await listAuditPage({
        action: "settings.operational_update",
        entityType: "settings",
        entityId: "operational",
        limit: 20,
      });
      setLog(changeRows(page.audit));
    } catch (err) {
      setLogError(failureText(err, "Could not load the change log. Try again."));
    } finally {
      setLogLoading(false);
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-3">
        <p className="m-0 max-w-prose text-body text-text-secondary">
          Changes apply to new orders. Every change is logged with your name.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void openLog()} disabled={logLoading}>
            {log ? "Hide change log" : "View change log"}
          </Button>
        </div>
        {logLoading ? <SkeletonLines lines={3} /> : null}
        {logError ? <p className="text-body text-error m-0">{logError}</p> : null}
        {log ? <ChangeLog rows={log} /> : null}
      </div>

      {loadError ? (
        <ErrorState
          body={loadError}
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : loading && !draft ? (
        <SkeletonLines lines={6} />
      ) : draft && !landed ? (
        <EmptyState
          title="Express settings"
          body="These settings are not on this API yet. They appear here once that API item has landed."
        />
      ) : draft && source ? (
        <form
          className="flex flex-col gap-8"
          onSubmit={(event) => {
            event.preventDefault();
            reviewSave();
          }}
        >
          {draft.checkout ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-h3 m-0">Pricing and payments</h2>
              <p className="m-0 max-w-prose text-body text-text-secondary">
                The fee is the higher of the percent and the minimum, on printing and
                agreed extras. Printing plus the fee rounds up to the next{" "}
                {formatPhp(EXPRESS_FEE_ROUNDING_MINOR)}. That rounding is fixed. An order
                already placed keeps the fee it was given.
              </p>
              <Setting
                label="Fee percent"
                value={draft.checkout.feePercent}
                error={errorFor("feePercent")}
                onChange={(value) =>
                  update((current) => ({
                    ...current,
                    checkout: current.checkout && { ...current.checkout, feePercent: value },
                  }))
                }
              />
              <Setting
                label="Minimum fee"
                suffix="pesos"
                value={draft.checkout.minimumFeePesos}
                error={errorFor("minimumFeePesos")}
                onChange={(value) =>
                  update((current) => ({
                    ...current,
                    checkout: current.checkout && { ...current.checkout, minimumFeePesos: value },
                  }))
                }
              />
              <label className="flex max-w-xs flex-col gap-2 text-caption text-text-muted">
                Payment confirmation
                <select
                  aria-label="Payment confirmation"
                  className="h-12 rounded-[var(--radius-field)] border border-input bg-card px-3 text-body text-foreground"
                  value={draft.checkout.paymentConfirmation}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      checkout: current.checkout && {
                        ...current.checkout,
                        paymentConfirmation: event.target.value === "gateway" ? "gateway" : "manual",
                      },
                    }))
                  }
                >
                  <option value="manual">Manual</option>
                  <option value="gateway">Gateway</option>
                </select>
                <span>
                  Gateway can be saved only after a payment gateway is connected. No gateway
                  name is set.
                </span>
              </label>
              <Setting
                label="QR instant limit"
                suffix="pesos"
                hint="At or under this, a QR receipt lets the shop start. While confirmation is manual, this is also the most a home printer order can total."
                value={draft.checkout.instantLimitPesos}
                error={errorFor("instantLimitPesos")}
                onChange={(value) =>
                  update((current) => ({
                    ...current,
                    checkout: current.checkout && { ...current.checkout, instantLimitPesos: value },
                  }))
                }
              />
              <Setting
                label="Review minutes"
                hint="How long Operations has to confirm a QR receipt over the limit. The shop's slot stays."
                value={draft.checkout.reviewMinutes}
                error={errorFor("reviewMinutes")}
                onChange={(value) =>
                  update((current) => ({
                    ...current,
                    checkout: current.checkout && { ...current.checkout, reviewMinutes: value },
                  }))
                }
              />
              <div className="flex flex-wrap gap-4">
                <Setting
                  label="Review opens"
                  type="time"
                  value={draft.checkout.reviewOpens}
                  error={null}
                  onChange={(value) =>
                    update((current) => ({
                      ...current,
                      checkout: current.checkout && { ...current.checkout, reviewOpens: value },
                    }))
                  }
                />
                <Setting
                  label="Review closes"
                  type="time"
                  value={draft.checkout.reviewCloses}
                  error={null}
                  onChange={(value) =>
                    update((current) => ({
                      ...current,
                      checkout: current.checkout && { ...current.checkout, reviewCloses: value },
                    }))
                  }
                />
              </div>
              {errorFor("reviewHours") ? (
                <p className="text-body text-error m-0" role="alert">
                  {errorFor("reviewHours")}
                </p>
              ) : (
                <p className="m-0 text-caption text-text-muted">Manila time. Closing is not included.</p>
              )}
            </section>
          ) : null}
          {draft.lightColourPercent !== null ? (
            <Setting
              label="Light colour"
              suffix="percent of the page"
              value={draft.lightColourPercent}
              error={errorFor("lightColourPercent")}
              onChange={(value) => update((current) => ({ ...current, lightColourPercent: value }))}
            />
          ) : null}

          {draft.leaderboard || draft.joinQrSeconds !== null || draft.verificationDays !== null ? (
            <section className="flex flex-col gap-4">
              <h2 className="text-h3 m-0">Suppliers and ranking</h2>
              {draft.leaderboard ? (
                <p className="m-0 max-w-prose text-body text-text-secondary">
                  Weights total 100. A closed month keeps the Top Shop badges it was given.
                  Later changes apply only to a month that has not closed.
                </p>
              ) : null}
              {draft.joinQrSeconds !== null ? (
                <Setting
                  label="Join QR refresh"
                  suffix="seconds"
                  value={draft.joinQrSeconds}
                  error={errorFor("joinQrSeconds")}
                  onChange={(value) => update((current) => ({ ...current, joinQrSeconds: value }))}
                />
              ) : null}
              {draft.verificationDays !== null ? (
                <>
                  <Setting
                    label="Verification window"
                    suffix="days"
                    value={draft.verificationDays}
                    error={errorFor("verificationDays")}
                    onChange={(value) => update((current) => ({ ...current, verificationDays: value }))}
                  />
                  <Setting
                    label="Payout cap until verified"
                    suffix="pesos"
                    value={draft.payoutCapPesos ?? ""}
                    error={errorFor("payoutCapPesos")}
                    onChange={(value) => update((current) => ({ ...current, payoutCapPesos: value }))}
                  />
                </>
              ) : null}
              {draft.leaderboard ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-4">
                    {(
                      [
                        ["stars", "Stars weight"],
                        ["acceptance", "Acceptance weight"],
                        ["onTime", "On-time weight"],
                        ["answerSpeed", "Answer-speed weight"],
                      ] as const
                    ).map(([key, label]) => (
                      <Setting
                        key={key}
                        label={label}
                        value={draft.leaderboard![key]}
                        error={null}
                        onChange={(value) =>
                          update((current) => ({
                            ...current,
                            leaderboard: current.leaderboard && { ...current.leaderboard, [key]: value },
                          }))
                        }
                      />
                    ))}
                  </div>
                  {errorFor("weights") ? (
                    <p className="text-body text-error m-0" role="alert">
                      {errorFor("weights")}
                    </p>
                  ) : null}
                  <Setting
                    label="Orders to rank"
                    value={draft.leaderboard.minimumOrders}
                    error={errorFor("minimumOrders")}
                    onChange={(value) =>
                      update((current) => ({
                        ...current,
                        leaderboard: current.leaderboard && { ...current.leaderboard, minimumOrders: value },
                      }))
                    }
                  />
                  <Setting
                    label="Radius"
                    suffix="km"
                    value={draft.leaderboard.radiusKm}
                    error={errorFor("radiusKm")}
                    onChange={(value) =>
                      update((current) => ({
                        ...current,
                        leaderboard: current.leaderboard && { ...current.leaderboard, radiusKm: value },
                      }))
                    }
                  />
                  <Setting
                    label="Top Shop count"
                    hint="How many shops in each radius group earn the monthly badge."
                    value={draft.leaderboard.monthlyTopCount}
                    error={errorFor("monthlyTopCount")}
                    onChange={(value) =>
                      update((current) => ({
                        ...current,
                        leaderboard: current.leaderboard && {
                          ...current.leaderboard,
                          monthlyTopCount: value,
                        },
                      }))
                    }
                  />
                </>
              ) : null}
            </section>
          ) : null}

          {notice ? <p className="text-body m-0">{notice}</p> : null}
          <Button type="submit" variant="primary">
            Save changes
          </Button>
        </form>
      ) : null}

      <ReasonDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          if (!source || !pending.current) return;
          try {
            const saved = sourceOf(
              await updateSettings({
                ...pending.current,
                expectedVersion: source.version,
                reason,
              }),
            );
            setSource(saved);
            setDraft(expressSettingsDraft(saved));
            setErrors([]);
            setNotice("Saved. The change is in the log under your name.");
            setLog(null);
            setConfirming(false);
          } catch (err) {
            throw new Error(failureText(err, "Could not save Express settings. Try again."));
          }
        }}
      />
    </div>
  );
}

function Setting({
  label,
  value,
  onChange,
  error,
  hint,
  suffix,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  hint?: string;
  suffix?: string;
  type?: "text" | "time";
}) {
  return (
    <label className="flex max-w-xs flex-col gap-2 text-caption text-text-muted">
      {label}
      {suffix ? ` (${suffix})` : ""}
      <Input
        aria-label={label}
        type={type}
        inputMode={type === "time" ? undefined : "decimal"}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint ? <span>{hint}</span> : null}
      {error ? (
        <span className="text-body text-error" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

type ChangeRow = {
  id: string;
  who: string;
  when: string;
  reason: string | null;
  changes: { label: string; from: string; to: string }[];
};

function changeRows(audit: AuditEntry[]): ChangeRow[] {
  return audit.flatMap((entry) => {
    const changes = expressSettingChanges(entry.before, entry.after);
    if (!changes.length) return [];
    return [
      {
        id: entry.id,
        who: entry.actorName?.trim() || "GRIDGO",
        when: formatManilaDateTime(entry.at),
        reason: entry.reason,
        changes,
      },
    ];
  });
}

function ChangeLog({ rows }: { rows: ChangeRow[] }) {
  if (!rows.length) {
    return (
      <EmptyState
        title="No Express setting changes"
        body="Fee, QR, ranking and verification changes show here with the person, the time, and the old and new value."
      />
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {rows.map((row) => (
        <li key={row.id} className="gg-card flex flex-col gap-2 p-4">
          <p className="m-0 text-body font-medium text-text-primary">{row.who}</p>
          <p className="m-0 text-caption text-text-muted">{row.when}</p>
          {row.reason ? <p className="m-0 text-body text-text-secondary">{row.reason}</p> : null}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {row.changes.map((change) => (
              <li key={change.label} className="text-body">
                {change.label} from {change.from} to {change.to}.
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function ReasonDialog({
  open,
  onConfirm,
  onClose,
}: {
  open: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (busy) return;
    const written = reason.trim();
    if (!written || written.length > 2000) {
      setError("Write why, for the audit log.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(written);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Express settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next || busy) return;
        setError(null);
        setReason("");
        onClose();
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Save Express settings</AlertDialogTitle>
          <AlertDialogDescription>
            This applies to new orders. An order already placed keeps its fee, and a closed
            month keeps its badges.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Why</FieldLabel>
          <Textarea
            id={id}
            rows={3}
            maxLength={2000}
            value={reason}
            disabled={busy}
            onChange={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
          <FieldDescription>Kept in the audit log with your name.</FieldDescription>
        </Field>
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={busy}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="primary"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {busy ? "Saving…" : "Save changes"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
