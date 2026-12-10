// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmPaymentSheet } from "@/components/orders/ConfirmPaymentSheet";
import { OrderWorkspace } from "@/components/orders/OrderWorkspace";
import { setTokenProvider } from "@/lib/api/client";
import type {
  ExpressPaymentReview,
  Order,
  OrderPayments,
  PaymentRecord,
} from "@/lib/api/types";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "ord_exp_1" }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/components/orders/EvidencePreview", () => ({
  EvidencePlate: ({ fileId }: { fileId: string }) => <div>Receipt {fileId}</div>,
  EvidenceStrip: () => null,
}));
vi.mock("@/components/orders/ReceiptReferenceOcr", () => ({
  ReceiptReferenceOcr: () => null,
}));

function makeExpressReviewOrder(review: ExpressPaymentReview | null): Order {
  const initial: PaymentRecord = {
    status: "pending_confirmation",
    amountMinor: 8000,
    method: "qr_manual",
    reference: "TEST-REF-001",
    proofFileId: "file_receipt_1",
    submittedAt: "2026-12-10T08:00:00.000Z",
    confirmedAt: null,
    confirmedBy: null,
    confirmationSource: null,
  };
  return {
    id: "ord_exp_1",
    clientId: "client_1",
    supplierId: "shop_1",
    riderId: null,
    orderType: "express",
    fulfillmentMode: "pickup",
    state: "initial_payment_review",
    title: "16 pages · B&W",
    quantity: 1,
    size: "A4",
    material: "Bond 80gsm",
    deadline: null,
    address: "Pickup counter",
    totalMinor: 8000,
    deliveryFeeMinor: 0,
    downpaymentPercent: 100,
    paymentMethod: "qr_manual",
    paymentStatus: "initial_payment_pending",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-10T07:55:00.000Z",
    updatedAt: "2026-12-10T08:00:00.000Z",
    timeline: [],
    payments: {
      initial,
      final_online: {
        ...initial,
        status: "not_required",
        amountMinor: 0,
        reference: null,
        proofFileId: null,
      },
    } as unknown as OrderPayments,
    expressOrder: {
      acceptFlow: 2,
      paymentTiming: "after_acceptance",
      payBy: "2026-12-10T08:05:00.000Z",
      payment: {
        release: null,
        review,
      },
    },
  };
}

let currentOrder: Order;
let requestedPaths: string[];

beforeEach(() => {
  vi.stubGlobal("React", React);
  requestedPaths = [];
  currentOrder = makeExpressReviewOrder(null);
  setTokenProvider(() => "fixture-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname.replace(/^\/api\/gridgo/, "");
      requestedPaths.push(path);
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (path === "/orders/ord_exp_1") return json({ order: currentOrder });
      if (path === "/escalations") return json({ escalations: [] });
      if (path === "/orders/ord_exp_1/refund-requests")
        return json({ refundRequests: [] });
      if (path === "/audit") return json({ audit: [] });
      if (path === "/issues") return json({ issues: [] });
      return json({ error: "not_found" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  vi.unstubAllGlobals();
});

describe("Express initial-payment review reason on Operations surfaces", () => {
  it("shows lowered_price_unconfirmed reason and new total on OrderWorkspace without extra requests", async () => {
    currentOrder = makeExpressReviewOrder({
      requestedAt: "2026-12-10T08:00:00.000Z",
      dueAt: "2026-12-10T08:03:00.000Z",
      reason: "lowered_price_unconfirmed",
      expectedAmountMinor: null,
      payableAmountMinor: 8000,
    });

    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByRole("button", { name: "Confirm this payment" }),
    ).toBeEnabled();
    const note = screen.getByTestId("express-payment-review-reason");
    expect(note).toHaveTextContent(
      "Shop lowered the price; the client's app did not confirm the amount. Check the transfer matches the new total.",
    );
    const totalTerm = within(note).getByText("New total", { selector: "dt" });
    expect(totalTerm.nextElementSibling).toHaveTextContent("₱80.00");
    expect(within(note).queryByText(/app reported/i)).not.toBeInTheDocument();
    expect(requestedPaths.filter((p) => p.includes("express"))).toEqual([]);
  });

  it("shows amount_mismatch reason, expected total, and client-reported amount on OrderWorkspace", async () => {
    currentOrder = makeExpressReviewOrder({
      requestedAt: "2026-12-10T08:00:00.000Z",
      dueAt: "2026-12-10T08:03:00.000Z",
      reason: "amount_mismatch",
      expectedAmountMinor: 10000,
      payableAmountMinor: 8000,
    });

    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByRole("button", { name: "Confirm this payment" }),
    ).toBeEnabled();
    const note = screen.getByTestId("express-payment-review-reason");
    expect(note).toHaveTextContent(
      "The amount the client's app showed differs from the total. Check the transfer.",
    );
    expect(
      within(note).getByText("Expected total", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent("₱80.00");
    expect(
      within(note).getByText("Client’s app reported", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent("₱100.00");
  });

  it("shows nothing new on OrderWorkspace when review has no reason or an unknown reason", async () => {
    currentOrder = makeExpressReviewOrder({
      requestedAt: "2026-12-10T08:00:00.000Z",
      dueAt: "2026-12-10T08:03:00.000Z",
    });

    const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);
    expect(
      await screen.findByRole("button", { name: "Confirm this payment" }),
    ).toBeEnabled();
    expect(screen.queryByTestId("express-payment-review-reason")).not.toBeInTheDocument();
    unmount();

    currentOrder = makeExpressReviewOrder({
      requestedAt: "2026-12-10T08:00:00.000Z",
      dueAt: "2026-12-10T08:03:00.000Z",
      reason: "future_unknown_reason",
      expectedAmountMinor: 10000,
      payableAmountMinor: 8000,
    });

    render(<OrderWorkspace queueHref="/ops/orders" />);
    expect(
      await screen.findByRole("button", { name: "Confirm this payment" }),
    ).toBeEnabled();
    expect(screen.queryByTestId("express-payment-review-reason")).not.toBeInTheDocument();
  });

  it("shows the review reason inside ConfirmPaymentSheet from the queue", async () => {
    currentOrder = makeExpressReviewOrder({
      requestedAt: "2026-12-10T08:00:00.000Z",
      dueAt: "2026-12-10T08:03:00.000Z",
      reason: "amount_mismatch",
      expectedAmountMinor: 10000,
      payableAmountMinor: 8000,
    });

    render(
      <ConfirmPaymentSheet
        order={currentOrder}
        onClose={() => {}}
        onDecided={() => {}}
        tree="ops"
      />,
    );

    expect(
      await screen.findByRole("button", { name: "Confirm this payment" }),
    ).toBeEnabled();
    const note = screen.getByTestId("express-payment-review-reason");
    expect(note).toHaveTextContent(
      "The amount the client's app showed differs from the total. Check the transfer.",
    );
    expect(
      within(note).getByText("Expected total", { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent("₱80.00");
    expect(
      within(note).getByText("Client’s app reported", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent("₱100.00");
    expect(requestedPaths).toEqual(["/orders/ord_exp_1"]);
  });
});
