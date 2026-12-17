import { describe, expect, it } from "vitest";

import { milestoneReleaseBlocker } from "@/lib/api/constraints";
import type { Claim } from "@/lib/api/types";
import { stageCells } from "@/lib/money-page";
import { changeExtrasOnStage } from "@/lib/order-changes";
import { isWindowStage, stageNeedsProof } from "@/lib/payout-plan";
import { milestoneReadiness, payoutQueueGroup, payoutSummary } from "@/lib/payouts";
import { counterPickup, counterShare } from "@/test/counter-pickup";

/*
 Each expectation is what gridgo-api's `releaseMilestone` answers for the same
 order. Plan 4 has `requiresProof: false`, the states below, and the hold and
 collected-money checks every plan shares.
*/
const readiness = (overrides: Record<string, unknown> = {}, holds: Claim[] = []) => {
  const order = counterPickup(overrides);
  return milestoneReadiness(order, counterShare(order), holds);
};
const blocker = (overrides: Record<string, unknown> = {}) => {
  const order = counterPickup(overrides);
  return milestoneReleaseBlocker(order, counterShare(order));
};

describe("releasing a counter pickup's payout", () => {
  it.each(["delivered", "issue_window_open", "completed"])(
    "is ready in %s with no proof file and no delivery evidence",
    (state) => {
      const order = counterPickup({ state });
      expect(stageNeedsProof(order, counterShare(order))).toBe(false);
      expect(isWindowStage(order, counterShare(order))).toBe(false);
      expect(readiness({ state })).toBe("ready");
      expect(blocker({ state })).toBeNull();
      expect(payoutQueueGroup(order)).toBe("ready");
      expect(payoutSummary(order)).toBe(
        "Client collected at the shop counter. ₱36.00 is ready to release.",
      );
    },
  );

  it.each([
    "supplier_assigned",
    "payment_authorized",
    "production",
    "supplier_self_qc",
    "ready_for_dispatch",
  ])("waits for the client's pickup code in %s", (state) => {
    expect(readiness({ state })).toBe("not_reached");
    expect(blocker({ state })).toMatch(/pickup code is verified/);
    expect(payoutQueueGroup(counterPickup({ state }))).toBe("waiting");
  });

  it("stays blocked when cancelled", () => {
    expect(readiness({ state: "cancelled" })).toBe("not_reached");
    expect(blocker({ state: "cancelled" })).toBe("Order cancelled before collection.");
  });

  it.each(["pending_confirmation", "rejected", "not_submitted"])(
    "stays blocked when collected with a %s payment",
    (status) => {
      const payments = {
        initial: { status, amountMinor: 4_350 },
        final_online: { status: "not_required", amountMinor: 0 },
      };
      expect(readiness({ payments })).toBe("not_reached");
      expect(blocker({ payments })).toMatch(/payment is not confirmed yet/);
      expect(payoutQueueGroup(counterPickup({ payments }))).toBe("waiting");
      expect(readiness({ payments, paymentAllocations: undefined })).toBe("not_reached");
    },
  );

  it("needs confirmed money for the whole share, counting what a voucher pays", () => {
    const allocation = { component: "supplier_principal", paymentCode: "initial" };
    expect(readiness({ paymentAllocations: [{ ...allocation, amountMinor: 3_000 }] })).toBe(
      "not_reached",
    );
    expect(
      readiness({
        paymentAllocations: [{ ...allocation, amountMinor: 3_000, gridgoFundedMinor: 600 }],
      }),
    ).toBe("ready");
  });

  it("stays held by a claim, a payout hold or an open refund", () => {
    const claim = { id: "c", orderId: "ord_pickup", status: "open" } as Claim;
    expect(readiness({}, [claim])).toBe("held");
    expect(readiness({ payoutHold: true })).toBe("held");
    expect(readiness({ refundHold: true })).toBe("held");
    expect(payoutQueueGroup(counterPickup({ refundHold: true }))).toBe("held");
  });

  it.each([
    [{ reviewData: true }, /test order/],
    [{ refundDisposition: "fulfilled_with_refund" }, /refund was settled/],
    [{ rescheduleRequest: { workHeld: true } }, /deadline request/],
    [{ shopRecovery: { status: "awaiting_client" } }, /shop change/],
    [{ supplierPayoutAccount: { payoutStatus: { held: true } } }, /payouts are on hold/],
  ])("stays blocked by %o", (overrides, words) => {
    expect(readiness(overrides)).toBe("not_reached");
    expect(blocker(overrides)).toMatch(words);
  });

  it("never offers a released share again", () => {
    const share = { ...counterShare(counterPickup()), status: "released" };
    expect(readiness({ payoutMilestones: [share] })).toBe("released");
    expect(payoutQueueGroup(counterPickup({ payoutMilestones: [share] }))).toBe("settled");
  });

  it("keeps Express delivery and older plans waiting on the rider's proof", () => {
    for (const overrides of [{ fulfillmentMode: "delivery" }, { payoutPlanVersion: 2 }]) {
      const order = counterPickup(overrides);
      expect(stageNeedsProof(order, counterShare(order))).toBe(true);
      expect(readiness(overrides)).toBe("waiting_proof");
      expect(payoutQueueGroup(order)).toBe("waiting");
    }
  });

  it("adds paid change extras to the one share", () => {
    const changeRequests = [
      { id: "chg", status: "applied", payout: { status: "pending", amountMinor: 500 } },
    ];
    expect(changeExtrasOnStage(counterPickup({ changeRequests }), { code: "delivered" })).toBe(500);
    expect(
      changeExtrasOnStage(counterPickup({ changeRequests, fulfillmentMode: "delivery" }), {
        code: "delivered",
      }),
    ).toBe(0);
  });

  it("tells the shop it is with GRIDGO once collected, never that it waits on a window", () => {
    expect(stageCells(counterPickup())[0].status.label).toBe("With GRIDGO");
    expect(stageCells(counterPickup({ state: "production" }))[0].status.label).toBe(
      "Not released yet",
    );
  });
});
