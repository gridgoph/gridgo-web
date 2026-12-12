import { describe, expect, it } from "vitest";

import type { ShopHours, WeeklyWindow } from "@/lib/api/types";

import { defaultExtensionMinute, openNowTag, weekRows } from "./hours-week";

const MON_SAT: WeeklyWindow[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensMinute: 480,
  closesMinute: 1080,
}));

function hours(patch: Partial<ShopHours> = {}): ShopHours {
  return {
    version: 1,
    week: MON_SAT,
    closures: [],
    temporarilyClosed: false,
    isOpenNow: true,
    calendarAvailable: true,
    nextOpeningAt: null,
    todayExtension: null,
    dispatchWaits: false,
    ...patch,
  };
}

// Friday 16 Oct 2026, 10:00 AM in Manila.
const NOW = Date.parse("2026-10-16T10:00:00+08:00");

describe("weekRows", () => {
  it("lists Monday to Sunday, marks today, and reads a shut day as Closed", () => {
    const rows = weekRows(hours(), NOW);
    expect(rows.map((row) => row.short)).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
    expect(rows[0]).toMatchObject({
      hours: "8:00 AM to 6:00 PM",
      open: true,
      today: false,
    });
    expect(rows[4]).toMatchObject({ short: "Fri", today: true });
    expect(rows[6]).toMatchObject({ hours: "Closed", open: false });
  });

  it("shows a day's own hours, and two windows in order", () => {
    const rows = weekRows(
      hours({
        week: [
          ...MON_SAT,
          { weekday: 0, opensMinute: 780, closesMinute: 1020 },
          { weekday: 0, opensMinute: 480, closesMinute: 720 },
        ],
        overrides: [{ weekday: 6, opensMinute: 420, closesMinute: 900 }],
      }),
      NOW,
    );
    expect(rows[5].hours).toBe("7:00 AM to 3:00 PM");
    expect(rows[6].hours).toBe("8:00 AM to 12:00 PM, 1:00 PM to 5:00 PM");
  });
});

describe("openNowTag", () => {
  it("says when an open shop closes today, with the extension when there is one", () => {
    expect(openNowTag(hours(), NOW)).toEqual({
      tone: "success",
      icon: "circle-check",
      label: "Closes 6:00 PM",
    });
    expect(
      openNowTag(
        hours({
          todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 },
        }),
        NOW,
      ).label,
    ).toBe("Closes 8:00 PM");
  });

  it("names closed, closed for now and unreadable hours in words", () => {
    expect(openNowTag(hours({ isOpenNow: false }), NOW)).toMatchObject({
      label: "Closed",
    });
    expect(openNowTag(hours({ temporarilyClosed: true }), NOW)).toMatchObject({
      tone: "warning",
      label: "No new jobs",
    });
    expect(openNowTag(hours({ calendarAvailable: false }), NOW)).toMatchObject({
      label: "Hours need setting",
    });
  });
});

describe("defaultExtensionMinute", () => {
  it("is two hours past the usual close when GRIDGO takes that time", () => {
    expect(
      defaultExtensionMinute({
        kind: "available",
        normalClose: 1080,
        choices: [1110, 1140, 1170, 1200, 1230],
        current: null,
      }),
    ).toBe(1200);
  });

  it("falls back to the latest time left when two hours later is not on offer", () => {
    expect(
      defaultExtensionMinute({
        kind: "available",
        normalClose: 1320,
        choices: [1350, 1380, 1410],
        current: null,
      }),
    ).toBe(1410);
  });

  it("is null when no time is left or the day cannot run later", () => {
    expect(
      defaultExtensionMinute({ kind: "available", normalClose: 1080, choices: [], current: null }),
    ).toBeNull();
    expect(defaultExtensionMinute({ kind: "unavailable", reason: "Closed today" })).toBeNull();
  });
});
