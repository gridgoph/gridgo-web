import { describe, expect, it } from "vitest";

import {
  buildCapacitySnapshot,
  committedLoad,
  dailyCapacityChange,
  isCapacityCommitting,
  promisedNow,
  serviceLineDraft,
  serviceLinePatch,
  serviceLineProblem,
  sumDeclaredCapacity,
} from "./capacity";
import { sameDay, workingDays } from "@/lib/production-time";
import type { Order, SupplierService } from "@/lib/api/types";

function service(
  partial: Partial<SupplierService> & Pick<SupplierService, "id" | "state">,
): SupplierService {
  return {
    supplierId: "user_supplier",
    categoryCode: "large_format",
    materialCodes: [],
    finishCodes: [],
    productFamilyIds: [],
    sizeMin: null,
    sizeMax: null,
    qtyMin: null,
    qtyMax: null,
    pricingBasis: "per_sqm",
    referenceRateMinor: 0,
    turnaroundHours: 24,
    capacityDaily: null,
    capacityWeekly: null,
    zones: [],
    equipmentNotes: "",
    verifiedAt: null,
    suspendedAt: null,
    suspendReason: null,
    withdrawnAt: null,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

function job(
  partial: Partial<Order> & Pick<Order, "id" | "state" | "quantity">,
): Order {
  return {
    clientId: "c1",
    supplierId: "user_supplier",
    riderId: null,
    productId: "p1",
    title: "Job",
    size: "A4",
    material: "matte",
    deadline: null,
    address: "",
    zone: "davao_central",
    totalMinor: 1000,
    deliveryFeeMinor: 0,
    paymentMethod: null,
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "",
    updatedAt: "",
    timeline: [],
    ...partial,
  };
}

describe("isCapacityCommitting", () => {
  it("counts production pipeline, not delivery", () => {
    expect(isCapacityCommitting("production")).toBe(true);
    // A job commits the shop from the moment it is accepted and priced,
    // through payment review, not only once production starts.
    expect(isCapacityCommitting("awaiting_downpayment")).toBe(true);
    expect(isCapacityCommitting("downpayment_review")).toBe(true);
    expect(isCapacityCommitting("supplier_assigned")).toBe(false);
    expect(isCapacityCommitting("rider_assigned")).toBe(false);
    expect(isCapacityCommitting("delivered")).toBe(false);
  });
});

describe("sumDeclaredCapacity", () => {
  it("sums only live lines and leaves null when unset", () => {
    const declared = sumDeclaredCapacity([
      service({ id: "1", state: "live", capacityDaily: 20, capacityWeekly: 100 }),
      service({ id: "2", state: "live", capacityDaily: 40, capacityWeekly: null }),
      service({ id: "3", state: "draft", capacityDaily: 99, capacityWeekly: 99 }),
      service({ id: "4", state: "suspended", capacityDaily: 5, capacityWeekly: 25 }),
    ]);
    expect(declared.daily).toBe(60);
    expect(declared.weekly).toBe(100);
    expect(declared.liveLineCount).toBe(2);
    expect(declared.linesWithWeekly).toBe(1);
  });

  it("returns null daily when no live line declares it", () => {
    const declared = sumDeclaredCapacity([
      service({ id: "1", state: "live", capacityDaily: null, capacityWeekly: 50 }),
    ]);
    expect(declared.daily).toBeNull();
    expect(declared.weekly).toBe(50);
  });
});

describe("committedLoad", () => {
  it("sums quantities for committing jobs only", () => {
    const load = committedLoad([
      job({ id: "a", state: "production", quantity: 5 }),
      job({ id: "b", state: "rider_assigned", quantity: 10 }),
      job({ id: "c", state: "downpayment_review", quantity: 2 }),
    ]);
    expect(load.jobCount).toBe(2);
    expect(load.unitCount).toBe(7);
  });
});

describe("buildCapacitySnapshot", () => {
  it("computes remaining without inventing missing sides", () => {
    const snap = buildCapacitySnapshot(
      [service({ id: "1", state: "live", capacityDaily: 20, capacityWeekly: 100 })],
      [job({ id: "a", state: "production", quantity: 5 })],
    );
    expect(snap.remainingDaily).toBe(15);
    expect(snap.remainingWeekly).toBe(95);
  });

  it("leaves remaining null when declared is missing", () => {
    const snap = buildCapacitySnapshot(
      [service({ id: "1", state: "live", capacityDaily: null, capacityWeekly: null })],
      [job({ id: "a", state: "production", quantity: 5 })],
    );
    expect(snap.remainingDaily).toBeNull();
    expect(snap.remainingWeekly).toBeNull();
    expect(snap.notes.some((n) => /Daily capacity is not set/i.test(n))).toBe(
      true,
    );
  });
});

describe("editing a live line (report 39853344)", () => {
  const line = service({
    id: "svc_1",
    state: "live",
    turnaroundDays: 2,
    turnaroundMinutes: 1200,
    turnaroundHours: 20,
    productionDayMinutes: 600,
    capacityDaily: 500,
    capacityWeekly: 2500,
  });

  it("starts from the line's own time and counts", () => {
    expect(serviceLineDraft(line)).toEqual({
      capacityDaily: "500",
      capacityWeekly: "2500",
      turnaround: workingDays(2),
    });
  });

  it("reads an exact same-day time, never rounded up to a day", () => {
    expect(
      serviceLineDraft(service({ id: "svc_2", state: "live", turnaroundMinutes: 90 })).turnaround,
    ).toEqual(sameDay(90));
  });

  it("sends a changed time in its own unit's field only", () => {
    const patch = serviceLinePatch(line, { ...serviceLineDraft(line), turnaround: sameDay(90) });
    expect(patch).toEqual({ capacityDaily: 500, capacityWeekly: 2500, turnaroundMinutes: 90 });
  });

  it("leaves an unchanged time out of the save", () => {
    expect(serviceLinePatch(line, serviceLineDraft(line))).not.toHaveProperty("turnaroundDays");
  });

  it("names what stops a save", () => {
    const draft = serviceLineDraft(line);
    expect(serviceLineProblem({ ...draft, capacityWeekly: "100" })).toMatch(/Weekly capacity is lower/);
    expect(serviceLineProblem({ ...draft, capacityDaily: "lots" })).toMatch(/whole number/);
    expect(serviceLineProblem({ ...draft, turnaround: sameDay(600) }, 600)).toMatch(/working days/);
    expect(serviceLineProblem(draft)).toBeNull();
  });
});

describe("dailyCapacityChange (the A day box)", () => {
  const line = service({ id: "s1", state: "live", capacityDaily: 2000, capacityWeekly: 10000 });

  it("saves nothing when the box still holds GRIDGO's figure", () => {
    expect(dailyCapacityChange(line, "2000")).toEqual({ kind: "unchanged" });
    expect(dailyCapacityChange(line, " 2000 ")).toEqual({ kind: "unchanged" });
    expect(dailyCapacityChange(service({ id: "s2", state: "live" }), "")).toEqual({
      kind: "unchanged",
    });
  });

  it("sends only the daily figure", () => {
    expect(dailyCapacityChange(line, "1500")).toEqual({
      kind: "save",
      patch: { capacityDaily: 1500 },
    });
  });

  it("asks for a number instead of clearing the figure", () => {
    expect(dailyCapacityChange(line, "  ")).toEqual({
      kind: "problem",
      message: "Type how many you can make in a day, like 500.",
    });
  });

  it("refuses what the line's editor refuses, in the same words", () => {
    expect(dailyCapacityChange(line, "12.5")).toEqual({
      kind: "problem",
      message: "Daily capacity is a whole number of units, like 500.",
    });
    expect(dailyCapacityChange(line, "20000")).toEqual({
      kind: "problem",
      message:
        "Weekly capacity is lower than daily capacity. Raise the weekly figure or lower the daily one.",
    });
  });
});

describe("promisedNow", () => {
  it("sets the jobs in production against the daily figures added together", () => {
    const snapshot = buildCapacitySnapshot(
      [
        service({ id: "a", state: "live", capacityDaily: 60 }),
        service({ id: "b", state: "live", capacityDaily: 40 }),
      ],
      [
        job({ id: "j1", state: "production", quantity: 30 }),
        job({ id: "j2", state: "delivered", quantity: 500 }),
      ],
    );
    expect(promisedNow(snapshot)).toEqual({ units: 30, jobs: 1, daily: 100, percent: 30, over: false });
  });

  it("says more than a day, with the bar full, never past it", () => {
    const snapshot = buildCapacitySnapshot(
      [service({ id: "a", state: "live", capacityDaily: 10 })],
      [job({ id: "j1", state: "production", quantity: 25 })],
    );
    expect(promisedNow(snapshot)).toMatchObject({ percent: 100, over: true });
  });

  it("draws no bar without a daily figure", () => {
    const snapshot = buildCapacitySnapshot(
      [service({ id: "a", state: "live" })],
      [job({ id: "j1", state: "production", quantity: 5 })],
    );
    expect(promisedNow(snapshot)).toEqual({ units: 5, jobs: 1, daily: null, percent: null, over: false });
  });
});
