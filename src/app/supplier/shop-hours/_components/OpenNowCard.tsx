"use client";

import { useState, type ReactNode } from "react";

import { WeeklyHoursCard } from "@/app/supplier/shop-hours/_components/WeeklyHoursCard";
import {
  defaultExtensionMinute,
  openNowTag,
  weekRows,
} from "@/app/supplier/_lib/hours-week";
import { DispatchNotice } from "@/components/shop-hours/DispatchNotice";
import type { ConfirmRequest } from "@/components/shop-hours/useConfirm";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusChip } from "@/components/ui/StatusChip";
import { Switch } from "@/components/ui/switch";
import type { ShopHours, WeeklyWindow } from "@/lib/api/types";
import {
  EXTENSION_LEAD_MINUTES,
  extensionPastGridgoHours,
  extensionState,
  shopStatus,
  timeLabel,
  type WeekDraft,
} from "@/lib/shop-hours";
import { cn } from "@/lib/utils";

type Props = {
  hours: ShopHours;
  now: number;
  saving: boolean;
  /** GRIDGO's own review and delivery hours, when `GET /settings` sent them. */
  operatingWeek: WeeklyWindow[] | null;
  ask: (request: ConfirmRequest) => Promise<boolean>;
  /** Sets (a minute) or ends (null) today's extension; resolves to a refusal, or null once saved. */
  onExtend: (closesMinute: number | null) => Promise<string | null>;
  /** Closes or reopens the shop for now, asking first when it closes. */
  onClosedChange: (closed: boolean) => void;
  closedError: string | null;
  /** An owner coming from Today can explicitly accept the suggested week. */
  onConfirmWeek?: () => Promise<string | null>;
  /** Saves the week and resolves to a refusal, or null once saved. */
  onSaveWeek: (draft: WeekDraft) => Promise<string | null>;
};

/**
 * The left card of Hours and closed days (the prototype's "Open now"): open
 * or not with when today ends, the two switches a shop reaches for during
 * the day (stay open later, closed for now), then the week, one row a day.
 * Both switches save when flipped, as a switch reads; the week opens in a
 * dialog and saves only from its own button.
 */
