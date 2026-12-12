import { describe, expect, it } from "vitest";

import type { MyReviews } from "@/lib/shop-record";
import type { BoardColumn } from "@/lib/shop-board";

import type { WeekBucket } from "./dashboard";
import {
  compactPhp,
  expressFigure,
  onTheBoardCount,
  ratingFigure,
  readExpressAcceptance,
  readyOnTimeFigure,
  weekBars,
} from "./how-figures";

function reviews(
  patch: Partial<MyReviews["summary"]> = {},
  position: number | null = 6,
): MyReviews {
  return {
    summary: {
      count: 23,
      overall: 4.84,
      quality: null,
      speed: null,
      value: null,
      onTime: null,
      reviewsUntilMatching: 0,
      ...patch,
    },
    ranking: { position, of: 41, byCategory: [] },
    reviews: [],
  };
}

describe("onTheBoardCount", () => {
  it("counts every lane but Done", () => {
    const lane = (id: string, n: number) =>
      ({ id, tickets: Array.from({ length: n }, () => ({})) }) as unknown as BoardColumn;
    expect(
      onTheBoardCount([
        lane("new", 2),
        lane("printing", 3),
        lane("checks", 1),
        lane("ready", 1),
        lane("done", 9),
      ]),
    ).toBe(7);
  });
});

describe("readExpressAcceptance", () => {
  it("reads GRIDGO's 30-day accept rate", () => {
    expect(
      readExpressAcceptance({
        performance: {
          expressAcceptance: {
            windowDays: 30,
            offered: 4,
            accepted: 3,
            declined: 1,
            timedOut: 0,
            rate: 0.75,
          },
        },
      }),
    ).toEqual({ windowDays: 30, offered: 4, accepted: 3, rate: 0.75 });
  });

  it("is not known on an older API or an odd answer", () => {
    expect(readExpressAcceptance({ performance: { onTime: {} } })).toBeNull();
    expect(readExpressAcceptance(null)).toBeNull();
    expect(
      readExpressAcceptance({ performance: { expressAcceptance: { rate: 0.5 } } }),
    ).toBeNull();
  });
});

describe("expressFigure", () => {
  it("shows the rate with what was counted", () => {
    expect(
      expressFigure({ windowDays: 30, offered: 50, accepted: 49, rate: 0.98 }),
    ).toEqual({
      value: "98%",
      label: "Express accepted in time",
      hint: "49 of 50 offers, last 30 days",
    });
  });
  it("never shows a zero for no offers or no figure", () => {
    expect(
      expressFigure({ windowDays: 30, offered: 0, accepted: 0, rate: null }).value,
    ).toBe("—");
    expect(
      expressFigure({ windowDays: 30, offered: 0, accepted: 0, rate: null }).hint,
    ).toBe("No Express offers in the last 30 days");
    expect(expressFigure(null).hint).toBe("GRIDGO has not sent this figure yet");
  });

  it("names no window GRIDGO did not send", () => {
    expect(
      expressFigure({ windowDays: null, offered: 4, accepted: 3, rate: 0.75 }).hint,
    ).toBe("3 of 4 offers");
    expect(
      expressFigure({ windowDays: null, offered: 0, accepted: 0, rate: null }).hint,
    ).toBe("No Express offers yet");
  });
});

describe("readyOnTimeFigure", () => {
  it("rounds the rate and says how many it saw", () => {
    expect(readyOnTimeFigure({ measured: 3, onTime: 2, rate: 2 / 3 })).toMatchObject({
      value: "67%",
      hint: "2 of 3 met your ready-by",
    });
    expect(readyOnTimeFigure({ measured: 0, onTime: 0, rate: null }).value).toBe("—");
  });
});

describe("ratingFigure", () => {
  it("gives the Owner the rank, and nobody else", () => {
    expect(ratingFigure(reviews(), true)).toEqual({
      value: "4.8",
      label: "Client rating",
      hint: "From 23 reviews, rank #6 of 41",
    });
    expect(ratingFigure(reviews(), false).hint).toBe("From 23 reviews");
  });
  it("leaves the rank out when GRIDGO has none, and says no reviews plainly", () => {
    expect(ratingFigure(reviews({}, null), true).hint).toBe("From 23 reviews");
    expect(ratingFigure(reviews({ count: 0, overall: null }), true)).toMatchObject({
      value: "—",
      hint: "No reviews yet",
    });
    expect(ratingFigure(null, true).hint).toBe("Reviews did not load");
  });
});

describe("weekBars", () => {
  const week = (i: number, minor: number): WeekBucket => ({
    weekStart: i,
    label: `w${i}`,
    jobs: minor ? 1 : 0,
    earningsMinor: minor,
  });

  it("scales to the best week, marks it and this week, and never draws a worked week flat", () => {
    const { bars, best } = weekBars([
      week(1, 100),
      week(2, 1_000_000),
      week(3, 0),
      week(4, 500_000),
    ]);
    expect(bars.map((bar) => Math.round(bar.height))).toEqual([4, 100, 0, 50]);
    expect(bars.map((bar) => bar.best)).toEqual([false, true, false, false]);
    expect(bars.map((bar) => bar.current)).toEqual([false, false, false, true]);
    expect(best?.weekStart).toBe(2);
  });

  it("takes the later week when two tie, and has no best with no work", () => {
    expect(weekBars([week(1, 5), week(2, 5)]).best?.weekStart).toBe(2);
    expect(weekBars([week(1, 0), week(2, 0)]).best).toBeNull();
  });
});

describe("compactPhp", () => {
  it("shortens thousands to one decimal", () => {
    expect(compactPhp(1_290_000)).toBe("₱12.9k");
    expect(compactPhp(460_000)).toBe("₱4.6k");
    expect(compactPhp(1_200_000)).toBe("₱12k");
    expect(compactPhp(45_000)).toBe("₱450");
  });
});
