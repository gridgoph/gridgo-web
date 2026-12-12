import { describe, expect, it } from "vitest";

import type { ShopHours, WeeklyWindow } from "@/lib/api/types";
import {
  changedOwnDay,
  closedDayCount,
  dayWindow,
  draftDayHours,
  effectiveWeek,
  extensionPastGridgoHours,
  extensionState,
  manilaClock,
  normalizeShopHours,
  normalizeShopHoursList,
  openDaysLabel,
  overridesFromDraft,
  schedulePatch,
  shopStatus,
  sortShopRows,
  timeLabel,
  todayCloseMinute,
  validateClosure,
  validateWeekDraft,
  weekDraftChanged,
  weekDraftOf,
  weekFromDraft,
  weekLabel,
  withOwnHours,
} from "@/lib/shop-hours";

/** A Manila wall-clock time. 16 Oct 2026 is a Friday (weekday 5). */
const at = (local: string) => new Date(`${local}:00+08:00`).getTime();

const MON_SAT: WeeklyWindow[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensMinute: 480,
  closesMinute: 1080,
}));

/** What `GET /me/shop-hours` answered on a local API (gridgo-api dev) for a seeded shop. */
const DEV_HOURS = {
  timeZone: "Asia/Manila",
  schedule: { utcOffsetMinutes: 480, week: MON_SAT, closures: [] },
  version: 1,
  temporarilyClosed: false,
  isOpenNow: false,
  nextOpeningAt: "2026-10-16T00:00:00.000Z",
  todayExtension: null,
  calendarAvailable: true,
  dispatchNotice: null,
  features: { multipleWindows: false, overnightWindows: false, riderShifts: false, hubDays: false },
};

function hours(patch: Partial<ShopHours> = {}): ShopHours {
  return { ...(normalizeShopHours(DEV_HOURS) as ShopHours), ...patch };
}

describe("normalizeShopHours", () => {
  it("reads the API's answer", () => {
    expect(hours()).toEqual({
      version: 1,
      week: MON_SAT,
      overrides: [],
      closures: [],
      temporarilyClosed: false,
      isOpenNow: false,
      calendarAvailable: true,
      nextOpeningAt: "2026-10-16T00:00:00.000Z",
      todayExtension: null,
      dispatchWaits: false,
    });
  });

  it("drops rows it cannot read, sorts closures and reads the dispatch notice", () => {
    const read = normalizeShopHours({
      ...DEV_HOURS,
      schedule: {
        week: [
          { weekday: 9, opensMinute: 0, closesMinute: 60 },
          { weekday: 1, opensMinute: 600, closesMinute: 500 },
          MON_SAT[0],
        ],
        closures: [
          { startDay: "2026-12-30", endDay: "2026-12-31" },
          { startDay: "2026-12-24", endDay: "2026-12-26" },
          { startDay: "2026-12-28", endDay: "2026-12-27" },
          "Christmas",
        ],
      },
      dispatchNotice: "review_and_dispatch_in_next_working_window",
    });
    expect(read?.week).toEqual([MON_SAT[0]]);
    expect(read?.closures).toEqual([
      { startDay: "2026-12-24", endDay: "2026-12-26" },
      { startDay: "2026-12-30", endDay: "2026-12-31" },
    ]);
    expect(read?.dispatchWaits).toBe(true);
  });

  it("is null for something that is not shop hours", () => {
    expect(normalizeShopHours(null)).toBeNull();
    expect(normalizeShopHours("closed")).toBeNull();
  });

  it("reads the staff list, leaving out rows without hours", () => {
    const rows = normalizeShopHoursList({
      shops: [
        { supplierId: "user_a", shopName: "Shop A", hours: DEV_HOURS },
        { supplierId: "user_b", shopName: "  ", hours: DEV_HOURS },
        { supplierId: "user_c", shopName: "Shop C" },
      ],
    });
    expect(rows.map((row) => [row.supplierId, row.shopName])).toEqual([
      ["user_a", "Shop A"],
      ["user_b", "Unnamed shop"],
    ]);
    expect(normalizeShopHoursList(null)).toEqual([]);
  });
});

