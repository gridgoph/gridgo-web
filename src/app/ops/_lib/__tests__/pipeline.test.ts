import { describe, expect, it } from "vitest";

import { presentOrderState } from "@/lib/order-state";
import type { Order } from "@/lib/api/types";
import { escrowStages, legacyStages, proofOnFile } from "@/test/payout-plans";

import {
  STAGES,
  actionableCount,
  ordersInStage,
  stageCounts,
  stageNeedsOperations,
  stageOf,
  stageSummary,
  stepsFor,
  waitingOnOperationsCount,
} from "../pipeline";

function order(state: string, extra: Partial<Order> = {}): Order {
  return { id: `ord_${state}`, state, ...extra } as Order;
}

describe("the order pipeline", () => {
  it("puts every state an order can reach into exactly one stage", () => {
    const states = [
      "draft", "submitted", "awaiting_initial_payment", "initial_payment_review",
      "awaiting_downpayment", "downpayment_review", "awaiting_checkout",
      "needs_qa", "client_correction", "proof_approval",
      "approved_for_matching", "supplier_assigned", "payment_authorized",
      "production", "supplier_self_qc", "ready_for_dispatch",
      "rider_assigned", "picked_up", "out_for_delivery", "delivered", "issue_window_open",
      "completed", "payout_released", "cancelled",
    ];
    for (const state of states) {
      const stage = stageOf(order(state));
      expect(STAGES.some((entry) => entry.id === stage), `${state} -> ${stage}`).toBe(true);
    }
  });

  it("holds the order of the work: money, then artwork, then the shop", () => {
    expect(stageOf(order("initial_payment_review"))).toBe("payment");
    expect(stageOf(order("needs_qa"))).toBe("qa");
    // The shop only ever sees an order that has cleared both.
    expect(stageOf(order("supplier_assigned"))).toBe("production");
  });

  it("counts as actionable only what Operations can actually do something about", () => {
    const waiting = order("initial_payment_review", {
      payments: { downpayment: { status: "pending_confirmation" } },
    } as Partial<Order>);
    const paid = order("initial_payment_review", {
      payments: { downpayment: { status: "confirmed" } },
    } as Partial<Order>);
    expect(stageNeedsOperations(waiting)).toBe(true);
    expect(stageNeedsOperations(paid)).toBe(false);

    // A fresh check is ours; a correction is with the client.
    expect(stageNeedsOperations(order("needs_qa"))).toBe(true);
    expect(stageNeedsOperations(order("client_correction"))).toBe(false);

    // Nothing in production or delivery is waiting on Operations. A queue that
    // counts work nobody can act on teaches people to stop reading the counts.
    expect(stageNeedsOperations(order("production"))).toBe(false);
    expect(stageNeedsOperations(order("out_for_delivery"))).toBe(false);
  });

  it("splits a book of orders across the stages without losing any", () => {
    const orders = [
      order("initial_payment_review", {
        payments: { downpayment: { status: "pending_confirmation" } },
      } as Partial<Order>),
      order("needs_qa"),
      order("needs_qa"),
      order("production"),
      order("delivered"),
      order("completed"),
      order("cancelled"),
    ];
    const counts = stageCounts(orders);
    expect(counts).toEqual({ payment: 1, qa: 2, production: 1, delivery: 1, done: 2 });
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(orders.length);
    expect(ordersInStage(orders, "qa")).toHaveLength(2);
    expect(actionableCount(orders, "qa")).toBe(2);
    expect(actionableCount(orders, "done")).toBe(0);
  });

  it("lists and counts only orders with a payment to confirm under Payment", () => {
    // Seeded/legacy QA orders may still carry a pending payment field, but
    // they belong under Quality check, not Payment.
    const qaWithPending = order("needs_qa", {
      id: "ord_qa_pending",
      payments: { initial: { status: "pending_confirmation", amountMinor: 50000 } },
    } as unknown as Partial<Order>);
    const awaiting = order("awaiting_initial_payment", {
      id: "ord_awaiting",
      payments: { initial: { status: "not_submitted", amountMinor: 10000 } },
    } as unknown as Partial<Order>);
    const clientCorrectionWithPending = order("client_correction", {
      id: "ord_correction_pending",
      payments: { initial: { status: "pending_confirmation", amountMinor: 135500 } },
    } as unknown as Partial<Order>);
    const balancePending = order("out_for_delivery", {
      id: "ord_balance",
      downpaymentPercent: 75,
      payments: {
        initial: { status: "confirmed", amountMinor: 30000 },
        final_online: { status: "pending_confirmation", amountMinor: 10000 },
      },
    } as unknown as Partial<Order>);
    const pinPending = order("ready_for_dispatch", {
      id: "ord_pin",
      deliveryPin: { change: { status: "pending_confirmation" } },
    } as unknown as Partial<Order>);
    const orders = [
      qaWithPending,
      awaiting,
      clientCorrectionWithPending,
      balancePending,
      pinPending,
    ];

    expect(ordersInStage(orders, "payment").map((row) => row.id)).toEqual([
      "ord_correction_pending",
      "ord_balance",
      "ord_pin",
    ]);
    expect(stageCounts(orders).payment).toBe(3);
    expect(actionableCount(orders, "payment")).toBe(3);
    expect(ordersInStage(orders, "qa").map((row) => row.id)).toEqual([
      "ord_qa_pending",
      "ord_correction_pending",
    ]);
  });

  it("lists an Express receipt still waiting to be confirmed under Payment (gridgo-web#401)", () => {
    // Under the instant limit the shop starts printing while GRIDGO still
    // has to confirm the QR receipt: the state is past payment, the money is not.
    const express = order("payment_authorized", {
      id: "ord_express",
      orderType: "express",
      payments: { initial: { code: "initial", status: "pending_confirmation", amountMinor: 14650 } },
    } as unknown as Partial<Order>);
    const confirmed = order("payment_authorized", {
      id: "ord_express_confirmed",
      orderType: "express",
      payments: { initial: { code: "initial", status: "confirmed", amountMinor: 690 } },
    } as unknown as Partial<Order>);
    const regular = order("initial_payment_review", {
      id: "ord_regular",
      payments: { downpayment: { status: "pending_confirmation" } },
    } as Partial<Order>);
    // A closed order owes no decision, even with a receipt never confirmed.
    const finished = order("completed", {
      id: "ord_finished",
      payments: { initial: { status: "pending_confirmation" } },
    } as unknown as Partial<Order>);
    const orders = [express, confirmed, regular, finished];

    expect(ordersInStage(orders, "payment").map((row) => row.id)).toEqual([
      "ord_express",
      "ord_regular",
    ]);
    expect(stageCounts(orders).payment).toBe(2);
    expect(actionableCount(orders, "payment")).toBe(2);
    // The shop is printing it, so it stays with the shop as well.
    expect(ordersInStage(orders, "production").map((row) => row.id)).toEqual([
      "ord_express",
      "ord_express_confirmed",
    ]);
    expect(ordersInStage(orders, "done").map((row) => row.id)).toEqual(["ord_finished"]);
  });

  it("makes exactly one step current, with everything ahead of it locked", () => {
    const steps = stepsFor(order("needs_qa"));
    expect(steps.map((step) => step.id)).toEqual(["payment", "qa", "production", "delivery"]);
    expect(steps.map((step) => step.status)).toEqual(["done", "current", "locked", "locked"]);

    // A screen cannot invite anybody to approve artwork on an order whose
    // payment has not cleared.
    expect(stepsFor(order("initial_payment_review")).map((step) => step.status))
      .toEqual(["current", "locked", "locked", "locked"]);
    expect(stepsFor(order("out_for_delivery")).map((step) => step.status))
      .toEqual(["done", "done", "done", "current"]);
    expect(stepsFor(order("completed")).every((step) => step.status === "done")).toBe(true);
  });

  it("sums what is waiting on Operations across every stage for the rail pill", () => {
    const transfer = order("initial_payment_review", {
      payments: { downpayment: { status: "pending_confirmation" } },
    } as Partial<Order>);
    const paid = order("initial_payment_review", {
      payments: { downpayment: { status: "confirmed" } },
    } as Partial<Order>);
    const artwork = order("needs_qa");
    const withClient = order("client_correction");
    const withShop = order("production");

    expect(waitingOnOperationsCount([transfer, paid, artwork, withClient, withShop])).toBe(2);
    expect(waitingOnOperationsCount([])).toBe(0);
  });
});

