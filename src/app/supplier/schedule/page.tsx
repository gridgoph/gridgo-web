"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { useLiveReload } from "@/lib/live/useLiveReload";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  buildScheduleEntries,
  scheduleToday,
  dayContaining,
  dayKeyFromDate,
  eachDayInRange,
  filterEntriesInRange,
  formatRangeLabel,
  groupEntriesByDay,
  monthContaining,
  shiftRange,
  type ScheduleEntry,
  type ScheduleViewMode,
} from "@/app/supplier/_lib/schedule";
import { dayFace, monthCellLabel } from "@/app/supplier/_lib/month-board";
import {
  scheduleDayEmpty,
  scheduleDayLine,
  scheduleDayTitle,
  sevenDaysFrom,
} from "@/app/supplier/_lib/schedule-days";
import { ScheduleTicket } from "@/app/supplier/schedule/_components/ScheduleTicket";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError, getMyShopHours, listJobs } from "@/lib/api/client";
import type { Order, ShopHours } from "@/lib/api/types";
import { cn } from "@/lib/utils";

function useIsNarrow(breakpoint = 768): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [breakpoint]);
  return narrow;
}

/**
 * One day of the week (the prototype's Schedule column): its name, one line
 * saying whether it is closed, free or how many jobs are due, then the
 * tickets due that day, soonest first. Today wears the ink edge.
 */
function DayCard({
  day,
  today,
  hours,
  entries,
  pending,
  onOpen,
}: {
  day: Date;
  today: Date;
  hours: ShopHours | null;
  entries: ScheduleEntry[];
  pending: boolean;
  onOpen: (orderId: string) => void;
}) {
  const key = dayKeyFromDate(day);
  const isToday = key === dayKeyFromDate(today);
  const past = key < dayKeyFromDate(today);
  const face = dayFace(day, hours, entries.length);
  const closed = face === "closure" || face === "not-working";
  const empty = scheduleDayEmpty(face, entries.length, past);
  const headingId = `day-${key}`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "gg-card flex min-w-0 flex-col gap-2 p-3 md:min-h-60",
        isToday && "border-2 border-foreground",
        closed && !entries.length && "bg-surface-variant",
      )}
      data-testid={`schedule-day-${key}`}
      data-today={isToday || undefined}
    >
      <div className="flex flex-col">
        <h2
          id={headingId}
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {scheduleDayTitle(day, today)}
          {isToday ? null : (
            <span className="sr-only">
              {`, ${new Intl.DateTimeFormat("en-PH", { weekday: "long", day: "numeric", month: "long" }).format(day)}`}
            </span>
          )}
        </h2>
        <p className="text-caption text-text-muted m-0">
          {pending ? "Loading jobs" : scheduleDayLine(day, face, entries.length, past)}
        </p>
      </div>
      {pending ? (
        <Skeleton className="h-16 w-full rounded-field" aria-hidden />
      ) : (
        <>
          {entries.map((entry) => (
            <ScheduleTicket key={entry.job.id} entry={entry} onOpen={onOpen} />
          ))}
          {empty ? <p className="text-caption text-text-muted m-0">{empty}</p> : null}
        </>
      )}
    </section>
  );
}

function monthCells(anchor: Date): { date: Date; inMonth: boolean }[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(1 - lead);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return { date, inMonth: date.getMonth() === first.getMonth() };
  });
}

