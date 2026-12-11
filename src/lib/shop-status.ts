/**
 * The shop's status box on the rail (and shared status-changed event):
 * "Open until …" or "Closed for now" from `GET /me/shop-status`. Pure, so it
 * can be tested without React or fetch.
 */
import type { ExpressSettings, ShopHours } from "@/lib/api/types";
import { isPaused, type MyShopStatus } from "@/lib/my-shop-status";
import { manilaClock, timeLabel } from "@/lib/shop-hours";

export type ShopStatus = {
  open: boolean | null;
  express: boolean | null;
  line: string;
};

export type RailShopStatus = {
  open: boolean | null;
  line: string;
};

/** Dispatched after the Owner changes something the pill shows, so it re-reads. */
export const SHOP_STATUS_CHANGED = "gridgo:shop-status-changed";

function closingMinuteToday(status: MyShopStatus, now: Date): number | null {
  const closes = status.todayHours.map((w) => w.closesMinute);
  const ext = status.hours?.todayExtension;
  if (ext && ext.day === manilaClock(now).dayKey) {
    closes.push(ext.closesMinute);
  }
  return closes.length ? Math.max(...closes) : null;
}

/**
 * The one-line status under the shop's name in the supplier rail:
 * - "Open until 6:00 PM" while open (from `openUntil`, active night window,
 *   or today's closing time / extension)
 * - "Closed for now" while paused, temporarily closed, or outside open hours
 * - "" when status is unknown (older server or still loading)
 */
export function railShopStatus(
  status: MyShopStatus | null,
  now: Date = new Date(),
): RailShopStatus {
  if (!status) return { open: null, line: "" };
  if (isPaused(status, now) || status.temporarilyClosed || !status.isOpenNow) {
    return { open: false, line: "Closed for now" };
  }
  const untilIso = status.openUntil ?? status.nightWindow?.endsAt ?? null;
  if (untilIso) {
    const minute = Math.floor(manilaClock(new Date(untilIso)).minute);
    return { open: true, line: `Open until ${timeLabel(minute)}` };
  }
  const closes = closingMinuteToday(status, now);
  return {
    open: true,
    line: closes != null ? `Open until ${timeLabel(closes)}` : "Open now",
  };
}

export function shopStatus(
  hours: Pick<ShopHours, "isOpenNow" | "temporarilyClosed"> | null,
  express: Pick<ExpressSettings, "expressEnabled"> | null,
): ShopStatus {
  const open = hours ? hours.isOpenNow && !hours.temporarilyClosed : null;
  const on = express ? express.expressEnabled : null;
  const parts = [
    open == null ? null : open ? "Open" : hours?.temporarilyClosed ? "Closed for now" : "Closed",
    on == null ? null : on ? "Express on" : "Express off",
  ].filter(Boolean);
  return { open, express: on, line: parts.join(" · ") };
}
