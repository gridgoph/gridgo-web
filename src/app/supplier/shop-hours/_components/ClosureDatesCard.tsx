"use client";

import { useState } from "react";
import { X } from "lucide-react";

import type { ConfirmRequest } from "@/components/shop-hours/useConfirm";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ScheduleClosure } from "@/lib/api/types";
import { closureLabel } from "@/lib/operating-hours";
import {
  MAX_CLOSED_DAYS,
  closedDayCount,
  closureLengthLabel,
  manilaClock,
  validateClosure,
  withClosure,
  withoutClosure,
} from "@/lib/shop-hours";
import { cn } from "@/lib/utils";

type Props = {
  closures: ScheduleClosure[];
  now: number;
  saving: boolean;
  ask: (request: ConfirmRequest) => Promise<boolean>;
  /** Saves the whole closure list; resolves to a refusal, or null once saved. */
  onSave: (closures: ScheduleClosure[]) => Promise<string | null>;
};

type Editing = { replacing: ScheduleClosure | null };

/**
 * Dates the shop is shut (holidays, a maintenance day), saved with GRIDGO so
 * a job is never timed across them. A past closure is kept until removed,
 * because it still counts toward the 90-date limit. A closure is known by its
 * dates (the API keeps no id), so changing one replaces that run.
 */
export function ClosureDatesCard({ closures, now, saving, ask, onSave }: Props) {
  const today = manilaClock(now).dayKey;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function remove(closure: ScheduleClosure) {
    const confirmed = await ask({
      title: `Remove the closed days ${closureLabel(closure)}?`,
      body: "GRIDGO will count those dates as open days again when it times new jobs.",
      confirmLabel: "Remove closed days",
      cancelLabel: "Keep it",
      destructive: true,
    });
    if (!confirmed) return;
    const refused = await onSave(withoutClosure(closures, closure));
    setNotice(refused ? { tone: "error", text: refused } : { tone: "success", text: "Closed days removed." });
  }

  const used = closedDayCount(closures);
  return (
    <section
      className="gg-card flex min-w-0 flex-col gap-3"
      aria-labelledby="closure-dates-heading"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="closure-dates-heading"
          className="text-h3 text-text-primary m-0"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          Closed days
        </h2>
        <p className="text-caption text-text-muted m-0 max-w-prose">
          Holidays and other days you are shut. GRIDGO does not time a job across them, and
          clients see your shop as closed.
        </p>
      </div>

      {closures.length ? (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Closed days">
          {closures.map((closure) => {
            const label = closureLabel(closure);
            const past = closure.endDay < today;
            const running = !past && closure.startDay <= today;
            return (
              <li
                key={`${closure.startDay}-${closure.endDay}`}
                className="flex min-h-11 items-center gap-2 border-b border-outline-subtle py-2"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn("text-body", past ? "text-text-muted" : "text-text-primary")}
                    style={past ? undefined : { fontFamily: "var(--font-bold)" }}
                  >
                    {label}
                  </span>
                  <span className="text-caption text-text-muted">
                    {closureLengthLabel(closure)}
                    {past ? ", passed" : running ? ", closed today" : ""}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  className="min-h-11 px-2 underline underline-offset-4"
                  style={{ fontFamily: "var(--font-bold)" }}
                  disabled={saving}
                  aria-label={`Change closed days ${label}`}
                  onClick={() => {
                    setNotice(null);
                    setEditing({ replacing: closure });
                  }}
                >
                  Change
                </Button>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={saving}
                        aria-label={`Remove closed days ${label}`}
                        onClick={() => void remove(closure)}
                      />
                    }
                  >
                    <X aria-hidden />
                  </TooltipTrigger>
                  <TooltipContent>Remove</TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-body text-text-secondary m-0">
          No closed days yet. Add one before a holiday so no job is timed across it.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          disabled={saving}
          onClick={() => {
            setNotice(null);
            setEditing({ replacing: null });
          }}
        >
          Add closed days
        </Button>
        {closures.length ? (
          <p className="text-caption text-text-muted m-0 tabular-nums">
            {used} of {MAX_CLOSED_DAYS} closed days used.
          </p>
        ) : null}
      </div>

      {notice ? (
        <p
          className={notice.tone === "error" ? "text-body text-error m-0" : "text-caption text-success m-0"}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      ) : null}

      <ClosureDialog
        key={editing ? `${editing.replacing?.startDay ?? "new"}-${editing.replacing?.endDay ?? ""}` : "closed"}
        editing={editing}
        closures={closures}
        today={today}
        saving={saving}
        onClose={() => setEditing(null)}
        onSave={async (next) => {
          const refused = await onSave(withClosure(closures, next, editing?.replacing ?? null));
          if (!refused) {
            setEditing(null);
            setNotice({
              tone: "success",
              text: editing?.replacing ? "Closed days changed." : "Closed days added.",
            });
          }
          return refused;
        }}
      />
    </section>
  );
}

function ClosureDialog({
  editing,
  closures,
  today,
  saving,
  onClose,
  onSave,
}: {
  editing: Editing | null;
  closures: ScheduleClosure[];
  today: string;
  saving: boolean;
  onClose: () => void;
  onSave: (closure: ScheduleClosure) => Promise<string | null>;
}) {
  const replacing = editing?.replacing ?? null;
  const [startDay, setStartDay] = useState(replacing?.startDay ?? today);
  const [endDay, setEndDay] = useState(replacing?.endDay ?? today);
  const [error, setError] = useState<string | null>(null);
  const candidate = { startDay, endDay };
  // A past closure being changed may keep its first date; a new one starts today or later.
  const earliest = replacing && replacing.startDay < today ? replacing.startDay : today;

  async function save() {
    const problem = validateClosure(candidate, closures, replacing);
    if (problem) {
      setError(problem);
      return;
    }
    setError(await onSave(candidate));
  }

  return (
    <Dialog open={editing !== null} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{replacing ? "Change closed days" : "Add closed days"}</DialogTitle>
          <DialogDescription>
            Jobs you already accepted keep their dates. Dates are Philippine dates.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="closure-start">First closed day</FieldLabel>
            <Input
              id="closure-start"
              type="date"
              value={startDay}
              min={earliest}
              disabled={saving}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                const next = event.target.value;
                setStartDay(next);
                if (next > endDay) setEndDay(next);
                setError(null);
              }}
            />
          </Field>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="closure-end">Last closed day</FieldLabel>
            <Input
              id="closure-end"
              type="date"
              value={endDay}
              min={startDay || earliest}
              disabled={saving}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setEndDay(event.target.value);
                setError(null);
              }}
            />
            <FieldDescription>The same day for a one-day closure.</FieldDescription>
          </Field>
        </FieldGroup>
        {startDay && endDay && endDay >= startDay ? (
          <p className="text-body text-text-primary m-0">
            Closed {closureLabel(candidate)}: {closureLengthLabel(candidate)}.
          </p>
        ) : null}
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => void save()}>
            {saving ? "Saving…" : replacing ? "Save closed days" : "Add closed days"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
