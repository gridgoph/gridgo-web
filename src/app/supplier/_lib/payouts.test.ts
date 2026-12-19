import { describe, expect, it } from "vitest";

import {
  buildPayoutRows,
  formatMoneyOrUnavailable,
  isPayoutRelevant,
  presentSettlement,
  releaseMonths,
  changeExtraPayable,
  releaseLines,
  settlementContrast,
  shopEarnings,
  unreleasedMinor,
} from "./payouts";
import { shopProofNotStarted } from "@/lib/payout-plan";
import type { Issue, Order, OrderChangeRequest, PayoutMilestone } from "@/lib/api/types";
import { counterPickup } from "@/test/counter-pickup";
import { escrowStages, released } from "@/test/payout-plans";

/** The four milestones as the server sends them to a supplier. */
function milestones(
  overrides: Partial<Record<string, PayoutMilestone["status"]>> = {},
): PayoutMilestone[] {
  const shares: [string, number, number][] = [
    ["printing", 50, 50000],
    ["packaging_qc", 15, 15000],
    ["delivered", 25, 25000],
    ["retention", 10, 10000],
  ];
  return shares.map(([code, sharePercent, amountMinor]) => ({
    code,
    sharePercent,
    amountMinor,
    status: overrides[code] ?? "pending_pof",
    pofFileIds: [],
  }));
}

function job(
  partial: Partial<Order> & Pick<Order, "id" | "state" | "totalMinor">,
): Order {
  return {
    clientId: "c1",
    supplierId: "user_supplier",
    riderId: null,
    productId: "p1",
    title: "Job",
    quantity: 1,
    size: "A4",
    material: "matte",
    deadline: null,
    address: "",
    zone: "davao_central",
    deliveryFeeMinor: 15000,
    paymentMethod: null,
    paymentStatus: "authorized",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    timeline: [],
    ...partial,
  };
}

describe("isPayoutRelevant", () => {
  it("starts at production, because the first milestone is earned there", () => {
    expect(isPayoutRelevant("production")).toBe(true);
    expect(isPayoutRelevant("completed")).toBe(true);
    expect(isPayoutRelevant("payout_released")).toBe(true);
    expect(isPayoutRelevant("supplier_assigned")).toBe(false);
    expect(isPayoutRelevant("awaiting_downpayment")).toBe(false);
  });
});

describe("presentSettlement", () => {
  it("never uses the word escrow", () => {
    for (const state of [
      "delivered",
      "issue_window_open",
      "completed",
      "payout_released",
    ]) {
      const s = presentSettlement({ state, payoutHold: false });
      expect(s.label.toLowerCase()).not.toContain("escrow");
      expect(s.detail.toLowerCase()).not.toContain("escrow");
      expect(s.label.toLowerCase()).not.toMatch(/_/);
    }
  });

  it("flags hold above state", () => {
    const s = presentSettlement({
      state: "completed",
      payoutHold: true,
      payoutMilestones: milestones({ printing: "released" }),
    });
    expect(s.label).toMatch(/hold/i);
    expect(s.tone).toBe("warning");
  });

  it("counts milestones rather than announcing a single payout", () => {
    const part = presentSettlement({
      state: "issue_window_open",
      payoutHold: false,
      payoutMilestones: milestones({
        printing: "released",
        packaging_qc: "released",
      }),
    });
    expect(part.label).toBe("2 of 4 milestones paid");

    const all = presentSettlement({
      state: "payout_released",
      payoutHold: false,
      payoutMilestones: milestones({
        printing: "released",
        packaging_qc: "released",
        delivered: "released",
        retention: "released",
      }),
    });
    expect(all.label).toBe("Paid in full");
    expect(all.tone).toBe("success");
  });
});

