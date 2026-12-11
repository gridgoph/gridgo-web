/**
 * The Schedule's day cards (shop redesign, plan PR 12): what each day is
 * called and the one line under it, from the shop's hours and the jobs due.
 * Hours that have not loaded never invent a closure (`dayFace`).
 */

import type { DayFace } from "./month-board";
import { dayKeyFromDate } from "./schedule";

const SHORT_WEEKDAY = new Intl.DateTimeFormat("en-PH", { weekday: "short" });
const WEEKDAY = new Intl.DateTimeFormat("en-PH", { weekday: "long" });

/** "Today", "Tomorrow", else "Wed 21". `today` is the Manila calendar day. */
export function scheduleDayTitle(day: Date, today: Date): string {
  const key = dayKeyFromDate(day);
  if (key === dayKeyFromDate(today)) return "Today";
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (key === dayKeyFromDate(tomorrow)) return "Tomorrow";
  return `${SHORT_WEEKDAY.format(day)} ${day.getDate()}`;
}

function jobsDue(count: number): string {
  return count === 1 ? "1 job due" : `${count} jobs due`;
}

/**
 * The Week view's seven days: the chosen day and the six after it, so the
 * week opens on Today as the prototype's does, never on days already gone.
 */
export function sevenDaysFrom(anchor: Date): { start: Date; end: Date } {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 6,
    23,
    59,
    59,
    999,
  );
  return { start, end };
}

/**
 * The line under the day's name: closed (a closed day, or a day the shop
 * does not open), how many jobs are due, "Free", or that the hours are not
 * known. A closed day that still has jobs says both. A day already gone is
 * never "Free": it says nothing was due.
 */
export function scheduleDayLine(
  day: Date,
  face: DayFace,
  jobCount: number,
  past = false,
): string {
  const due = jobCount > 0 ? jobsDue(jobCount) : null;
  if (
    past &&
    !due &&
    (face === "open" || face === "booked" || face === "booked-unknown")
  ) {
    return "Nothing was due";
  }
  switch (face) {
    case "closure":
      return due ? `Closed day, ${due}` : "Closed day";
    case "not-working": {
      const closed = `Closed on ${WEEKDAY.format(day)}s`;
      return due ? `${closed}, ${due}` : closed;
    }
    case "booked":
    case "booked-unknown":
      return due ?? "Free";
    case "open":
      return "Free";
    case "unknown":
      return "Hours not known";
  }
}

/**
 * The quiet line in an empty open day still to come; nothing on a closed or
 * unknown day, or on one already gone.
 */
export function scheduleDayEmpty(
  face: DayFace,
  jobCount: number,
  past = false,
): string | null {
  return face === "open" && jobCount === 0 && !past ? "Room for new work" : null;
}
