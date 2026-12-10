import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("React", React);

vi.mock("@/components/orders/ReceiptReferenceOcr", () => ({
  ReceiptReferenceOcr: () => null,
}));

import { PaymentSummary } from "@/components/orders/PaymentSummary";
import type { Order, OrderPayments, PaymentRecord } from "@/lib/api/types";

function record(
  partial: Partial<PaymentRecord> & Pick<PaymentRecord, "status" | "amountMinor">,
): PaymentRecord {
  return {
    method: "qr_manual",
    reference: null,
    submittedAt: null,
    confirmedAt: null,
    confirmedBy: null,
    confirmationSource: null,
    ...partial,
  };
}

function order(payments: unknown, overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_live",
    clientId: "user_client",
    supplierId: null,
    riderId: null,
    state: "needs_qa",
    productId: "prod_x",
    title: "Flyers",
    quantity: 2,
    size: "A4",
    material: "matte",
    deadline: null,
    address: "Somewhere",
    zone: null,
    totalMinor: 10000,
    deliveryFeeMinor: 1500,
    paymentMethod: null,
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    timeline: [],
    payments: payments as OrderPayments,
    ...overrides,
  };
}

describe("PaymentSummary", () => {
  it("renders live API installment keys without reading a missing status", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={order({
          initial: record({
            status: "pending_confirmation",
            amountMinor: 8000,
            submittedAt: "2026-08-31T10:00:00.000Z",
          }),
          final_online: record({
            status: "not_submitted",
            amountMinor: 2000,
          }),
        })}
      />,
    );
    expect(html).toContain("Downpayment");
    expect(html).toContain("Balance");
  });

  it("skips a pickup plan that has no second collection", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={order({
          initial: record({ status: "not_submitted", amountMinor: 10000 }),
        })}
      />,
    );
    expect(html).toContain("Downpayment");
    expect(html).not.toContain("Balance (25%)");
  });

  it("shows the lowered-price review reason and new total without a client-reported amount when null", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={order(
          {
            initial: record({
              status: "pending_confirmation",
              amountMinor: 8000,
              reference: "TEST-REF-1",
              submittedAt: "2026-12-10T08:00:00.000Z",
            }),
          },
          {
            orderType: "express",
            state: "initial_payment_review",
            downpaymentPercent: 100,
            totalMinor: 8000,
            expressOrder: {
              acceptFlow: 2,
              payment: {
                review: {
                  requestedAt: "2026-12-10T08:00:00.000Z",
                  dueAt: "2026-12-10T08:03:00.000Z",
                  reason: "lowered_price_unconfirmed",
                  expectedAmountMinor: null,
                  payableAmountMinor: 8000,
                },
              },
            },
          },
        )}
      />,
    );
    expect(html).toContain("express-payment-review-reason");
    expect(html).toContain(
      "Shop lowered the price; the client&#x27;s app did not confirm the amount. Check the transfer matches the new total.",
    );
    expect(html).toContain("New total");
    expect(html).toContain("₱80.00");
    expect(html).not.toContain("app reported");
  });

  it("shows the amount-mismatch review reason with expected total and client-reported amount", () => {
    const html = renderToStaticMarkup(
      <PaymentSummary
        order={order(
          {
            initial: record({
              status: "pending_confirmation",
              amountMinor: 8000,
              reference: "TEST-REF-2",
              submittedAt: "2026-12-10T08:00:00.000Z",
            }),
          },
          {
            orderType: "express",
            state: "initial_payment_review",
            downpaymentPercent: 100,
            totalMinor: 8000,
            expressOrder: {
              acceptFlow: 2,
              payment: {
                review: {
                  requestedAt: "2026-12-10T08:00:00.000Z",
                  dueAt: "2026-12-10T08:03:00.000Z",
                  reason: "amount_mismatch",
                  expectedAmountMinor: 10000,
                  payableAmountMinor: 8000,
                },
              },
            },
          },
        )}
      />,
    );
    expect(html).toContain("express-payment-review-reason");
    expect(html).toContain(
      "The amount the client&#x27;s app showed differs from the total. Check the transfer.",
    );
    expect(html).toContain("Expected total");
    expect(html).toContain("₱80.00");
    expect(html).toContain("Client’s app reported");
    expect(html).toContain("₱100.00");
  });

  it("shows nothing new when the review reason is absent, unknown, or already confirmed", () => {
    const noReasonHtml = renderToStaticMarkup(
      <PaymentSummary
        order={order(
          {
            initial: record({
              status: "pending_confirmation",
              amountMinor: 42000,
              reference: "TEST-REF-3",
              submittedAt: "2026-12-10T08:00:00.000Z",
            }),
          },
          {
            orderType: "express",
            state: "initial_payment_review",
            downpaymentPercent: 100,
            totalMinor: 42000,
            expressOrder: {
              acceptFlow: 2,
              payment: {
                review: {
                  requestedAt: "2026-12-10T08:00:00.000Z",
                  dueAt: "2026-12-10T08:03:00.000Z",
                },
              },
            },
          },
        )}
      />,
    );
    expect(noReasonHtml).not.toContain("express-payment-review-reason");

    const unknownReasonHtml = renderToStaticMarkup(
      <PaymentSummary
        order={order(
          {
            initial: record({
              status: "pending_confirmation",
              amountMinor: 8000,
            }),
          },
          {
            orderType: "express",
            state: "initial_payment_review",
            expressOrder: {
              payment: {
                review: {
                  reason: "unrecognized_reason",
                  payableAmountMinor: 8000,
                  expectedAmountMinor: 10000,
                },
              },
            },
          },
        )}
      />,
    );
    expect(unknownReasonHtml).not.toContain("express-payment-review-reason");

    const confirmedHtml = renderToStaticMarkup(
      <PaymentSummary
        order={order(
          {
            initial: record({
              status: "confirmed",
              amountMinor: 8000,
              confirmedAt: "2026-12-10T08:02:00.000Z",
            }),
          },
          {
            orderType: "express",
            state: "payment_authorized",
            expressOrder: {
              payment: {
                review: {
                  reason: "lowered_price_unconfirmed",
                  payableAmountMinor: 8000,
                  confirmedAt: "2026-12-10T08:02:00.000Z",
                },
              },
            },
          },
        )}
      />,
    );
    expect(confirmedHtml).not.toContain("express-payment-review-reason");
  });
});