describe("the shop's proofs on the production step", () => {
  it("counts the escrow plan's start-of-production proof", () => {
    const withProof = order("production", {
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages({ production_started: proofOnFile("file_start") }),
    });
    expect(stageSummary(withProof, "production", String, String)).toBe(
      "One proof on file from the shop.",
    );
  });

  it("does not count the rider's delivery proof as the shop's", () => {
    const delivered = order("production", {
      payoutPlanVersion: 2,
      payoutMilestones: escrowStages({ delivered: proofOnFile("file_door") }),
    });
    expect(stageSummary(delivered, "production", String, String)).toBe("Being printed now.");
  });

  it("still counts both legacy shop proofs", () => {
    const legacy = order("production", {
      payoutPlanVersion: 1,
      payoutMilestones: legacyStages({
        printing: proofOnFile("a"),
        packaging_qc: proofOnFile("b"),
      }),
    });
    expect(stageSummary(legacy, "production", String, String)).toBe(
      "2 proofs on file from the shop.",
    );
  });
});

describe("counter pickup stage wording", () => {
  const waitingPhoto = { status: "waiting_for_photo" as const, photos: [] };

  it("handles Express counter pickups before rider_packs and ignores missing progress photos", () => {
    const readyPickup = order("ready_for_dispatch", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
      productionProgress: waitingPhoto,
    });
    expect(presentOrderState(readyPickup.state, readyPickup).label).toBe(
      "Ready for counter pickup",
    );
    const readyProduction = stageSummary(readyPickup, "production", String, String);
    expect(readyProduction).toBe("Ready at the shop counter for the client's pickup code.");
    expect(readyProduction).not.toMatch(/rider|progress photo/i);

    const lockedDelivery = stageSummary(readyPickup, "delivery", String, String);
    expect(lockedDelivery).toBe("Opens once the client collects at the counter.");
    expect(lockedDelivery).not.toMatch(/rider|ready/i);

    const printingPickup = order("production", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
      productionProgress: waitingPhoto,
    });
    expect(stageSummary(printingPickup, "production", String, String)).toBe("Being printed now.");
    expect(stageSummary(printingPickup, "delivery", String, String)).toBe(
      "Opens once the client collects at the counter.",
    );

    const pendingReview = order("supplier_self_qc", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
      productionProgress: waitingPhoto,
      shopHandover: {
        finished: { at: "2026-12-16T08:10:00Z", by: "shop_1", supplierId: "shop_1", photoFileIds: ["file_1"] },
        review: null,
        attempts: [],
      },
    });
    expect(stageSummary(pendingReview, "production", String, String)).toBe(
      "Finished work is waiting for your review.",
    );

    const sentBack = order("production", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
      productionProgress: waitingPhoto,
      shopHandover: {
        finished: null,
        review: null,
        attempts: [
          {
            finished: { at: "2026-12-16T08:10:00Z", by: "shop_1", supplierId: "shop_1", photoFileIds: ["file_1"] },
            review: {
              at: "2026-12-16T08:12:00Z",
              by: "ops_1",
              decision: "rejected",
              note: "Blurry photo",
            },
          },
        ],
      },
    });
    expect(stageSummary(sentBack, "production", String, String)).toBe(
      "Sent back to the shop. Waiting for new photos.",
    );
  });

  it("says the client collected on delivery and production after counter handover with no deliveryEvidence", () => {
    for (const state of [
      "delivered",
      "issue_window_open",
      "completed",
      "payout_released",
    ] as const) {
      const collected = order(state, {
        orderType: "express",
        fulfillmentMode: "pickup",
        handoverFlow: "rider_packs",
        productionProgress: waitingPhoto,
        deliveryEvidence: null,
        issueWindowExpiresAt: state === "issue_window_open" ? "2026-12-17T08:15:00Z" : null,
      });
      const deliveryLine = stageSummary(collected, "delivery", String, String);
      expect(deliveryLine).toMatch(/collected at the shop counter/i);
      expect(deliveryLine).not.toMatch(/waiting|rider/i);

      const productionLine = stageSummary(collected, "production", String, String);
      expect(productionLine).toMatch(/collected at the shop counter/i);
      expect(productionLine).not.toMatch(/rider|progress photo/i);
    }

    const delivered = order("delivered", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
    });
    expect(presentOrderState(delivered.state, delivered).label).toBe("Collected at counter");
  });

  it("gives cancelled counter pickups neutral copy, never collected or waiting for a code", () => {
    const cancelled = order("cancelled", {
      orderType: "express",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
      productionProgress: waitingPhoto,
      deliveryEvidence: null,
    });
    const prod = stageSummary(cancelled, "production", String, String);
    const deliv = stageSummary(cancelled, "delivery", String, String);
    expect(prod).toBe("Order cancelled.");
    expect(deliv).toBe("Order cancelled before collection.");
    expect(prod).not.toMatch(/collected|pickup code|rider|progress photo/i);
    expect(deliv).not.toMatch(/collected|pickup code|rider|waiting/i);
  });

  it("keeps rider wording for Express delivery and regular hub pickup orders", () => {
    const expressDelivery = order("ready_for_dispatch", {
      orderType: "express",
      fulfillmentMode: "delivery",
      handoverFlow: "rider_packs",
    });
    const hubPickup = order("ready_for_dispatch", {
      orderType: "standard",
      fulfillmentMode: "pickup",
      handoverFlow: "rider_packs",
    });
    expect(presentOrderState(expressDelivery.state, expressDelivery).label).toBe(
      "Ready for rider pickup",
    );
    expect(presentOrderState(hubPickup.state, hubPickup).label).toBe(
      "Ready for rider pickup",
    );
    expect(stageSummary(expressDelivery, "production", String, String)).toMatch(
      /Ready for rider pickup/i,
    );
    expect(stageSummary(hubPickup, "production", String, String)).toMatch(
      /Ready for rider pickup/i,
    );
    expect(stageSummary(expressDelivery, "delivery", String, String)).toBe(
      "Opens once the shop hands the job to a rider.",
    );
    expect(stageSummary(hubPickup, "delivery", String, String)).toBe(
      "Opens once the shop hands the job to a rider.",
    );
  });
});
