import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { Order, OrderPayments, PaymentRecord, Role } from "@/lib/api/types";
import { basketPaymentUnavailable } from "@/lib/baskets";
import {
  CANCELLATION_REASON_MAX,
  UNPAID_CANCEL_STATES,
  basketUnavailableExplanation,
  canCancelUnpaidOrder,
  canDecidePaymentReceipt,
  cancelOrderRefusal,
  cancellationReasonProblem,
  cancelledReceiptPolicy,
  paymentDecisionErrorMessage,
  receiptDecisionGuidance,
  unpaidCancelCopy,
} from "@/lib/order-cancel";
import { basketOf, groupOrder } from "@/test/baskets";

const payment = (
  status: PaymentRecord["status"],
  amountMinor = 15000,
): PaymentRecord => ({
  status,
  amountMinor,
  method: "qr_manual",
  reference: status === "not_submitted" ? null : "REF-123",
  proofFileId: status === "not_submitted" ? null : "file_1",
  submittedAt: status === "not_submitted" ? null : "2026-12-06T04:10:00Z",
  confirmedAt: status === "confirmed" ? "2026-12-06T04:12:00Z" : null,
  confirmedBy: null,
  confirmationSource: null,
});

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    clientId: "client_1",
    supplierId: "shop_1",
    riderId: null,
    state: "awaiting_initial_payment",
    title: "Flyers",
    quantity: 100,
    size: "A5",
    material: "Gloss",
    deadline: null,
    address: "Davao",
    totalMinor: 15000,
    deliveryFeeMinor: 5000,
    downpaymentPercent: 100,
    paymentMethod: "qr_manual",
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-06T04:00:00Z",
    updatedAt: "2026-12-06T04:05:00Z",
    timeline: [],
    payments: {
      downpayment: payment("not_submitted", 15000),
      balance: { ...payment("not_required", 0), reference: null, proofFileId: null },
    },
    ...overrides,
  };
}

describe("canCancelUnpaidOrder", () => {
  it("allows every server-listed unpaid state when no receipt waits and nothing is collected", () => {
    for (const state of UNPAID_CANCEL_STATES) {
      const order = makeOrder({ state });
      expect(canCancelUnpaidOrder(order, { role: "ops_admin" }), state).toBe(true);
      expect(canCancelUnpaidOrder(order, { role: "super_admin" }), state).toBe(true);
    }
  });

  it("denies every state outside UNPAID_CANCEL_STATES", () => {
    const blockedStates = [
      "initial_payment_review",
      "needs_qa",
      "client_correction",
      "proof_approval",
      "approved_for_matching",
      "supplier_assigned",
      "payment_authorized",
      "production",
      "supplier_self_qc",
      "ready_for_dispatch",
      "rider_assigned",
      "picked_up",
      "out_for_delivery",
      "awaiting_collection",
      "delivered",
      "issue_window_open",
      "completed",
      "payout_released",
      "cancelled",
    ];
    for (const state of blockedStates) {
      expect(canCancelUnpaidOrder(makeOrder({ state }), { role: "ops_admin" }), state).toBe(
        false,
      );
    }
  });

  it("denies non-staff roles and restricts test operations to review-data orders", () => {
    const order = makeOrder({ state: "awaiting_initial_payment", reviewData: false });
    const testOrder = makeOrder({ state: "awaiting_initial_payment", reviewData: true });

    for (const role of ["supplier", "client", "rider"] as Role[]) {
      expect(canCancelUnpaidOrder(order, { role }), role).toBe(false);
      expect(canCancelUnpaidOrder(testOrder, { role }), role).toBe(false);
    }
    expect(canCancelUnpaidOrder(order, { role: "ops_admin", testOperations: true })).toBe(
      false,
    );
    expect(canCancelUnpaidOrder(testOrder, { role: "ops_admin", testOperations: true })).toBe(
      true,
    );
  });

  it("blocks when any receipt is pending (including legacy downpayment_review or basket payment)", () => {
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          state: "downpayment_review",
          payments: { downpayment: payment("pending_confirmation") },
        }),
      ),
    ).toBe(false);
    // Raw API key shape before normalization
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          state: "awaiting_initial_payment",
          payments: { initial: payment("pending_confirmation") } as unknown as OrderPayments,
        }),
      ),
    ).toBe(false);
    // Basket pending receipt
    const a = groupOrder({ id: "ord_a", state: "awaiting_initial_payment" });
    const b = groupOrder({ id: "ord_b", state: "awaiting_initial_payment" });
    const pendingBasket = basketOf([a, b]);
    expect(
      canCancelUnpaidOrder(
        {
          ...a,
          payments: { downpayment: payment("not_submitted") },
        },
        { basket: pendingBasket },
      ),
    ).toBe(false);
  });

  it("blocks when anything has been collected or a work hold stops the order", () => {
    // Confirmed installment (even a ₱0 voucher settlement)
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          payments: { downpayment: payment("confirmed", 0) },
        }),
      ),
    ).toBe(false);
    // Confirmed priced change / supplement payment before shop accepts
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          supplementalTotalMinor: 1000,
        }),
      ),
    ).toBe(false);
    // Applied paid change request
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          changeRequests: [
            {
              id: "chg_1",
              status: "applied",
              totalMinor: 1000,
            } as unknown as NonNullable<Order["changeRequests"]>[number],
          ],
        }),
      ),
    ).toBe(false);
    // Paid delivery pin adjustment
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          deliveryPin: {
            status: "confirmed",
            requestedAt: "2026-12-06T04:00:00Z",
            canChange: false,
            changeUsed: true,
            point: { lat: 7.06, lng: 125.6, label: "Pin" },
            change: {
              id: "pin_1",
              status: "applied",
              feeDifferenceMinor: 5000,
              distanceMeters: 2000,
              zone: "nearby",
              point: { lat: 7.07, lng: 125.61, label: "New pin" },
              payment: {
                amountMinor: 5000,
                confirmedAt: "2026-12-06T04:05:00Z",
                confirmedBy: "ops_1",
              },
            },
          } as unknown as Order["deliveryPin"],
        }),
      ),
    ).toBe(false);
    // Refund hold, reschedule hold, shop recovery, cash order
    expect(canCancelUnpaidOrder(makeOrder({ refundHold: true }))).toBe(false);
    expect(canCancelUnpaidOrder(makeOrder({ refundDisposition: "cancelled" }))).toBe(false);
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          rescheduleRequest: {
            status: "declined",
            workHeld: true,
          } as unknown as Order["rescheduleRequest"],
        }),
      ),
    ).toBe(false);
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          shopRecovery: {
            status: "ops_review",
          } as unknown as Order["shopRecovery"],
        }),
      ),
    ).toBe(false);
    expect(
      canCancelUnpaidOrder(
        makeOrder({
          cash: { status: "open" } as unknown as Order["cash"],
          paymentMethod: "cash",
        }),
      ),
    ).toBe(false);
  });
});

