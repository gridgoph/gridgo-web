/** Door-sticker list for a closed Top Shop month (SHOP_LEADERBOARDS_API.md).
 * Delivery records that the sticker went out. It never recomputes a badge. */

export const STICKER_REASON_MAX = 2000;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isLeaderboardMonth(value: string): boolean {
  return MONTH.test(value);
}

/** A written reason for the audit log, or null when it cannot be saved. */
export function stickerReason(value: string): string | null {
  const reason = value.trim();
  if (!reason || reason.length > STICKER_REASON_MAX) return null;
  return reason;
}

/** Home printers are named by barangay on the award; the desk still says which kind. */
export function printerWords(printerType: string): string {
  if (printerType === "home") return "Home printer";
  if (printerType === "shop") return "Shop printer";
  return "Shop printer";
}

export type StickerSortRow = {
  supplierId: string;
  name: string;
  status: "pending" | "delivered";
};

/** Stickers still to deliver come first, then the shop name. */
export function sortStickers<T extends StickerSortRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const pending = Number(a.status !== "pending") - Number(b.status !== "pending");
    if (pending !== 0) return pending;
    return a.name.localeCompare(b.name) || a.supplierId.localeCompare(b.supplierId);
  });
}

const MONTH_WORDS = new Intl.DateTimeFormat("en-PH", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

/** "November 2026" from the API's YYYY-MM. An unusable value is shown as typed. */
export function monthWords(month: string): string {
  if (!isLeaderboardMonth(month)) return month;
  const [year, mon] = month.split("-").map(Number);
  return MONTH_WORDS.format(new Date(Date.UTC(year, mon - 1, 1)));
}

/**
 * What to say when there is no sticker to mark. A closed month with winners
 * returns null so the table speaks for itself.
 */
export function stickerListCopy(closedAt: string | null, count: number): string | null {
  if (!closedAt) {
    return "This month is still open. Winners appear after it closes. Delivering a sticker never rewrites a badge already given.";
  }
  if (count === 0) return "No Top Shop this month.";
  return null;
}

/** Copy for the sticker routes' error codes. Unknown codes stay with the caller. */
export function stickerErrorText(code: string): string | null {
  switch (code) {
    case "invalid_leaderboard_month":
      return "Enter a month as YYYY-MM.";
    case "reason_required":
      return "Write why, for the audit log.";
    case "top_shop_sticker_not_found":
      return "That sticker is not on this month's list.";
    case "forbidden":
      return "You cannot update Top Shop stickers.";
    default:
      return null;
  }
}
