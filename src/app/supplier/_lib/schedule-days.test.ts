import { describe, expect, it } from "vitest";

import {
  scheduleDayEmpty,
  scheduleDayLine,
  scheduleDayTitle,
  sevenDaysFrom,
} from "./schedule-days";

const today = new Date(2026, 9, 23); // Friday 23 Oct 2026

describe("scheduleDayTitle", () => {
  it("names today and tomorrow, and any other day by weekday and date", () => {
    expect(scheduleDayTitle(new Date(2026, 9, 23), today)).toBe("Today");
    expect(scheduleDayTitle(new Date(2026, 9, 24), today)).toBe("Tomorrow");
    expect(scheduleDayTitle(new Date(2026, 9, 21), today)).toMatch(/^Wed 21$/);
    // Across a month end.
    expect(scheduleDayTitle(new Date(2026, 10, 1), new Date(2026, 9, 31))).toBe(
      "Tomorrow",
    );
  });
});

describe("scheduleDayLine", () => {
  const sunday = new Date(2026, 9, 25);
  it("says a closed day, and the jobs still due on it", () => {
    expect(scheduleDayLine(today, "closure", 0)).toBe("Closed day");
    expect(scheduleDayLine(today, "closure", 2)).toBe("Closed day, 2 jobs due");
  });
  it("names the weekday the shop does not open", () => {
    expect(scheduleDayLine(sunday, "not-working", 0)).toBe("Closed on Sundays");
    expect(scheduleDayLine(sunday, "not-working", 1)).toBe(
      "Closed on Sundays, 1 job due",
    );
  });
  it("counts the jobs due, or says the day is free", () => {
    expect(scheduleDayLine(today, "booked", 1)).toBe("1 job due");
    expect(scheduleDayLine(today, "booked", 3)).toBe("3 jobs due");
    expect(scheduleDayLine(today, "open", 0)).toBe("Free");
  });
  it("never calls a day already gone free", () => {
    expect(scheduleDayLine(today, "open", 0, true)).toBe("Nothing was due");
    expect(scheduleDayLine(today, "booked", 2, true)).toBe("2 jobs due");
    expect(scheduleDayLine(today, "closure", 0, true)).toBe("Closed day");
  });
  it("never calls a day free when the hours did not load", () => {
    expect(scheduleDayLine(today, "unknown", 0)).toBe("Hours not known");
    expect(scheduleDayLine(today, "booked-unknown", 2)).toBe("2 jobs due");
  });
});

describe("scheduleDayEmpty", () => {
  it("offers room only on an open day with nothing due", () => {
    expect(scheduleDayEmpty("open", 0)).toBe("Room for new work");
    expect(scheduleDayEmpty("booked", 2)).toBeNull();
    expect(scheduleDayEmpty("closure", 0)).toBeNull();
    expect(scheduleDayEmpty("not-working", 0)).toBeNull();
    expect(scheduleDayEmpty("unknown", 0)).toBeNull();
    expect(scheduleDayEmpty("open", 0, true)).toBeNull();
  });
});

describe("sevenDaysFrom", () => {
  it("opens the week on the chosen day and runs six more, across a month end", () => {
    const { start, end } = sevenDaysFrom(new Date(2026, 9, 28, 15, 30));
    expect(start).toEqual(new Date(2026, 9, 28));
    expect(end.getFullYear()).toBe(2026);
    expect([end.getMonth(), end.getDate(), end.getHours()]).toEqual([10, 3, 23]);
  });
});