export function OpenNowCard({
  hours,
  now,
  saving,
  operatingWeek,
  ask,
  onExtend,
  onClosedChange,
  closedError,
  onConfirmWeek,
  onSaveWeek,
}: Props) {
  const status = shopStatus(hours, now, "shop");
  const tag = openNowTag(hours, now);
  // The rail and the switch below say "Closed for now"; the heading does too.
  const title = status.state === "temporarily_closed" ? "Closed for now" : status.title;
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [weekOpen, setWeekOpen] = useState(false);

  return (
    <section
      className="gg-card flex min-w-0 flex-col gap-4"
      aria-labelledby="open-now-heading"
      data-testid="open-now-card"
    >
      <div className="flex flex-col gap-1" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="open-now-heading"
            className="text-h3 text-text-primary m-0 flex-1"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {title}
          </h2>
          <StatusChip tone={tag.tone} icon={tag.icon} label={tag.label} />
        </div>
        <p className="text-caption text-text-muted m-0">{status.detail}</p>
      </div>

      <StayOpenLaterRow
        hours={hours}
        now={now}
        saving={saving}
        operatingWeek={operatingWeek}
        ask={ask}
        onSave={onExtend}
      />

      <SwitchRow
        id="temporarily-closed"
        title="Closed for now"
        detail={
          hours.temporarilyClosed
            ? "No new jobs until you switch this off. Jobs you have stay yours."
            : "No new jobs. Jobs you have stay."
        }
        checked={hours.temporarilyClosed}
        disabled={saving}
        onCheckedChange={onClosedChange}
      >
        {closedError ? (
          <p className="text-body text-error m-0" role="alert">
            {closedError}
          </p>
        ) : null}
      </SwitchRow>

      <div className="flex flex-col">
        <table className="w-full border-collapse" aria-label="Weekly hours">
          <tbody>
            {weekRows(hours, now).map((row) => (
              <tr
                key={row.weekday}
                className="border-b border-outline-subtle last:border-b-0"
                data-testid={`week-row-${row.weekday}`}
              >
                <th
                  scope="row"
                  className="text-body text-text-primary w-24 py-2.5 pr-3 text-left align-top"
                  style={{ fontFamily: "var(--font-bold)" }}
                >
                  <abbr title={row.long} className="no-underline">
                    {row.short}
                  </abbr>
                  {row.today ? (
                    <span className="text-caption text-text-muted ml-1.5 font-normal">
                      Today
                    </span>
                  ) : null}
                </th>
                <td
                  className={cn(
                    "text-body py-2.5",
                    row.open ? "text-text-primary" : "text-text-muted",
                  )}
                >
                  {row.hours}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <p className="text-caption text-text-muted m-0">Times are Philippine time.</p>
          {onConfirmWeek && (
            <Button
              variant="primary"
              disabled={saving}
              onClick={async () => {
                setConfirmError(null);
                setConfirmError(await onConfirmWeek());
              }}
            >
              Use these hours
            </Button>
          )}
          <Button disabled={saving} onClick={() => { setConfirmError(null); setWeekOpen(true); }}>
            {status.state === "unreadable" ? "Set weekly hours" : "Change weekly hours"}
          </Button>
        </div>
      </div>

      {confirmError && <p role="alert" className="text-body text-error m-0">{confirmError}</p>}
      <Dialog open={weekOpen} onOpenChange={(open) => !saving && setWeekOpen(open)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Weekly hours</DialogTitle>
            <DialogDescription>
              Pick the days you open. New jobs are timed on them; jobs you already
              accepted keep their dates.
            </DialogDescription>
          </DialogHeader>
          {/* The week scrolls inside the dialog, under its title, on a short screen. */}
          <ScrollArea className="-mr-3 [&>[data-slot=scroll-area-viewport]]:max-h-[calc(100dvh-11rem)] [&>[data-slot=scroll-area-viewport]]:pr-3">
            <WeeklyHoursCard
              bare
              hours={hours}
              now={now}
              saving={saving}
              onSave={async (draft) => {
                const refused = await onSaveWeek(draft);
                if (!refused) setWeekOpen(false);
                return refused;
              }}
            />
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** A title, a short line under it and a switch, with anything it opens below. */
function SwitchRow({
  id,
  title,
  detail,
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  id: string;
  title: string;
  detail: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid={`${id}-row`}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <label
            htmlFor={id}
            className="text-body text-text-primary"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {title}
          </label>
          <span id={`${id}-detail`} className="text-caption text-text-muted">
            {detail}
          </span>
        </div>
        <span className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
          <Switch
            id={id}
            aria-describedby={`${id}-detail`}
            checked={checked}
            disabled={disabled}
            onCheckedChange={(next) => onCheckedChange(Boolean(next))}
          />
        </span>
      </div>
      {children}
    </div>
  );
}

/**
 * Staying open later, today only. Like "Closed for now", the switch saves
 * when it is flipped: on saves two hours past the usual close (or the
 * nearest time GRIDGO takes), asking first only when that runs past GRIDGO's
 * own hours; off asks before ending it. Once saved, the times below change
 * it with the button. The switch is on only for an extension GRIDGO holds.
 */
function StayOpenLaterRow({
  hours,
  now,
  saving,
  operatingWeek,
  ask,
  onSave,
}: {
  hours: ShopHours;
  now: number;
  saving: boolean;
  operatingWeek: WeeklyWindow[] | null;
  ask: (request: ConfirmRequest) => Promise<boolean>;
  onSave: (closesMinute: number | null) => Promise<string | null>;
}) {
  const state = extensionState(hours, now);
  // The switch shows on while its own save is on the way, and only then.
  const [turningOn, setTurningOn] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const current = state.kind === "available" ? state.current : null;
  const choices = state.kind === "available" ? state.choices : [];
  const fallback =
    current && choices.includes(current.closesMinute)
      ? current.closesMinute
      : (choices[0] ?? null);
  const until = picked != null && choices.includes(picked) ? picked : fallback;
  const pastGridgo =
    until != null ? extensionPastGridgoHours(until, operatingWeek, now) : null;

  async function start() {
    const minute = defaultExtensionMinute(state);
    if (minute == null) return;
    if (extensionPastGridgoHours(minute, operatingWeek, now)) {
      const confirmed = await ask({
        title: `Stay open until ${timeLabel(minute)} today?`,
        body: "That is past GRIDGO's own hours today. Review and dispatch resume in the next working window. You can change the time after.",
        confirmLabel: `Stay open until ${timeLabel(minute)}`,
        cancelLabel: "Not now",
      });
      if (!confirmed) return;
    }
    setTurningOn(true);
    try {
      setError(await onSave(minute));
    } finally {
      setTurningOn(false);
    }
  }

  async function change() {
    if (until == null) return;
    const refused = await onSave(until);
    setError(refused);
    if (!refused) setPicked(null);
  }

  async function end() {
    if (!current) return;
    const confirmed = await ask({
      title: `End today's extension to ${timeLabel(current.closesMinute)}?`,
      body:
        state.kind === "available"
          ? `Your shop closes at its usual ${timeLabel(state.normalClose)} today. Jobs you already accepted keep their dates.`
          : "Your shop goes back to its usual hours today.",
      confirmLabel: "End extension",
      cancelLabel: "Keep it",
      destructive: true,
    });
    if (!confirmed) return;
    setError(await onSave(null));
    setPicked(null);
  }

  const detail = current
    ? `Until ${timeLabel(current.closesMinute)} today`
    : turningOn
      ? "Saving…"
      : state.kind === "available"
        ? `You usually close at ${timeLabel(state.normalClose)}. Today only.`
        : state.reason;

  return (
    <SwitchRow
      id="stay-open-later"
      title="Stay open later today"
      detail={detail}
      checked={current != null || turningOn}
      disabled={saving || turningOn || state.kind === "unavailable"}
      onCheckedChange={(next) => {
        setError(null);
        if (next) void start();
        else void end();
      }}
    >
      {current ? (
        <div className="rounded-field bg-surface-variant flex flex-col gap-3 p-3">
          <p className="text-caption text-text-secondary m-0">
            New jobs are timed with these extra hours. Jobs you already accepted keep
            their dates.
          </p>
          {hours.dispatchWaits ? <DispatchNotice /> : null}
          {choices.length ? (
            <Field>
              <FieldLabel htmlFor="extend-until">Change to</FieldLabel>
              <Select
                value={until != null ? String(until) : null}
                onValueChange={(value) => {
                  if (value == null) return;
                  setPicked(Number(value));
                  setError(null);
                }}
                disabled={saving}
              >
                <SelectTrigger
                  id="extend-until"
                  className="min-h-11 w-full bg-surface sm:w-56"
                >
                  <SelectValue>
                    {(value) =>
                      value == null ? "Pick a time" : timeLabel(Number(value))
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {choices.map((minute) => (
                    <SelectItem key={minute} value={String(minute)}>
                      {timeLabel(minute)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-caption text-text-muted m-0">
                At least {EXTENSION_LEAD_MINUTES} minutes from now, and before midnight.
              </p>
            </Field>
          ) : (
            <p className="text-caption text-text-muted m-0">
              It is too late to move it again today: a new time has to be at least{" "}
              {EXTENSION_LEAD_MINUTES} minutes away.
            </p>
          )}
          {until != null && pastGridgo && !hours.dispatchWaits ? <DispatchNotice /> : null}
          {until != null && until !== current.closesMinute ? (
            <div>
              <Button disabled={saving} onClick={() => void change()}>
                {saving ? "Saving…" : `Stay open until ${timeLabel(until)}`}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}
    </SwitchRow>
  );
}
