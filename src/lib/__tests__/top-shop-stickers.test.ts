import { describe, expect, it } from "vitest";

import {
  STICKER_REASON_MAX,
  isLeaderboardMonth,
  monthWords,
  printerWords,
  sortStickers,
  stickerErrorText,
  stickerListCopy,
  stickerReason,
} from "@/lib/top-shop-stickers";

describe("top shop stickers", () => {
  it("accepts a calendar month and rejects anything else", () => {
    expect(isLeaderboardMonth("2026-11")).toBe(true);
    expect(isLeaderboardMonth("2026-00")).toBe(false);
    expect(isLeaderboardMonth("2026-13")).toBe(false);
    expect(isLeaderboardMonth("2026-1")).toBe(false);
    expect(isLeaderboardMonth("November 2026")).toBe(false);
  });

  it("keeps a trimmed reason inside the audit limit", () => {
    expect(stickerReason("  Left on the door  ")).toBe("Left on the door");
    expect(stickerReason("   ")).toBeNull();
    expect(stickerReason("a".repeat(STICKER_REASON_MAX))).toHaveLength(STICKER_REASON_MAX);
    expect(stickerReason("a".repeat(STICKER_REASON_MAX + 1))).toBeNull();
  });

  it("names the printer kind without a score", () => {
    expect(printerWords("home")).toBe("Home printer");
    expect(printerWords("shop")).toBe("Shop printer");
    expect(printerWords("other")).toBe("Shop printer");
  });

  it("lists stickers still to deliver before ones already on the door", () => {
    expect(
      sortStickers([
        { supplierId: "b", name: "Bravo", status: "pending" },
        { supplierId: "a", name: "Alpha", status: "delivered" },
        { supplierId: "c", name: "Alpha", status: "pending" },
      ]).map((row) => row.supplierId),
    ).toEqual(["c", "b", "a"]);
  });

  it("says the month in words", () => {
    expect(monthWords("2026-11")).toBe("November 2026");
    expect(monthWords("soon")).toBe("soon");
  });

  it("explains an open month and a month with no winner", () => {
    expect(stickerListCopy(null, 0)).toMatch(/still open/);
    expect(stickerListCopy(null, 0)).toMatch(/never rewrites a badge/);
    expect(stickerListCopy("2026-12-01T00:00:00.000Z", 0)).toBe("No Top Shop this month.");
    expect(stickerListCopy("2026-12-01T00:00:00.000Z", 2)).toBeNull();
  });

  it("names the sticker route errors", () => {
    expect(stickerErrorText("invalid_leaderboard_month")).toMatch(/YYYY-MM/);
    expect(stickerErrorText("reason_required")).toMatch(/audit log/);
    expect(stickerErrorText("top_shop_sticker_not_found")).toMatch(/not on this month/);
    expect(stickerErrorText("forbidden")).toMatch(/cannot update/);
    expect(stickerErrorText("something_else")).toBeNull();
  });
});
