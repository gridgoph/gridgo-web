import { describe, expect, it } from "vitest";

import { normalizeMyShopStatus, type MyShopStatus } from "@/lib/my-shop-status";
import { railShopStatus } from "@/lib/shop-status";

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

  it("prefers an explicit openUntil timestamp when the API sends one", () => {
    // 2026-11-22T11:30:00Z = 7:30 PM Asia/Manila
    expect(
      railShopStatus(status({ openUntil: "2026-11-22T11:30:00Z" }), NOW),
    ).toEqual({
      open: true,
      line: "Open until 7:30 PM",
    });
  });

  it("uses an active night window's end time while open", () => {
    const night = status({
      nightWindow: {
        night: "2026-11-22",
        startsAt: "2026-11-22T10:00:00Z",
        endsAt: "2026-11-22T15:00:00Z",
      },
    });
    expect(railShopStatus(night, NOW)).toEqual({
      open: true,
      line: "Open until 11:00 PM",
    });
  });

  it("falls back to Open now when open with no closing window", () => {
    expect(railShopStatus(status({ todayHours: [] }), NOW)).toEqual({
      open: true,
      line: "Open now",
    });
  });

  it("shows Closed for now when closed, temporarily closed, or paused", () => {
    expect(railShopStatus(status({ isOpenNow: false }), NOW)).toEqual({
      open: false,
      line: "Closed for now",
    });
    expect(
      railShopStatus(
        status({
          hours: { temporarilyClosed: true, isOpenNow: false, schedule: { week: [] } },
        }),
        NOW,
      ),
    ).toEqual({ open: false, line: "Closed for now" });
    expect(
      railShopStatus(status({ pausedUntil: "2026-11-22T03:00:00Z" }), NOW),
    ).toEqual({ open: false, line: "Closed for now" });
  });

  it("ignores an already-elapsed pause when open", () => {
    expect(
      railShopStatus(status({ pausedUntil: "2026-11-22T01:00:00Z" }), NOW),
    ).toEqual({ open: true, line: "Open until 6:00 PM" });
  });
});