describe("the Manila clock", () => {
  it("reads today and now at UTC+08:00, whatever the browser's zone", () => {
    expect(manilaClock(new Date("2026-10-15T16:37:30Z"))).toEqual({
      dayKey: "2026-10-16",
      weekday: 5,
      minute: 37.5,
    });
  });

  it("says times the way a shop does", () => {
    expect([0, 480, 720, 1080, 1439].map(timeLabel)).toEqual([
      "12:00 AM",
      "8:00 AM",
      "12:00 PM",
      "6:00 PM",
      "11:59 PM",
    ]);
  });
});

describe("weekly hours", () => {
  it("starts from the open days at their shared hours", () => {
    expect(weekDraftOf(MON_SAT)).toEqual({
      draft: { days: [1, 2, 3, 4, 5, 6], opensMinute: 480, closesMinute: 1080 },
      uneven: false,
    });
  });

  it("reads an older uneven base week as the usual hours plus a day with its own", () => {
    const week = [...MON_SAT.slice(0, 5), { weekday: 6, opensMinute: 480, closesMinute: 720 }];
    expect(weekDraftOf(week)).toEqual({
      draft: {
        days: [1, 2, 3, 4, 5, 6],
        opensMinute: 480,
        closesMinute: 1080,
        own: { 6: { opensMinute: 480, closesMinute: 720 } },
      },
      uneven: false,
    });
    // Saving moves Saturday into an override, so it still counts as a change.
    expect(weekDraftChanged({ week, overrides: [] }, weekDraftOf(week).draft)).toBe(true);
    expect(overridesFromDraft(weekDraftOf(week).draft)).toEqual([
      { weekday: 6, opensMinute: 480, closesMinute: 720 },
    ]);
    expect(weekLabel(week)).toBe("Mon–Fri, 8:00 AM to 6:00 PM; Sat, 8:00 AM to 12:00 PM");
  });

  it("sends one window per open day", () => {
    const draft = { days: [5, 1, 3], opensMinute: 540, closesMinute: 1020 };
    expect(weekFromDraft(draft)).toEqual([
      { weekday: 1, opensMinute: 540, closesMinute: 1020 },
      { weekday: 3, opensMinute: 540, closesMinute: 1020 },
      { weekday: 5, opensMinute: 540, closesMinute: 1020 },
    ]);
    expect(weekDraftChanged({ week: MON_SAT }, draft)).toBe(true);
    expect(weekDraftChanged({ week: MON_SAT }, weekDraftOf(MON_SAT).draft)).toBe(false);
    // One set of hours sends no day with its own.
    expect(overridesFromDraft(weekDraftOf(MON_SAT).draft)).toEqual([]);
  });

  it("names what is missing, and which day it is about", () => {
    expect(validateWeekDraft({ days: [], opensMinute: 480, closesMinute: 1080 })?.message).toMatch(
      /at least one day/,
    );
    expect(validateWeekDraft({ days: [1], opensMinute: 1080, closesMinute: 480 })).toEqual({
      weekday: null,
      message: "Pick a closing time later than the opening time.",
    });
    expect(validateWeekDraft({ days: [1], opensMinute: 480, closesMinute: 1080 })).toBeNull();
    expect(
      validateWeekDraft({
        days: [1, 6],
        opensMinute: 480,
        closesMinute: 1080,
        own: { 6: { opensMinute: 900, closesMinute: 420 } },
      }),
    ).toEqual({ weekday: 6, message: "Pick a Saturday closing time later than its opening time." });
  });

  it("says the open days in a shop's words", () => {
    expect(openDaysLabel([1, 2, 3, 4, 5, 6])).toBe("Mon–Sat");
    expect(openDaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("Every day");
    expect(openDaysLabel([1, 3, 5])).toBe("Mon, Wed, Fri");
    expect(openDaysLabel([0, 1, 2, 6])).toBe("Mon, Tue, Sat, Sun");
    expect(weekLabel(MON_SAT)).toBe("Mon–Sat, 8:00 AM to 6:00 PM");
    expect(weekLabel([])).toBe("No open days");
  });
});

describe("closure dates", () => {
  const christmas = { startDay: "2026-12-24", endDay: "2026-12-26" };

  it("refuses an overlap, a backwards range and more than 90 dates", () => {
    expect(validateClosure({ startDay: "2026-12-26", endDay: "2026-12-27" }, [christmas])).toMatch(
      /overlaps/,
    );
    expect(validateClosure({ startDay: "2026-12-27", endDay: "2026-12-26" }, [])).toMatch(
      /before the first/,
    );
    expect(validateClosure({ startDay: "2027-01-01", endDay: "2027-03-31" }, [christmas])).toMatch(
      /90 dates/,
    );
    expect(validateClosure({ startDay: "2027-01-01", endDay: "2027-01-01" }, [christmas])).toBeNull();
  });

  it("refuses a 101st closure", () => {
    const many = Array.from({ length: 100 }, (_, index) => {
      const day = new Date(Date.UTC(2027, 0, 1 + index * 3)).toISOString().slice(0, 10);
      return { startDay: day, endDay: day };
    });
    expect(validateClosure({ startDay: "2028-06-01", endDay: "2028-06-01" }, many)).toMatch(
      /up to 100 closures/,
    );
  });

  it("lets a closure be changed without clashing with itself", () => {
    expect(
      validateClosure({ startDay: "2026-12-23", endDay: "2026-12-26" }, [christmas], christmas),
    ).toBeNull();
  });

  it("counts distinct dates the way the API does", () => {
    expect(closedDayCount([christmas, { startDay: "2026-12-31", endDay: "2027-01-01" }])).toBe(5);
  });
});

describe("open now", () => {
  it("is open until the extension's close", () => {
    const status = shopStatus(
      hours({
        isOpenNow: true,
        todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 },
      }),
      at("2026-10-16T17:00"),
    );
    expect(status).toMatchObject({
      state: "open",
      title: "Open now",
      detail: "Until 8:00 PM today, with your extension.",
    });
  });

  it("says the same to the GRIDGO Team about the shop", () => {
    const status = shopStatus(
      hours({
        isOpenNow: true,
        todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 },
      }),
      at("2026-10-16T17:00"),
      "staff",
    );
    expect(status.detail).toBe("Until 8:00 PM today, with an extension.");
  });

  it("ignores yesterday's extension", () => {
    const status = shopStatus(
      hours({
        isOpenNow: true,
        todayExtension: { day: "2026-10-15", opensMinute: 1080, closesMinute: 1200 },
      }),
      at("2026-10-16T10:00"),
    );
    expect(status.detail).toBe("Until 6:00 PM today.");
  });

  it("says when a closed shop opens next", () => {
    expect(shopStatus(hours(), at("2026-10-16T00:40")).detail).toBe("Opens today at 8:00 AM.");
    expect(
      shopStatus(hours({ nextOpeningAt: "2026-10-17T00:00:00.000Z" }), at("2026-10-16T19:00")).detail,
    ).toBe("Opens tomorrow at 8:00 AM.");
    expect(
      shopStatus(hours({ nextOpeningAt: "2026-10-19T00:00:00.000Z" }), at("2026-10-17T19:00")).detail,
    ).toMatch(/^Opens Mon, .*19.*2026 at 8:00 AM\.$/);
  });

  it("says when today is a closure date", () => {
    const closed = hours({
      closures: [{ startDay: "2026-10-16", endDay: "2026-10-16" }],
      nextOpeningAt: "2026-10-17T00:00:00.000Z",
    });
    expect(shopStatus(closed, at("2026-10-16T10:00")).detail).toBe(
      "Today is a closure date. Opens tomorrow at 8:00 AM.",
    );
  });

  it("puts a temporary closure above everything else", () => {
    const status = shopStatus(
      hours({ temporarilyClosed: true, isOpenNow: false, nextOpeningAt: null }),
      at("2026-10-16T10:00"),
    );
    expect(status.state).toBe("temporarily_closed");
  });

  it("asks for hours when the API cannot read the saved ones", () => {
    expect(shopStatus(hours({ calendarAvailable: false }), at("2026-10-16T10:00")).state).toBe(
      "unreadable",
    );
  });

  it("lists temporarily closed shops first, then closed, then open", () => {
    const rows = [
      { supplierId: "a", shopName: "Open shop", hours: hours({ isOpenNow: true }) },
      { supplierId: "b", shopName: "Closed shop", hours: hours() },
      { supplierId: "c", shopName: "Paused shop", hours: hours({ temporarilyClosed: true }) },
    ];
    expect(sortShopRows(rows, at("2026-10-16T10:00")).map((row) => row.supplierId)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
});

describe("staying open later today", () => {
  it("offers times later than the usual close, before midnight and at least 30 minutes away", () => {
    const state = extensionState(hours(), at("2026-10-16T10:00"));
    expect(state.kind).toBe("available");
    if (state.kind !== "available") return;
    expect(state.normalClose).toBe(1080);
    expect(state.choices[0]).toBe(1110);
    expect(state.choices[state.choices.length - 1]).toBe(1439);
  });

  it("accepts exactly 30 minutes ahead, as the API does", () => {
    const state = extensionState(hours(), at("2026-10-16T19:30"));
    expect(state.kind === "available" && state.choices[0]).toBe(1200);
  });

  it("says why it cannot", () => {
    const reason = (h: ShopHours, local: string) => {
      const state = extensionState(h, at(local));
      return state.kind === "unavailable" ? state.reason : null;
    };
    expect(reason(hours({ temporarilyClosed: true }), "2026-10-16T10:00")).toMatch(
      /Reopen your shop first/,
    );
    expect(reason(hours(), "2026-10-18T10:00")).toMatch(/not one of your open days/);
    expect(
      reason(hours({ closures: [{ startDay: "2026-10-16", endDay: "2026-10-16" }] }), "2026-10-16T10:00"),
    ).toMatch(/closure dates/);
    expect(reason(hours(), "2026-10-16T23:40")).toMatch(/too late/);
  });

  it("keeps a saved extension changeable even when no new time is left", () => {
    const state = extensionState(
      hours({ todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1439 } }),
      at("2026-10-16T23:40"),
    );
    expect(state).toMatchObject({ kind: "available", choices: [] });
  });

  it("warns when the extension runs past GRIDGO's own hours", () => {
    const gridgo = [1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      opensMinute: 480,
      closesMinute: 1020,
    }));
    expect(extensionPastGridgoHours(1200, gridgo, at("2026-10-16T10:00"))).toBe(true);
    expect(extensionPastGridgoHours(1000, gridgo, at("2026-10-16T10:00"))).toBe(false);
    expect(extensionPastGridgoHours(1000, gridgo, at("2026-10-18T10:00"))).toBe(true);
    expect(extensionPastGridgoHours(1200, null, at("2026-10-16T10:00"))).toBeNull();
  });
});