describe("cancellationReasonProblem", () => {
  it("rejects blank, control-only, NUL, unpaired surrogate, and over-long reasons", () => {
    expect(cancellationReasonProblem("")).toMatch(/Write why/i);
    expect(cancellationReasonProblem("   \n\t  ")).toMatch(/Write why/i);
    expect(cancellationReasonProblem("\u0007\u001f")).toMatch(/Write why/i);
    expect(cancellationReasonProblem("bad\u0000reason")).toMatch(/plain text/i);
    expect(cancellationReasonProblem("x".repeat(CANCELLATION_REASON_MAX + 1))).toMatch(
      /2,000/,
    );
    expect(cancellationReasonProblem("bad \ud800 surrogate")).toMatch(/plain text/i);
    expect(cancellationReasonProblem("a".repeat(CANCELLATION_REASON_MAX))).toBeNull();
    expect(cancellationReasonProblem("Payment never arrived.")).toBeNull();
  });
});

describe("cancelledReceiptPolicy and canDecidePaymentReceipt", () => {
  it("allows balance receipts on a cancelled order, even during an open refund hold", () => {
    const order = makeOrder({
      state: "cancelled",
      downpaymentPercent: 75,
      refundHold: true,
      payments: {
        downpayment: payment("confirmed", 11250),
        balance: payment("pending_confirmation", 3750),
      },
    });
    expect(cancelledReceiptPolicy(order, "balance")).toBe("decidable");
    expect(canDecidePaymentReceipt(order, "balance")).toBe(true);
  });

  it("blocks balance receipts on a cancelled order once a terminal refund settlement exists", () => {
    const order = makeOrder({
      state: "cancelled",
      downpaymentPercent: 75,
      refundDisposition: "cancelled",
      payments: {
        downpayment: payment("confirmed", 11250),
        balance: payment("pending_confirmation", 3750),
      },
    });
    expect(cancelledReceiptPolicy(order, "balance")).toBe("blocked_by_case");
    expect(canDecidePaymentReceipt(order, "balance")).toBe(false);
  });

  it("allows Express instant receipts (non-null expressOrder.payment.release) on a cancelled order", () => {
    const order = makeOrder({
      state: "cancelled",
      orderType: "express",
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payment: { release: { method: "qr_ph", at: "2026-12-06T04:10:00Z" } },
      },
      payments: { downpayment: payment("pending_confirmation", 14900) },
    });
    expect(cancelledReceiptPolicy(order, "downpayment")).toBe("decidable");
    expect(canDecidePaymentReceipt(order, "downpayment")).toBe(true);
  });

  it("blocks Express instant receipts on a cancelled order when an open refund hold stops mutations", () => {
    const order = makeOrder({
      state: "cancelled",
      orderType: "express",
      refundHold: true,
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payment: { release: { method: "qr_ph", at: "2026-12-06T04:10:00Z" } },
      },
      payments: { downpayment: payment("pending_confirmation", 14900) },
    });
    expect(cancelledReceiptPolicy(order, "downpayment")).toBe("blocked_by_case");
    expect(canDecidePaymentReceipt(order, "downpayment")).toBe(false);
  });

  it("keeps regular initial and checked Express receipts read-only to reconcile by hand on a cancelled order", () => {
    const regular = makeOrder({
      state: "cancelled",
      payments: { downpayment: payment("pending_confirmation", 15000) },
    });
    const checkedExpress = makeOrder({
      state: "cancelled",
      orderType: "express",
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payment: { release: null },
      },
      payments: { downpayment: payment("pending_confirmation", 14900) },
    });
    expect(cancelledReceiptPolicy(regular, "downpayment")).toBe("reconcile_by_hand");
    expect(canDecidePaymentReceipt(regular, "downpayment")).toBe(false);
    expect(cancelledReceiptPolicy(checkedExpress, "downpayment")).toBe("reconcile_by_hand");
    expect(canDecidePaymentReceipt(checkedExpress, "downpayment")).toBe(false);
  });

  it("enforces roles and test-operations review-data limits", () => {
    const instant = makeOrder({
      state: "cancelled",
      orderType: "express",
      reviewData: false,
      expressOrder: { payment: { release: { method: "qr_ph" } } },
      payments: { downpayment: payment("pending_confirmation", 14900) },
    });
    expect(canDecidePaymentReceipt(instant, "downpayment", { role: "supplier" })).toBe(false);
    expect(
      canDecidePaymentReceipt(instant, "downpayment", {
        role: "ops_admin",
        testOperations: true,
      }),
    ).toBe(false);
    expect(
      canDecidePaymentReceipt(
        { ...instant, reviewData: true },
        "downpayment",
        { role: "ops_admin", testOperations: true },
      ),
    ).toBe(true);
  });
});