describe("buildPayoutRows", () => {
  it("splits milestone money into released and still owed", () => {
    const rows = buildPayoutRows([
      job({
        id: "1",
        state: "completed",
        totalMinor: 112500,
        supplierPriceMinor: 100000,
        payoutMilestones: milestones({
          printing: "released",
          packaging_qc: "released",
        }),
      }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].earnsMinor).toBe(100000);
    expect(rows[0].releasedMinor).toBe(65000);
    expect(rows[0].outstandingMinor).toBe(35000);
  });

  it("says unavailable rather than under-reporting a withheld amount", () => {
    const withheld = milestones();
    delete withheld[0].amountMinor;
    const rows = buildPayoutRows([
      job({ id: "1", state: "production", totalMinor: 1000, payoutMilestones: withheld }),
    ]);
    expect(rows[0].outstandingMinor).toBeNull();
  });

  it("includes hold jobs and surfaces issue description as hold reason", () => {
    const issues: Issue[] = [
      {
        id: "iss_1",
        orderId: "ord_1",
        clientId: "c1",
        description: "colours washed out on edges",
        kind: "material_quality",
        status: "open",
        consequence: "payout_hold",
        claimId: "clm_1",
        createdAt: "",
        updatedAt: "",
        resolvedAt: null,
        resolvedBy: null,
        resolution: null,
      },
    ];
    const rows = buildPayoutRows(
      [
        job({
          id: "ord_1",
          state: "issue_window_open",
          totalMinor: 45000,
          payoutHold: true,
        }),
      ],
      issues,
    );
    expect(rows[0].holdReason).toContain("colours washed out");
  });

  it("excludes jobs that have not reached production and carry no hold", () => {
    const rows = buildPayoutRows([
      job({ id: "1", state: "awaiting_downpayment", totalMinor: 1000 }),
    ]);
    expect(rows).toHaveLength(0);
  });
});

describe("formatMoneyOrUnavailable", () => {
  it("labels null as unavailable", () => {
    expect(formatMoneyOrUnavailable(null, (n) => `₱${n}`)).toBe("Unavailable");
    expect(formatMoneyOrUnavailable(100, (n) => `₱${n}`)).toBe("₱100");
  });
});

describe("presentSettlement on an escrow-plan order", () => {
  it("names the order's own first share and never the legacy words", () => {
    const start = presentSettlement({
      state: "production",
      payoutHold: false,
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages(),
    });
    expect(start.detail).toBe(
      "Upload your start-of-production photo, and Operations can release the first 40%.",
    );

    const window = presentSettlement({
      state: "issue_window_open",
      payoutHold: false,
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages(),
    });
    expect(window.detail).toBe(
      "Delivered. The last 25% is released by Operations once the client's complaint window closes with nothing raised.",
    );

    const all = presentSettlement({
      state: "payout_released",
      payoutHold: false,
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages({
        production_started: released("a"),
        delivered: released("b"),
        issue_window: released(),
      }),
    });
    expect(all.label).toBe("Paid in full");
    expect(all.detail).toBe("Every milestone has been released to you.");

    for (const s of [start, window, all]) {
      expect(s.detail).not.toMatch(/four|10% retention|first 50%|escrow/i);
    }
  });

  it("counts three parts, not four", () => {
    const part = presentSettlement({
      state: "issue_window_open",
      payoutHold: false,
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages({ production_started: released("a") }),
    });
    expect(part.label).toBe("1 of 3 milestones paid");
  });

  it("keeps the legacy copy on a four-stage order", () => {
    expect(
      presentSettlement({
        state: "production",
        payoutHold: false,
        payoutMilestones: milestones(),
      }).detail,
    ).toBe(
      "Upload a Proof of Fulfilment for printing, and Operations can release the first 50%.",
    );
  });
});

describe("shop earnings ledger", () => {
  it("keeps a replaced share out of what is owed, and counts the settlement once", () => {
    const order = job({
      id: "s1",
      state: "cancelled",
      totalMinor: 100000,
      supplierSubtotalMinor: 100000,
      payoutHold: false,
      payoutMilestones: [
        {
          code: "printing",
          sharePercent: 50,
          amountMinor: 50000,
          status: "superseded",
          pofFileIds: [],
        },
        {
          code: "delivered",
          sharePercent: 25,
          amountMinor: 20000,
          status: "released",
          pofFileIds: [],
          releasedAt: "2026-08-31T15:00:00.000Z",
        },
      ],
      supplierSettlement: { totalSupplierEarningsMinor: 50000 },
      supplierSettlementPayouts: [
        {
          id: "pay_1",
          settlementId: "set_1",
          orderId: "s1",
          supplierId: "user_supplier",
          amountMinor: 30000,
          status: "pending",
          reference: null,
          receiptFileId: null,
          releasedAt: null,
          releasedBy: null,
          createdAt: "2026-09-01T00:00:00.000Z",
          code: "refund_settlement",
          label: "Agreed refund settlement payout",
          releaseRequires: "operations",
        },
      ],
    });
    const split = shopEarnings(order);
    expect(split.supersededMinor).toBe(50000);
    expect(split.totalMinor).toBe(50000);
    expect(split.releasedMinor).toBe(20000);
    expect(unreleasedMinor(split)).toBe(30000);
    expect(split.awaitingReleaseMinor).toBe(30000);
    const contrast = settlementContrast(order, split);
    expect(contrast.replaced).toBe(true);
    expect(contrast.agreedMinor).toBe(50000);
    expect(contrast.originalMinor).toBe(100000);
    expect(contrast.agreedMinor).not.toBe(
      contrast.originalMinor! + split.supersededMinor,
    );
  });

  it("does not invent a settlement from net deductions or missing milestone amounts", () => {
    for (const payoutMilestones of [
      [],
      [
        {
          code: "printing",
          sharePercent: 50,
          amountMinor: 9500,
          productionDeductionMinor: 500,
          status: "released" as const,
          pofFileIds: [],
        },
      ],
    ]) {
      const order = job({
        id: "ordinary",
        state: "production",
        totalMinor: 10000,
        supplierSubtotalMinor: 10000,
        supplierSettlement: { totalSupplierEarningsMinor: 9500 },
        payoutMilestones,
      });
      expect(settlementContrast(order, shopEarnings(order)).replaced).toBe(false);
    }
  });

  it("uses the API's net earnings without presenting the gross price as what is earned", () => {
    const order = job({
      id: "net",
      state: "production",
      totalMinor: 11000,
      supplierPriceMinor: 10000,
      supplierEarningsMinor: 9500,
    });
    expect(buildPayoutRows([order])[0].earnsMinor).toBe(9500);
  });

  it("keeps an unreached legacy packaging stage out of evidence owed now", () => {
    const order = job({
      id: "legacy",
      state: "production",
      totalMinor: 100000,
      payoutPlanVersion: 1,
      payoutMilestones: milestones(),
    });
    expect(shopProofNotStarted(order, order.payoutMilestones![1]!)).toBe(true);
    expect(
      shopProofNotStarted(order, { ...order.payoutMilestones![1]!, status: "pending" }),
    ).toBe(true);
    expect(shopEarnings(order).needsProofMinor).toBe(50000);
    expect(shopEarnings(order).laterMinor).toBe(50000);
  });

  it("uses the plain-language stage name on an older released transfer", () => {
    const order = job({
      id: "legacy-release",
      state: "completed",
      totalMinor: 100000,
      payoutMilestones: milestones({ packaging_qc: "released" }).map((m) => ({
        ...m,
        releasedAt: "2026-09-01T00:00:00Z",
      })),
    });
    expect(releaseLines([order])[0].label).toBe("Packaging");
  });

  it.each([1, 2])("counts applied change extras once on payout plan %i", (version) => {
    const change = (
      status: "pending" | "released" | "superseded",
      amountMinor: number,
    ): OrderChangeRequest => ({
      id: "change_" + status,
      lineItemId: null,
      status: "applied",
      version: 4,
      reason: "Agreed finish",
      proposedSpec: "Stapled",
      createdAt: "2026-09-01T00:00:00Z",
      extraPrincipalMinor: amountMinor,
      payout: { status, amountMinor },
    });
    const order = job({
      id: "extra",
      state: "production",
      totalMinor: 100000,
      payoutPlanVersion: version,
      payoutMilestones: version === 1 ? milestones() : escrowStages(),
      changeRequests: [change("pending", 2000), change("superseded", 900)],
    });
    expect(shopEarnings(order).totalMinor).toBe(102000);
    const noExtras = { ...order, changeRequests: [] };
    expect(shopEarnings(order).laterMinor - shopEarnings(noExtras).laterMinor).toBe(2000);
    expect(shopEarnings({ ...order, payoutHold: true }).heldMinor).toBe(102000);
    expect(shopEarnings({ ...order, refundHold: true }).pausedMinor).toBe(102000);
    const completed = { ...order, state: "completed" };
    expect(
      shopEarnings(completed).awaitingReleaseMinor -
        shopEarnings({ ...completed, changeRequests: [] }).awaitingReleaseMinor,
    ).toBe(2000);
    const paid = {
      ...completed,
      payoutMilestones: order.payoutMilestones!.map((m) => ({
        ...m,
        status: "released" as const,
        releasedAt: "2026-09-01T00:00:00Z",
        reference: "COMBINED",
        receiptFileId: "receipt",
      })),
      changeRequests: [change("released", 2000), change("superseded", 900)],
    };
    expect(shopEarnings(paid).releasedMinor).toBe(102000);
    const lines = releaseLines([paid]);
    expect(lines.reduce((total, line) => total + line.amountMinor, 0)).toBe(102000);
    const final = lines.find((line) =>
      line.key.endsWith(version === 1 ? "retention" : "issue_window"),
    )!;
    expect(final.amountMinor).toBe((version === 1 ? 10000 : 25000) + 2000);
    expect(final.label).toMatch(/including changes/);
    expect(final.receiptFileId).toBe("receipt");
    expect(releaseMonths(lines)[0].totalMinor).toBe(102000);
  });

  describe("a change extra on an order paid from handover", () => {
    const extra = (
      status: "pending" | "released",
      more: Partial<NonNullable<OrderChangeRequest["payout"]>> = {},
    ): OrderChangeRequest => ({
      id: "change_1",
      lineItemId: null,
      status: "applied",
      version: 2,
      reason: "Lamination added",
      proposedSpec: "Laminated",
      createdAt: "2026-12-10T01:00:00Z",
      appliedAt: "2026-12-10T02:00:00Z",
      extraPrincipalMinor: 2000,
      payout: { status, amountMinor: 2000, ...more },
    });
    /** Cash on delivery: the rider paid the shop its base, GRIDGO owes only the extra. */
    const cashDelivery = (state: string, changeRequests: OrderChangeRequest[]) =>
      job({
        id: "cod",
        state,
        totalMinor: 52000,
        payoutPlanVersion: 3,
        cash: { method: "cash", version: 1, status: "collected" },
        payoutMilestones: [
          {
            code: "cash_shop",
            sharePercent: 100,
            amountMinor: 50000,
            status: "pending_pof",
            pofFileIds: [],
          },
        ],
        changeRequests,
      });

    it.each(["delivered", "issue_window_open", "completed"])(
      "is awaiting release on a cash delivery once the client has the job (%s)",
      (state) => {
        const split = shopEarnings(cashDelivery(state, [extra("pending")]));
        const without = shopEarnings(cashDelivery(state, []));
        expect(split.awaitingReleaseMinor - without.awaitingReleaseMinor).toBe(2000);
        expect(split.laterMinor).toBe(without.laterMinor);
      },
    );

    it("is still later on a cash delivery before the handover", () => {
      for (const state of ["production", "out_for_delivery"]) {
        const split = shopEarnings(cashDelivery(state, [extra("pending")]));
        const without = shopEarnings(cashDelivery(state, []));
        expect(split.awaitingReleaseMinor).toBe(without.awaitingReleaseMinor);
        expect(split.laterMinor - without.laterMinor).toBe(2000);
      }
    });

    it("is awaiting release on an Express counter pickup the client has collected", () => {
      const collected = counterPickup({ changeRequests: [extra("pending")] });
      expect(collected.state).toBe("issue_window_open");
      expect(
        shopEarnings(collected).awaitingReleaseMinor -
          shopEarnings({ ...collected, changeRequests: [] }).awaitingReleaseMinor,
      ).toBe(2000);
      const waiting = { ...collected, state: "awaiting_collection" };
      expect(
        shopEarnings(waiting).laterMinor -
          shopEarnings({ ...waiting, changeRequests: [] }).laterMinor,
      ).toBe(2000);
      // Paid in cash at the counter: the base is the shop's already, the extra is not.
      const cash = { ...collected, paymentMethod: "counter_cash" };
      expect(changeExtraPayable(cash)).toBe(true);
      expect(shopEarnings(cash).awaitingReleaseMinor).toBe(2000);
      expect(shopEarnings(cash).totalMinor).toBe(2000);
    });

    it("keeps a regular order's extra waiting for its closed complaint window", () => {
      for (const version of [1, 2]) {
        const order = job({
          id: "regular",
          state: "issue_window_open",
          totalMinor: 100000,
          payoutPlanVersion: version,
          payoutMilestones: version === 1 ? milestones() : escrowStages(),
          changeRequests: [extra("pending")],
        });
        expect(changeExtraPayable(order)).toBe(false);
        expect(changeExtraPayable({ ...order, state: "completed" })).toBe(true);
      }
    });

    it("lists a paid extra in the release history though no base stage is ever released", () => {
      const paid = cashDelivery("completed", [
        extra("released", {
          createdAt: "2026-12-12T03:00:00Z",
          reference: "GC-778",
          receiptFileId: "file_receipt",
        }),
      ]);
      const lines = releaseLines([paid]);
      expect(lines).toEqual([
        {
          key: "cod-change-change_1",
          orderId: "cod",
          title: "Job",
          label: "Paid change extra",
          amountMinor: 2000,
          releasedAt: "2026-12-12T03:00:00Z",
          reference: "GC-778",
          receiptFileId: "file_receipt",
        },
      ]);
      expect(releaseMonths(lines)).toEqual([
        expect.objectContaining({ key: "2026-12", totalMinor: 2000, releaseCount: 1 }),
      ]);
      // An older server sends no payout date: the change's own applied time stands in.
      expect(
        releaseLines([cashDelivery("completed", [extra("released")])])[0].releasedAt,
      ).toBe("2026-12-10T02:00:00Z");
      // An extra not paid yet is not history.
      expect(releaseLines([cashDelivery("completed", [extra("pending")])])).toEqual([]);
    });

    it("never lists the extra twice when it went out with the final stage", () => {
      const order = job({
        id: "escrow",
        state: "completed",
        totalMinor: 100000,
        payoutPlanVersion: 2,
        payoutMilestones: escrowStages().map((m) => ({
          ...m,
          status: "released" as const,
          releasedAt: "2026-12-11T00:00:00Z",
        })),
        changeRequests: [extra("released", { createdAt: "2026-12-11T00:00:00Z" })],
      });
      const lines = releaseLines([order]);
      expect(lines.some((line) => line.label === "Paid change extra")).toBe(false);
      expect(lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(
        shopEarnings(order).releasedMinor,
      );
    });
  });

  it("retains a cancelled refund job whose agreed amount was already released", () => {
    const order = job({
      id: "settled-paid",
      state: "cancelled",
      totalMinor: 100000,
      payoutMilestones: milestones({
        printing: "released",
        packaging_qc: "superseded",
        delivered: "superseded",
        retention: "superseded",
      }),
      supplierSettlementPayouts: [],
    });
    expect(buildPayoutRows([order])).toHaveLength(1);
    expect(shopEarnings(order).totalMinor).toBe(50000);
    expect(shopEarnings(order).releasedMinor).toBe(50000);
    expect(unreleasedMinor(shopEarnings(order))).toBe(0);
  });

  it("puts shop proof that can be filed now apart from a stage the job has not reached", () => {
    const producing = shopEarnings(
      job({
        id: "p",
        state: "production",
        totalMinor: 100000,
        payoutPlanVersion: 2,
        payoutMilestones: escrowStages(),
      }),
    );
    expect(producing.needsProofMinor).toBeGreaterThan(0);
    expect(producing.laterMinor).toBeGreaterThan(0);
    const waiting = job({
      id: "w",
      state: "accepted",
      totalMinor: 100000,
      payoutMilestones: milestones(),
    });
    expect(shopEarnings(waiting).needsProofMinor).toBe(0);
    expect(shopEarnings(waiting).laterMinor).toBe(100000);
    expect(shopProofNotStarted(waiting, waiting.payoutMilestones![0]!)).toBe(true);
  });

  it("says a late deduction beside the net amount and does not subtract it again", () => {
    const split = shopEarnings(
      job({
        id: "late",
        state: "production",
        totalMinor: 10000,
        payoutMilestones: [
          {
            code: "printing",
            sharePercent: 50,
            amountMinor: 9500,
            productionDeductionMinor: 500,
            status: "released",
            pofFileIds: [],
            releasedAt: "2026-08-31T16:30:00.000Z",
            reference: "GCASH-1",
            receiptFileId: "file_receipt",
          },
        ],
      }),
    );
    expect(split.releasedMinor).toBe(9500);
    expect(split.lateDeductionMinor).toBe(500);
    const [line] = releaseLines([
      job({
        id: "late",
        state: "production",
        totalMinor: 10000,
        title: "Banners",
        payoutMilestones: [
          {
            code: "printing",
            sharePercent: 50,
            amountMinor: 9500,
            status: "released",
            pofFileIds: [],
            releasedAt: "2026-08-31T16:30:00.000Z",
            reference: "GCASH-1",
            receiptFileId: "file_receipt",
          },
        ],
      }),
    ]);
    expect(line.reference).toBe("GCASH-1");
    expect(line.receiptFileId).toBe("file_receipt");
    expect(releaseMonths([line])[0]).toMatchObject({ key: "2026-09", totalMinor: 9500 });
  });

  it("buckets a claim hold and a refund pause, and leaves a superseded share unpaid", () => {
    const held = shopEarnings(
      job({
        id: "h",
        state: "production",
        totalMinor: 1000,
        payoutHold: true,
        payoutMilestones: milestones(),
      }),
    );
    expect(held.heldMinor).toBe(100000);
    expect(held.needsProofMinor).toBe(0);
    const paused = shopEarnings(
      job({
        id: "r",
        state: "production",
        totalMinor: 1000,
        refundHold: true,
        payoutMilestones: milestones(),
      }),
    );
    expect(paused.pausedMinor).toBe(100000);
    expect(paused.heldMinor).toBe(0);
  });
});