describe("todayCloseMinute", () => {
  it("reads today's usual close, or the extension's when there is one", () => {
    expect(todayCloseMinute(hours({ isOpenNow: true }), at("2026-10-16T10:00"))).toBe(1080);
    expect(
      todayCloseMinute(
        hours({
          isOpenNow: true,
          todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 },
        }),
        at("2026-10-16T10:00"),
      ),
    ).toBe(1200);
  });

  it("ignores yesterday's extension and is null on a shut day", () => {
    expect(
      todayCloseMinute(
        hours({ todayExtension: { day: "2026-10-15", opensMinute: 1080, closesMinute: 1200 } }),
        at("2026-10-16T10:00"),
      ),
    ).toBe(1080);
    expect(todayCloseMinute(hours(), at("2026-10-18T10:00"))).toBeNull();
  });
});

describe("a day with different hours", () => {
  const SAT_EARLY = { weekday: 6, opensMinute: 420, closesMinute: 900 };
  const short = () => hours({ overrides: [SAT_EARLY] });

  it("reads the API's weekday overrides, only for open days", () => {
    const read = normalizeShopHours({
      ...DEV_HOURS,
      schedule: {
        ...DEV_HOURS.schedule,
        weekdayOverrides: [
          SAT_EARLY,
          { weekday: 0, opensMinute: 480, closesMinute: 600 },
          { ...SAT_EARLY, closesMinute: 1000 },
        ],
      },
    });
    expect(read?.overrides).toEqual([SAT_EARLY]);
  });

  it("switches a day on and off, and saves only a real difference", () => {
    const base = weekDraftOf(MON_SAT).draft;
    const on = withOwnHours(base, 6, { opensMinute: 420, closesMinute: 900 });
    expect(overridesFromDraft(on)).toEqual([SAT_EARLY]);
    expect(weekFromDraft(on)).toEqual(MON_SAT);
    expect(weekDraftChanged(hours(), on)).toBe(true);
    expect(weekDraftChanged(hours(), withOwnHours(base, 6, draftDayHours(base, 6)))).toBe(false);
    expect(overridesFromDraft({ ...on, days: [1, 2, 3, 4, 5] })).toEqual([]);
    expect(weekDraftChanged(short(), weekDraftOf(MON_SAT, [SAT_EARLY]).draft)).toBe(false);
  });

  it("sends the base week unchanged with Saturday as an override", () => {
    const draft = withOwnHours(weekDraftOf(MON_SAT).draft, 6, { opensMinute: 420, closesMinute: 900 });
    const { patch } = schedulePatch(
      hours(),
      { week: weekFromDraft(draft), overrides: overridesFromDraft(draft) },
      at("2026-10-16T10:00"),
    );
    expect(patch).toEqual({
      schedule: { utcOffsetMinutes: 480, week: MON_SAT, closures: [], weekdayOverrides: [SAT_EARLY] },
    });
    // Closing Saturday drops its override in the same request.
    expect(
      schedulePatch(short(), { week: MON_SAT.slice(0, 5) }, at("2026-10-16T10:00")).patch.schedule
        ?.weekdayOverrides,
    ).toEqual([]);
  });

  it("puts the API's refusal beside the one day that changed", () => {
    const base = weekDraftOf(MON_SAT).draft;
    expect(changedOwnDay(hours(), withOwnHours(base, 6, { opensMinute: 420, closesMinute: 900 }))).toBe(6);
    expect(changedOwnDay(hours(), { ...base, closesMinute: 1020 })).toBeNull();
  });

  it("counts a shorter Saturday in today's status, extension and labels", () => {
    // 17 Oct 2026 is a Saturday.
    const saturday = at("2026-10-17T10:00");
    expect(dayWindow(short(), 6)).toEqual(SAT_EARLY);
    expect(shopStatus(hours({ isOpenNow: true, overrides: [SAT_EARLY] }), saturday).detail).toBe(
      "Until 3:00 PM today.",
    );
    const state = extensionState(short(), saturday);
    expect(state.kind === "available" && state.normalClose).toBe(900);
    expect(weekLabel(effectiveWeek(short()))).toBe(
      "Mon–Fri, 8:00 AM to 6:00 PM; Sat, 7:00 AM to 3:00 PM",
    );
  });
});

