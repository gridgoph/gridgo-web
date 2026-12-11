import { describe, expect, it } from "vitest";

import { normalizeMyShopStatus, type MyShopStatus } from "@/lib/my-shop-status";
import { railShopStatus, railStatusExpiresAt } from "@/lib/shop-status";

// 10:00 AM in Asia/Manila (2026-11-22).
const NOW = new Date("2026-11-22T02:00:00Z");

function status(over: Record<string, unknown> = {}): MyShopStatus {
  const parsed = normalizeMyShopStatus({
    supplierId: "shop_1",
    shopName: "Test Print Shop",
    version: 3,
    hours: {
      temporarilyClosed: false,
      isOpenNow: true,
      schedule: { week: [{ weekday: 0, opensMinute: 480, closesMinute: 1080 }] },
    },
    todayHours: [{ opensMinute: 480, closesMinute: 1080 }],
    isOpenNow: true,
    nextOpeningAt: null,
    expressEnabled: true,
    nightJobs: "off",
    nightWindow: null,
    printerDemandPings: false,
    pausedUntil: null,
    ...over,
  });
  if (!parsed) throw new Error("expected valid MyShopStatus fixture");
  return parsed;
}

describe("railShopStatus", () => {
  it("stays silent when status has not loaded or is unavailable (older-server safe)", () => {
    expect(railShopStatus(null, NOW)).toEqual({ open: null, line: "" });
  });

  it("shows Open until the closing time from todayHours", () => {
    expect(railShopStatus(status(), NOW)).toEqual({
      open: true,
      line: "Open until 6:00 PM",
    });
  });

  it("extends the closing time when today has an extension", () => {
    const extended = status({
      hours: {
        temporarilyClosed: false,
        isOpenNow: true,
        schedule: { week: [{ weekday: 0, opensMinute: 480, closesMinute: 1080 }] },
        todayExtension: { day: "2026-11-22", opensMinute: 480, closesMinute: 1200 },
      },
    });
    expect(railShopStatus(extended, NOW)).toEqual({
      open: true,
      line: "Open until 8:00 PM",
    });
  });

  it("closes at the end of the window the shop is in on split hours, not the day's last close", () => {
    const split = status({
      todayHours: [
        { opensMinute: 480, closesMinute: 720 },
        { opensMinute: 780, closesMinute: 1080 },
      ],
    });
    // 10:00 AM: the morning window ends at noon.
    expect(railShopStatus(split, NOW)).toEqual({
      open: true,
      line: "Open until 12:00 PM",
    });
    // 2:00 PM: the afternoon window ends at 6 PM.
    expect(railShopStatus(split, new Date("2026-11-22T06:00:00Z"))).toEqual({
      open: true,
      line: "Open until 6:00 PM",
    });
  });

  it("carries the closing time on through a window that starts before the current one ends", () => {
    const touching = status({
      todayHours: [
        { opensMinute: 480, closesMinute: 720 },
        { opensMinute: 720, closesMinute: 1080 },
      ],
    });
    expect(railShopStatus(touching, NOW)).toEqual({
      open: true,
      line: "Open until 6:00 PM",
    });
  });

  it("says Open now when the API says open but no window holds the current minute", () => {
    const later = status({ todayHours: [{ opensMinute: 780, closesMinute: 1080 }] });
    expect(railShopStatus(later, NOW)).toEqual({ open: true, line: "Open now" });
  });

  it("prefers an explicit openUntil timestamp when the API sends one", () => {
    // 2026-11-22T11:30:00Z = 7:30 PM Asia/Manila
    expect(railShopStatus(status({ openUntil: "2026-11-22T11:30:00Z" }), NOW)).toEqual({
      open: true,
      line: "Open until 7:30 PM",
    });
  });

  it("uses My shop's night wording in an active night window", () => {
    const night = status({
      nightWindow: {
        night: "2026-11-22",
        startsAt: "2026-11-22T10:00:00Z",
        endsAt: "2026-11-22T15:00:00Z",
      },
    });
    expect(railShopStatus(night, NOW)).toEqual({
      open: true,
      line: "Night jobs until 11 PM",
    });
  });

  it("falls back to Open now when open with no closing window", () => {
    expect(railShopStatus(status({ todayHours: [] }), NOW)).toEqual({
      open: true,
      line: "Open now",
    });
  });

  it("says Closed outside opening hours, or when it opens next", () => {
    expect(railShopStatus(status({ isOpenNow: false }), NOW)).toEqual({
      open: false,
      line: "Closed",
    });
    // 2026-11-23T00:00:00Z = 8:00 AM Monday in Manila.
    expect(
      railShopStatus(
        status({ isOpenNow: false, nextOpeningAt: "2026-11-23T00:00:00Z" }),
        NOW,
      ).line,
    ).toMatch(/^Opens .*8 AM$/);
  });

  it("keeps Closed for now for the Owner's manual close only", () => {
    expect(
      railShopStatus(
        status({
          hours: { temporarilyClosed: true, isOpenNow: false, schedule: { week: [] } },
          isOpenNow: false,
        }),
        NOW,
      ),
    ).toEqual({ open: false, line: "Closed for now" });
  });

  it("says until when a pause lasts", () => {
    const paused = railShopStatus(status({ pausedUntil: "2026-11-22T03:00:00Z" }), NOW);
    expect(paused.open).toBe(false);
    expect(paused.line).toMatch(/^Paused until 11/);
  });

  it("adds Express off when the shop switched Express off, and nothing on an older server", () => {
    expect(railShopStatus(status({ expressEnabled: false }), NOW)).toEqual({
      open: true,
      line: "Open until 6:00 PM · Express off",
    });
    expect(
      railShopStatus(status({ expressEnabled: false, isOpenNow: false }), NOW),
    ).toEqual({
      open: false,
      line: "Closed · Express off",
    });
    expect(railShopStatus(status({ expressEnabled: undefined }), NOW).line).toBe(
      "Open until 6:00 PM",
    );
  });

  it("ignores an already-elapsed pause when open", () => {
    expect(railShopStatus(status({ pausedUntil: "2026-11-22T01:00:00Z" }), NOW)).toEqual({
      open: true,
      line: "Open until 6:00 PM",
    });
  });
});