describe("cancelOrderRefusal and paymentDecisionErrorMessage", () => {
  const ctx = {
    order: { id: "ord_1", basketId: null },
    basket: null,
    tree: "ops" as const,
  };

  it("maps every cancel refusal code to plain copy, resolving link, and reload flag", () => {
    const pending = cancelOrderRefusal(
      new ApiError(409, {
        error: "payment_decision_pending",
        installment: "initial",
        basketId: null,
      }),
      ctx,
    );
    expect(pending.message).toMatch(/Decide the receipt first/i);
    expect(pending.action).toEqual({
      label: "Review the waiting receipt",
      href: "/ops/orders/ord_1#payment",
      section: "payment",
    });
    expect(pending.reload).toBe(true);

    const pendingBasket = cancelOrderRefusal(
      new ApiError(409, {
        error: "payment_decision_pending",
        installment: "initial",
        basketId: "bsk_1",
      }),
      { ...ctx, order: { id: "ord_a", basketId: "bsk_1" }, tree: "admin" },
    );
    expect(pendingBasket.message).toMatch(/basket payment/i);
    expect(pendingBasket.action).toEqual({
      label: "Review basket payment",
      href: "/admin/orders/ord_a#payment",
      section: "payment",
    });
    expect(pendingBasket.reload).toBe(true);

    const confirmed = cancelOrderRefusal(
      new ApiError(409, { error: "payment_confirmed_refund_required" }),
      ctx,
    );
    expect(confirmed.message).toMatch(/refund request/i);
    expect(confirmed.action?.href).toBe("/ops/orders/ord_1#refund");
    expect(confirmed.reload).toBe(true);

    const required = cancelOrderRefusal(
      new ApiError(400, { error: "cancellation_reason_required" }),
      ctx,
    );
    expect(required.message).toMatch(/client will see/i);
    expect(required.reload).toBe(false);

    const invalid = cancelOrderRefusal(
      new ApiError(400, { error: "cancellation_reason_invalid" }),
      ctx,
    );
    expect(invalid.message).toMatch(/2,000/);
    expect(invalid.reload).toBe(false);

    const alreadyCancelled = cancelOrderRefusal(
      new ApiError(409, { error: "transition_not_allowed", from: "cancelled" }),
      ctx,
    );
    expect(alreadyCancelled.message).toMatch(/already cancelled/i);
    expect(alreadyCancelled.reload).toBe(true);

    const movedOn = cancelOrderRefusal(
      new ApiError(409, { error: "transition_not_allowed", from: "production" }),
      ctx,
    );
    expect(movedOn.message).toMatch(/refund or shop recovery|Client refund/i);
    expect(movedOn.reload).toBe(true);

    const unexpected = cancelOrderRefusal(
      new ApiError(409, {
        error: "some_new_gate",
        message: "Server custom refusal.",
      }),
      ctx,
    );
    expect(unexpected.message).toBe("Server custom refusal.");
    expect(unexpected.reload).toBe(true);
  });

  it("omits shop and deadline links when those rows are not rendered, and keeps them when present", () => {
    const recoveryNoRow = cancelOrderRefusal(
      new ApiError(409, { error: "shop_recovery_pending" }),
      ctx,
    );
    expect(recoveryNoRow.message).toMatch(/shop recovery/i);
    expect(recoveryNoRow.action).toBeUndefined();

    const recoveryWithRow = cancelOrderRefusal(
      new ApiError(409, { error: "shop_recovery_pending" }),
      {
        ...ctx,
        order: {
          ...ctx.order,
          shopRecovery: { status: "ops_review" } as unknown as Order["shopRecovery"],
        },
      },
    );
    expect(recoveryWithRow.action).toEqual({
      label: "Open Shop acceptance",
      href: "/ops/orders/ord_1#shop",
      section: "shop",
    });

    const deadlineNoRow = cancelOrderRefusal(
      new ApiError(409, { error: "reschedule_fulfillment_stopped" }),
      ctx,
    );
    expect(deadlineNoRow.message).toMatch(/deadline request/i);
    expect(deadlineNoRow.action).toBeUndefined();

    const deadlineWithRow = cancelOrderRefusal(
      new ApiError(409, { error: "reschedule_fulfillment_stopped" }),
      {
        ...ctx,
        order: {
          ...ctx.order,
          rescheduleRequest: {
            status: "declined",
            workHeld: true,
          } as unknown as Order["rescheduleRequest"],
        },
      },
    );
    expect(deadlineWithRow.action).toEqual({
      label: "Open Deadline request",
      href: "/ops/orders/ord_1#deadline",
      section: "deadline",
    });
  });

  it("states only that no payment has been confirmed on unpaid cancel notes while keeping No money moves", () => {
    const regular = unpaidCancelCopy(makeOrder());
    const express = unpaidCancelCopy(makeOrder({ orderType: "express" }));
    const grouped = unpaidCancelCopy(makeOrder({ basketId: "bsk_1" }));
    for (const copy of [regular, express, grouped]) {
      expect(copy.panelNote).toMatch(
        /^No payment has been confirmed on this order and no receipt is waiting\./,
      );
      expect(copy.panelNote).not.toMatch(/Nothing has been paid/i);
      expect(copy.dialogDescription).toContain("No money moves");
    }
  });

  it("maps payment_order_cancelled and surfaces unexpected server messages", () => {
    expect(
      paymentDecisionErrorMessage(
        new ApiError(409, { error: "payment_order_cancelled" }),
        "Fallback",
      ),
    ).toMatch(/reconciled by hand/i);
    expect(
      paymentDecisionErrorMessage(
        new ApiError(409, { error: "unknown_payment_gate", message: "Custom payment block." }),
        "Fallback",
      ),
    ).toBe("Custom payment block.");
  });
});

describe("receiptDecisionGuidance and basketPaymentUnavailable", () => {
  it("omits receipt waiting guidance on a legacy downpayment_review order with no pending receipt", () => {
    const legacy = makeOrder({
      state: "downpayment_review",
      payments: { downpayment: payment("not_submitted") },
    });
    expect(receiptDecisionGuidance(legacy)).toBeNull();
  });

  it("explains why an unpaid basket with one cancelled group cannot accept payment", () => {
    const a = groupOrder({ id: "ord_a", groupLabel: "Shop A", state: "cancelled" });
    const b = groupOrder({
      id: "ord_b",
      groupLabel: "Shop B",
      state: "awaiting_initial_payment",
    });
    const basket = basketOf([a, b], {
      payment: {
        method: "qr_manual",
        amountMinor: 68800,
        status: "not_submitted",
        reference: null,
        proofFileId: null,
      },
    });
    expect(basketPaymentUnavailable(basket)).toBe(true);
    expect(basketUnavailableExplanation(basket, "ord_b")).toMatch(
      /Shop A was cancelled, so the client can no longer pay this basket/,
    );
    expect(basketUnavailableExplanation(basket, "ord_a")).toMatch(
      /this group was cancelled, so the client can no longer pay this basket/,
    );
  });
});