describe("saving the week or the closure dates", () => {
  const extended = hours({
    todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 },
  });

  it("sends today's extension again so the API keeps it", () => {
    const { patch, dropsExtension } = schedulePatch(
      extended,
      { closures: [{ startDay: "2026-12-24", endDay: "2026-12-26" }] },
      at("2026-10-16T10:00"),
    );
    expect(dropsExtension).toBe(false);
    expect(patch).toEqual({
      schedule: {
        utcOffsetMinutes: 480,
        week: MON_SAT,
        closures: [{ startDay: "2026-12-24", endDay: "2026-12-26" }],
        weekdayOverrides: [],
      },
      extension: { closesMinute: 1200 },
    });
  });

  it("says when it cannot be kept", () => {
    const later = MON_SAT.map((row) => ({ ...row, closesMinute: 1260 }));
    expect(schedulePatch(extended, { week: later }, at("2026-10-16T10:00")).dropsExtension).toBe(true);
    // Less than 30 minutes before the extension ends.
    expect(schedulePatch(extended, {}, at("2026-10-16T19:45")).dropsExtension).toBe(true);
    // A closure today.
    expect(
      schedulePatch(
        extended,
        { closures: [{ startDay: "2026-10-16", endDay: "2026-10-16" }] },
        at("2026-10-16T10:00"),
      ).dropsExtension,
    ).toBe(true);
    expect(schedulePatch(hours(), { week: later }, at("2026-10-16T10:00")).dropsExtension).toBe(false);
  });
});