function MonthBoard({
  anchor,
  today,
  hours,
  byDay,
  pending,
  onSelect,
  onOpen,
}: {
  anchor: Date;
  today: Date;
  hours: ShopHours | null;
  byDay: Map<string, ScheduleEntry[]>;
  pending: boolean;
  onSelect: (day: Date) => void;
  onOpen: (orderId: string) => void;
}) {
  const selectedKey = dayKeyFromDate(anchor);
  const selectedEntries = byDay.get(selectedKey) ?? [];
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div
        className="gg-card grid grid-cols-7 gap-1 p-2 md:p-3"
        role="group"
        aria-label="Month schedule"
        aria-busy={pending || undefined}
      >
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
          <span
            key={day}
            className="text-caption text-text-secondary text-center"
            aria-hidden
          >
            {day}
          </span>
        ))}
        {monthCells(anchor).map(({ date, inMonth }) => {
          const key = dayKeyFromDate(date);
          const count = byDay.get(key)?.length ?? 0;
          const face = dayFace(date, hours, count);
          const label = monthCellLabel(face);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={key === selectedKey}
              aria-label={`${new Intl.DateTimeFormat("en-PH", { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(date)}: ${pending ? "Loading jobs" : label}${!pending && count ? `, ${count} job${count === 1 ? "" : "s"} due` : ""}`}
              disabled={!inMonth}
              className="flex min-h-11 min-w-0 cursor-pointer flex-col items-start rounded-field border border-outline-subtle px-1 py-1 text-left hover:bg-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground aria-pressed:border-outline aria-pressed:bg-surface-variant disabled:cursor-default disabled:opacity-40"
              onClick={() => onSelect(date)}
            >
              <span className="text-caption text-text-primary">{date.getDate()}</span>
              {inMonth ? (
                <span className="text-caption text-text-muted break-words">
                  {pending ? "Loading jobs" : label}
                  {!pending && count ? `, ${count}` : ""}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <DayCard
        day={anchor}
        today={today}
        hours={hours}
        entries={selectedEntries}
        pending={pending}
        onOpen={onOpen}
      />
    </div>
  );
}

export default function SupplierSchedulePage() {
  const [jobs, setJobs] = useState<Order[] | null>(null);
  const [hours, setHours] = useState<ShopHours | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoursError, setHoursError] = useState(false);
  const [mode, setMode] = useState<ScheduleViewMode>("week");
  const [anchor, setAnchor] = useState(() => scheduleToday());
  const isNarrow = useIsNarrow(768);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const [nextJobs, nextHours] = await Promise.allSettled([
          listJobs(),
          getMyShopHours(),
        ]);
        if (nextHours.status === "fulfilled") setHours(nextHours.value);
        setHoursError(nextHours.status === "rejected");
        if (nextJobs.status === "rejected") throw nextJobs.reason;
        setJobs(nextJobs.value);
      } catch (err) {
        if (err instanceof ApiError) {
          setError(
            err.status === 403
              ? "The Schedule is only for shop accounts."
              : `Could not load your schedule (${err.code}).`,
          );
        } else {
          setError(
            "Could not load your schedule. Check this PC's connection and try again.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload(["jobs", "availability"], load);

  useEffect(() => {
    void load();
  }, [load]);

  // A ticket opens in the drawer, as on the Board; a step there rereads the week.
  const drawer = useTicketDrawer();
  const openTicket = (orderId: string) =>
    drawer.openTicket(orderId, { onChange: () => void load() });

  const range = useMemo(
    () =>
      mode === "day"
        ? dayContaining(anchor)
        : mode === "week"
          ? sevenDaysFrom(anchor)
          : monthContaining(anchor),
    [mode, anchor],
  );

  const entries = useMemo(() => (jobs ? buildScheduleEntries(jobs) : []), [jobs]);
  const visible = useMemo(() => filterEntriesInRange(entries, range), [entries, range]);
  const byDay = useMemo(() => groupEntriesByDay(visible), [visible]);
  const days = useMemo(() => eachDayInRange(range), [range]);
  const today = scheduleToday();
  const undated = entries.filter((entry) => !entry.dayKey);

  const pending = loading && !jobs;

  if (!pending && !jobs) {
    return (
      <ErrorState
        body={error ?? "Could not load your schedule."}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  }

  const step = (direction: 1 | -1) =>
    setAnchor((a) => {
      if (mode === "week") {
        return new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * direction);
      }
      const r = mode === "day" ? dayContaining(a) : monthContaining(a);
      return shiftRange(r, mode, direction).start;
    });
  const unit = mode === "day" ? "day" : mode === "week" ? "week" : "month";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-caption text-text-secondary m-0 basis-full lg:flex-1 lg:basis-auto">
          Tickets sit on the day they must be ready, in Manila time.
        </p>
        <p
          className="text-body text-text-primary m-0 basis-full whitespace-nowrap md:basis-auto md:flex-1 lg:flex-none"
          style={{ fontFamily: "var(--font-medium)" }}
          aria-live="polite"
        >
          {formatRangeLabel(range, mode)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            value={[mode]}
            onValueChange={(values) => {
              const next = values[0] as ScheduleViewMode | undefined;
              if (next) setMode(next);
            }}
            variant="outline"
            spacing={0}
            aria-label="Show a day, a week or a month"
          >
            <ToggleGroupItem value="day">Day</ToggleGroupItem>
            <ToggleGroupItem value="week">Week</ToggleGroupItem>
            <ToggleGroupItem value="month">Month</ToggleGroupItem>
          </ToggleGroup>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={`Previous ${unit}`}
                  onClick={() => step(-1)}
                />
              }
            >
              <ChevronLeft aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{`Previous ${unit}`}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={`Next ${unit}`}
                  onClick={() => step(1)}
                />
              }
            >
              <ChevronRight aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{`Next ${unit}`}</TooltipContent>
          </Tooltip>
          <Button variant="secondary" onClick={() => setAnchor(scheduleToday())}>
            Today
          </Button>
        </div>
      </div>

      {hours?.temporarilyClosed ? (
        <p className="text-body text-text-secondary m-0">
          Closed for now: GRIDGO sends no new jobs. The jobs you have stay on their days.{" "}
          <Link className="underline underline-offset-2" href="/supplier/shop-hours">
            Hours and closed days
          </Link>
        </p>
      ) : null}
      {hours?.calendarAvailable === false ? (
        <p className="text-body text-text-secondary m-0">
          GRIDGO cannot read your saved hours, so closed days are not shown.{" "}
          <Link className="underline underline-offset-2" href="/supplier/shop-hours">
            Set your hours
          </Link>
          .
        </p>
      ) : null}
      {error || hoursError ? (
        <div role="alert" className="gg-card flex flex-wrap items-center gap-3">
          <p className="text-body m-0 flex-1">
            {error
              ? "Could not refresh your jobs. The schedule on screen is unchanged."
              : "Could not refresh your hours and closed days. The ones on screen are unchanged."}
          </p>
          <Button variant="secondary" disabled={loading} onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : null}

      {!pending && !entries.length && mode !== "month" ? (
        <EmptyState
          title="Nothing on your schedule"
          body="Jobs you accept sit here on the day they must be ready. New offers wait on the Board."
          action={
            <Button
              variant="secondary"
              nativeButton={false}
              render={<Link href="/supplier/board" />}
            >
              Open the Board
            </Button>
          }
        />
      ) : mode === "month" ? (
        <MonthBoard
          anchor={anchor}
          today={today}
          hours={hours}
          byDay={byDay}
          pending={pending}
          onSelect={setAnchor}
          onOpen={openTicket}
        />
      ) : (
        <div
          className={cn(
            "grid gap-2",
            // A phone (or one day) lists the days down the page; wider screens
            // set the week side by side, as many columns as fit.
            !isNarrow &&
              mode === "week" &&
              "grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]",
          )}
          aria-label={mode === "week" ? "Week schedule" : "Day schedule"}
          aria-busy={pending || undefined}
          data-testid="schedule-days"
        >
          {days.map((day) => (
            <DayCard
              key={dayKeyFromDate(day)}
              day={day}
              today={today}
              hours={hours}
              entries={byDay.get(dayKeyFromDate(day)) ?? []}
              pending={pending}
              onOpen={openTicket}
            />
          ))}
        </div>
      )}

      {!pending && undated.length ? (
        <section
          className="gg-card flex flex-col gap-2"
          aria-labelledby="undated-heading"
        >
          <h2
            id="undated-heading"
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            Ready-by not recorded
          </h2>
          <p className="text-caption text-text-muted m-0">
            These jobs have no ready-by date, so they sit on no day.
          </p>
          <div className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
            {undated.map((entry) => (
              <ScheduleTicket key={entry.job.id} entry={entry} onOpen={openTicket} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
