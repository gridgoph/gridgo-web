import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import {
  CLAIM_WAIT,
  JOB_FILTERS,
  NO_ACTION,
  filterJobs,
  jobFilterCounts,
  jobLane,
  jobMatchesFilter,
  jobNextStep,
  parseJobFilter,
  visibleJobFilters,
} from "@/lib/shop-jobs";
import { needsSupplierAction } from "@/lib/supplier-actions";
import { BOARD_FIXTURE_LANES, boardFixtures } from "@/test/board-fixtures";
import { escrowStages, released } from "@/test/payout-plans";

const NOW = new Date("2026-12-11T02:00:00.000Z");
const JOBS = boardFixtures(NOW);
const byId = (id: string) => JOBS.find((job) => job.id === id)!;

describe("the All jobs filters", () => {
  it("lists the prototype's seven chips in order", () => {
    expect(JOB_FILTERS.map((filter) => filter.label)).toEqual([
      "All",
      "Needs you",
      "Express",
      "Regular",
      "Big orders",
      "Cash on counter",
      "Done",
    ]);
  });

  it("counts every chip over the shop's whole job list", () => {
    const counts = jobFilterCounts(JOBS, NOW);
    expect(counts.all).toBe(12);
    expect(counts.express).toBe(4);
    expect(counts.regular).toBe(6);
    expect(counts.big).toBe(2);
    expect(counts.cash).toBe(2);
    expect(counts.done).toBe(BOARD_FIXTURE_LANES.done.length);
    expect(counts.needs).toBe(JOBS.filter((job) => needsSupplierAction(job, NOW)).length);
    // Each order has exactly one type.
    expect(counts.express + counts.regular + counts.big).toBe(counts.all);
  });

  it("puts every New offer under Needs you, and nothing cancelled", () => {
    const needs = filterJobs(JOBS, "needs", NOW).map((job) => job.id);
    for (const id of BOARD_FIXTURE_LANES.new) expect(needs).toContain(id);
    expect(needs).not.toContain("ord_f00d1e2a3b4c");
  });

  it("keeps Done to the Board's Done lane, Express pickups included", () => {
    expect(filterJobs(JOBS, "done", NOW).map((job) => job.id).sort()).toEqual(
      [...BOARD_FIXTURE_LANES.done].sort(),
    );
  });

  it("reads Cash on counter only from known payment facts", () => {
    const noFacts = { ...byId("ord_d2b9f6e0a347"), clientPayment: undefined } as Order;
    // Express without a snapshot or method: nothing known, so not cash.
    expect(jobMatchesFilter(noFacts, "cash", NOW)).toBe(false);
    expect(jobMatchesFilter(byId("ord_d2b9f6e0a347"), "cash", NOW)).toBe(true);
  });

  it("never calls an order Big without the API saying so", () => {
    const older = { ...byId("ord_91d0c3e7b544"), bigOrder: undefined } as Order;
    expect(jobMatchesFilter(older, "big", NOW)).toBe(false);
    expect(jobMatchesFilter(older, "regular", NOW)).toBe(true);
  });

  it("shows Big orders only when there is one, or the address asked for it", () => {
    const none = jobFilterCounts(
      JOBS.filter((job) => !job.bigOrder),
      NOW,
    );
    expect(visibleJobFilters(none, "all").map((f) => f.id)).not.toContain("big");
    expect(visibleJobFilters(none, "big").map((f) => f.id)).toContain("big");
    expect(visibleJobFilters(jobFilterCounts(JOBS, NOW), "all").map((f) => f.id)).toContain(
      "big",
    );
    // Cash on counter always shows, even at zero.
    expect(visibleJobFilters(none, "all").map((f) => f.id)).toContain("cash");
  });

  it("reads an address's filter, falling back to All", () => {
    expect(parseJobFilter("needs")).toBe("needs");
    expect(parseJobFilter("cash")).toBe("cash");
    expect(parseJobFilter("nope")).toBe("all");
    expect(parseJobFilter(null)).toBe("all");
    expect(parseJobFilter(undefined)).toBe("all");
  });
});

describe("a row's lane and next step", () => {
  it("names the Board lane, and off the Board names none", () => {
    expect(jobLane(byId("ord_e1a2b3c4d5e6"), NOW)).toMatchObject({ home: "new", name: "New" });
    expect(jobLane(byId("ord_0f7d3c9a8b26"), NOW)).toMatchObject({
      home: "checks",
      name: "GRIDGO checks",
    });
    expect(jobLane(byId("ord_f00d1e2a3b4c"), NOW)).toMatchObject({ home: "off", name: null });
    expect(jobLane(byId("ord_f00d1e2a3b4c"), NOW).rank).toBeGreaterThan(
      jobLane(byId("ord_4c1e8a6d2f95"), NOW).rank,
    );
  });

  it("says the shop's step, a blocked step's wait, or what is happening", () => {
    expect(jobNextStep(byId("ord_7c41a90b22d8"), NOW)).toBe("Accept job");
    expect(jobNextStep(byId("ord_f00d1e2a3b4c"), NOW)).toBe(NO_ACTION);
    expect(jobNextStep(byId("ord_0f7d3c9a8b26"), NOW)).toBe("GRIDGO is checking your photos");
    expect(jobNextStep(byId("ord_8e5a2c7b9d01"), NOW)).toBe("Picked up by the client");
  });

  it("names a claim hold's wait instead of a step the shop cannot take", () => {
    const held = {
      ...byId("ord_c6a4e2d0f981"),
      state: "production",
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages({ production_started: released("file_start") }),
      payoutHold: true,
    } as unknown as Order;
    expect(needsSupplierAction(held, NOW)).toBe(false);
    expect(jobNextStep(held, NOW)).toBe(CLAIM_WAIT);
    expect(jobMatchesFilter(held, "needs", NOW)).toBe(false);
  });
});
