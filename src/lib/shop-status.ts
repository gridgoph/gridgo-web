/**
 * The shop's status box on the rail (and shared status-changed event):
 * "Open until …", "Opens …", "Closed for now" and the rest from
 * `GET /me/shop-status`. Pure, so it
 * can be tested without React or fetch.
 */
import { isPaused, signOf, type MyShopStatus } from "@/lib/my-shop-status";
import { manilaClock, timeLabel } from "@/lib/shop-hours";

export type RailShopStatus = {
  open: boolean | null;
  line: string;
};

/** Dispatched after the Owner changes something the pill shows, so it re-reads. */
export const SHOP_STATUS_CHANGED = "gridgo:shop-status-changed";

/**
 * When the window the shop is in right now closes. Split hours (8–12, 13–18)
 * close at noon in the morning, not at 6 PM, so only the window holding the
 * current minute counts, carried on through any window (or today's extension)
 * that starts before it ends. Null when no window holds the current minute.
 */
export function closingMinuteToday(status: MyShopStatus, now: Date): number | null {
  const clock = manilaClock(now);
  const windows = status.todayHours.map((w) => ({
    opens: w.opensMinute,
    closes: w.closesMinute,
  }));
  const ext = status.hours?.todayExtension;
  if (ext && ext.day === clock.dayKey) {
    windows.push({ opens: ext.opensMinute, closes: ext.closesMinute });
  }
  const current = windows.filter(
    (w) => w.opens <= clock.minute && clock.minute < w.closes,
  );
  if (!current.length) return null;
  let closes = Math.max(...current.map((w) => w.closes));
  for (let grew = true; grew;) {
    grew = false;
    for (const w of windows) {
      if (w.opens <= closes && w.closes > closes) {
        closes = w.closes;
        grew = true;
      }
    }
  }
  return closes;
}

/**
 * The one-line status under the shop's name in the supplier rail. It reads
 * the payload through My shop's `signOf`, so the rail and the hanging sign
 * never disagree:
 * - open: "Open until 6:00 PM" (from `openUntil`, or the window the shop is
 *   in now), "Night jobs until 11:00 PM" in an active night window, else
 *   "Open now"
 * - outside opening hours: "Opens 8 AM" from `nextOpeningAt`, else "Closed"
 * - "Closed for now" only for the Owner's manual close; a pause says until when
 * - " · Express off" when the shop switched Express off
 * - "" when status is unknown (older server or still loading)
 */
export function railShopStatus(
  status: MyShopStatus | null,
  now: Date = new Date(),
): RailShopStatus {
  if (!status) return { open: null, line: "" };
  const sign = signOf(status, now);
  const express = status.expressEnabled === false ? " · Express off" : "";
  if (!sign.open) {
    const line =
      sign.action === "open"
        ? "Closed for now"
        : sign.action === "hours" && !status.nextOpeningAt
          ? "Closed"
          : sign.line;
    return { open: false, line: line + express };
  }
  if (status.nightWindow) return { open: true, line: sign.line + express };
  if (status.openUntil) {
    const minute = Math.floor(manilaClock(new Date(status.openUntil)).minute);
    return { open: true, line: `Open until ${timeLabel(minute)}${express}` };
  }
  const closes = closingMinuteToday(status, now);
  return {
    open: true,
    line: (closes != null ? `Open until ${timeLabel(closes)}` : "Open now") + express,
  };
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * When the rail line stops being true and `/me/shop-status` should be read
 * again: the closing time it names while open, the end of a pause, or the next
 * opening while closed. Null when nothing is due.
 */
export function railStatusExpiresAt(
  status: MyShopStatus,
  now: Date = new Date(),
): number | null {
  if (isPaused(status, now)) return parseMs(status.pausedUntil);
  if (status.temporarilyClosed) return null;
  if (!status.isOpenNow) return parseMs(status.nextOpeningAt);
  const until = parseMs(status.openUntil ?? status.nightWindow?.endsAt ?? null);
  if (until != null) return until;
  const closes = closingMinuteToday(status, now);
  if (closes == null) return null;
  return now.getTime() + (closes - manilaClock(now).minute) * 60_000;
}
