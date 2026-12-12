/**
 * The Hours and closed days page at a glance (shop redesign, plan PR 12): the
 * week as one row per day, and the short tag beside "Open now". Read only
 * from what `GET /me/shop-hours` sent; nothing here is a rule of its own.
 */

import type { ShopHours } from "@/lib/api/types";
import { WEEKDAYS } from "@/lib/hub-pickup";
import type { StatusIconName, StatusTone } from "@/lib/order-state";
import {
  effectiveWeek,
  manilaClock,
  shopStatus,
  timeLabel,
  todayCloseMinute,
  type ExtensionState,
} from "@/lib/shop-hours";

export type WeekRow = {
  weekday: number;
  short: string;
  long: string;
  /** "8:00 AM to 6:00 PM", two windows joined, or "Closed". */
  hours: string;
  open: boolean;
  today: boolean;
};

/** Monday first, as the shop reads its week; a day with no window reads "Closed". */
export function weekRows(
  hours: Pick<ShopHours, "week" | "overrides">,
  now: Date | number,
): WeekRow[] {
  const week = effectiveWeek(hours);
  const today = manilaClock(now).weekday;
  return WEEKDAYS.map(({ day, short, long }) => {
    const windows = week
      .filter((row) => row.weekday === day)
      .sort((a, b) => a.opensMinute - b.opensMinute);
    return {
      weekday: day,
      short,
      long,
      hours: windows.length
        ? windows
            .map(
              (row) => `${timeLabel(row.opensMinute)} to ${timeLabel(row.closesMinute)}`,
            )
            .join(", ")
        : "Closed",
      open: windows.length > 0,
      today: day === today,
    };
  });
}

export type OpenNowTag = { tone: StatusTone; icon: StatusIconName; label: string };

/**
 * The tag beside the "Open now" heading: when today ends while open (the
 * extension's close when there is one), else what the shop is now. Words and
 * an icon, never colour alone.
 */
export function openNowTag(hours: ShopHours, now: Date | number): OpenNowTag {
  const status = shopStatus(hours, now, "shop");
  switch (status.state) {
    case "temporarily_closed":
      return { tone: "warning", icon: "ban", label: "No new jobs" };
    case "unreadable":
      return { tone: "warning", icon: "triangle-alert", label: "Hours need setting" };
    case "closed":
      return { tone: "neutral", icon: "clock", label: "Closed" };
    case "open": {
      const close = todayCloseMinute(hours, now);
      return {
        tone: "success",
        icon: "circle-check",
        label: close != null ? `Closes ${timeLabel(close)}` : "Open",
      };
    }
  }
}

/** How much later than the usual close the switch stays open by default. */
export const DEFAULT_EXTENSION_MINUTES = 120;

/**
 * The time "Stay open later today" saves when it is switched on: two hours
 * past the usual close (the prototype's 6:00 PM to 8:00 PM), else the nearest
 * time GRIDGO still takes. The shop changes it right after; null when no time
 * is left today.
 */
export function defaultExtensionMinute(state: ExtensionState): number | null {
  if (state.kind !== "available" || !state.choices.length) return null;
  const target = state.normalClose + DEFAULT_EXTENSION_MINUTES;
  return state.choices.find((minute) => minute >= target) ?? state.choices[state.choices.length - 1];
}