describe("railStatusExpiresAt", () => {
  it("is the closing minute of the current window, so the rail re-reads at noon on split hours", () => {
    const split = status({
      todayHours: [
        { opensMinute: 480, closesMinute: 720 },
        { opensMinute: 780, closesMinute: 1080 },
      ],
    });
    // Noon Manila = 04:00Z.
    expect(railStatusExpiresAt(split, NOW)).toBe(Date.parse("2026-11-22T04:00:00Z"));
  });

  it("uses openUntil, the end of a pause, or the next opening", () => {
    expect(railStatusExpiresAt(status({ openUntil: "2026-11-22T11:30:00Z" }), NOW)).toBe(
      Date.parse("2026-11-22T11:30:00Z"),
    );
    expect(
      railStatusExpiresAt(status({ pausedUntil: "2026-11-22T03:00:00Z" }), NOW),
    ).toBe(Date.parse("2026-11-22T03:00:00Z"));
    expect(
      railStatusExpiresAt(
        status({ isOpenNow: false, nextOpeningAt: "2026-11-23T00:00:00Z" }),
        NOW,
      ),
    ).toBe(Date.parse("2026-11-23T00:00:00Z"));
  });

  it("is null when nothing is due (closed by the Owner, or open with no window)", () => {
    expect(
      railStatusExpiresAt(
        status({
          hours: { temporarilyClosed: true, isOpenNow: false, schedule: { week: [] } },
        }),
        NOW,
      ),
    ).toBeNull();
    expect(railStatusExpiresAt(status({ todayHours: [] }), NOW)).toBeNull();
  });
});
