// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BasketPayment } from "@/components/orders/BasketPayment";
import { OrderWorkspace } from "@/components/orders/OrderWorkspace";
import { basketOf, groupOrder } from "@/test/baskets";
import { setTokenProvider } from "@/lib/api/client";
import type { Order, OrderPayments, PaymentRecord } from "@/lib/api/types";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "ord_1" }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/components/orders/EvidencePreview", () => ({
  EvidencePlate: ({ fileId }: { fileId: string }) => <div>Receipt {fileId}</div>,
  EvidenceStrip: () => null,
}));
vi.mock("@/components/orders/ReceiptReferenceOcr", () => ({
  ReceiptReferenceOcr: () => null,
}));

const pendingRecord = (amountMinor = 14900): PaymentRecord => ({
  status: "pending_confirmation",
  amountMinor,
  method: "qr_manual",
  reference: "SAMPLE-REF-1",
  proofFileId: "file_receipt_1",
  submittedAt: "2026-12-06T04:10:00Z",
  confirmedAt: null,
  confirmedBy: null,
  confirmationSource: null,
});

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    clientId: "client_1",
    supplierId: "shop_1",
    riderId: null,
    state: "initial_payment_review",
    title: "Booklets",
    quantity: 20,
    size: "A4",
    material: "Bond 70gsm",
    deadline: null,
    address: "Davao",
    totalMinor: 16150,
    deliveryFeeMinor: 8900,
    downpaymentPercent: 100,
    paymentMethod: "qr_manual",
    paymentStatus: "initial_payment_pending",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-06T04:00:00Z",
    updatedAt: "2026-12-06T04:10:00Z",
    timeline: [],
    payments: {
      initial: pendingRecord(16150),
      final_online: { ...pendingRecord(0), status: "not_required", proofFileId: null },
    } as unknown as OrderPayments,
    ...overrides,
  };
}

let currentOrder: Order;
let mutations: { path: string; body: unknown }[];
let refuseNext: { status: number; code: string } | null;

beforeEach(() => {
  vi.stubGlobal("React", React);
  currentOrder = makeOrder();
  mutations = [];
  refuseNext = null;
  setTokenProvider(() => "fixture-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname.replace(/^\/api\/gridgo/, "");
      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        mutations.push({ path, body });
        if (refuseNext) {
          const err = refuseNext;
          refuseNext = null;
          return json({ error: err.code }, err.status);
        }
        if (path.endsWith("/reject")) {
          const payments = currentOrder.payments as unknown as Record<
            string,
            PaymentRecord
          >;
          currentOrder = {
            ...currentOrder,
            state:
              currentOrder.state === "initial_payment_review"
                ? "awaiting_initial_payment"
                : currentOrder.state,
            payments: {
              ...payments,
              initial: {
                ...payments.initial,
                status: "not_submitted",
                reference: null,
                proofFileId: null,
                rejectionReason: body.reason,
                rejectedAt: "2026-12-06T04:15:00Z",
              },
            } as unknown as OrderPayments,
          };
          return json({ order: currentOrder });
        }
      }
      if (path === "/orders/ord_1") return json({ order: currentOrder });
      if (path === "/escalations") return json({ escalations: [] });
      if (path === "/orders/ord_1/refund-requests") return json({ refundRequests: [] });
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

describe("Rejecting a payment requires a reason and confirmation", () => {
  it("opens a dialog instead of rejecting in one click, requires a reason, and sends it", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    expect(mutations).toEqual([]);

    const dialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱161\.50 payment/,
    });
    expect(dialog).toHaveTextContent(/does not cancel the order/i);

    // Submitting with no reason shows a validation message and sends nothing.
    await user.click(within(dialog).getByRole("button", { name: "Reject payment" }));
    expect(mutations).toEqual([]);
    expect(within(dialog).getByText(/Write the reason/i)).toBeInTheDocument();

    // Closing via Cancel leaves the payment untouched.
    await user.click(within(dialog).getByRole("button", { name: "Keep checking" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mutations).toEqual([]);

    // Reopen, enter a custom reason, and confirm.
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const reopened = await screen.findByRole("alertdialog", {
      name: /Reject the ₱161\.50 payment/,
    });
    await user.type(
      within(reopened).getByLabelText("Reason for the client"),
      "Amount received was ₱100 instead of ₱161.50.",
    );
    await user.click(within(reopened).getByRole("button", { name: "Reject payment" }));

    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/payments/initial/reject",
        body: { reason: "Amount received was ₱100 instead of ₱161.50." },
      },
    ]);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("starts from the shared client-readable reasons and never limits rejection to a missing transfer", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).not.toHaveTextContent(/Say this only when/i);

    await user.click(within(dialog).getByRole("button", { name: "Reference does not match" }));
    expect(within(dialog).getByLabelText("Reason for the client")).toHaveValue(
      "The reference you sent does not match any transfer we received. Copy it again from your e-wallet receipt and resubmit.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Reject payment" }));
    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/payments/initial/reject",
        body: {
          reason:
            "The reference you sent does not match any transfer we received. Copy it again from your e-wallet receipt and resubmit.",
        },
      },
    ]);
  });

  it("says an instant Express receipt keeps the shop printing but blocks handover until a new payment is confirmed", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      state: "payment_authorized",
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payBy: "2026-12-06T04:15:00Z",
        payment: { release: { method: "qr_ph", at: "2026-12-06T04:10:00Z" } },
      },
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱149\.00 payment/,
    });
    expect(dialog).toHaveTextContent(
      "The shop keeps printing, but the order cannot be handed over or dispatched until a new payment is confirmed. The shop hears when the client sends a new receipt.",
    );
    expect(dialog).not.toHaveTextContent(/shop is notified|new five-minute window/i);
  });

  it("promises a new pay window and a held slot only for accept-first orders paid after acceptance", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payBy: "2026-12-06T04:15:00Z",
        payment: { release: null },
      },
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/does not cancel the order/i);
    expect(dialog).toHaveTextContent(
      "The client gets a new five-minute window to send a replacement receipt, and the shop is told to hold the slot.",
    );
  });

  it("says only that the payment was not confirmed for a checkout-paid Express order", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      expressOrder: { paymentTiming: "checkout", payBy: null },
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Rejecting does not cancel the order or send any money back. The client is told the payment was not confirmed.",
    );
    expect(dialog).not.toHaveTextContent(/window|shop|new receipt/i);
  });

  it("says the same for a legacy after-acceptance Express order whose window may be closed", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      expressOrder: { paymentTiming: "after_acceptance", payBy: "2026-12-06T04:05:00Z" },
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("The client is told the payment was not confirmed.");
    expect(dialog).not.toHaveTextContent(/window|shop|new receipt/i);
  });

  it("keeps the dialog open and shows the error if the API refuses the rejection", async () => {
    const user = userEvent.setup();
    refuseNext = { status: 409, code: "payment_not_pending" };
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(
      within(dialog).getByLabelText("Reason for the client"),
      "Reference not found",
    );
    await user.click(within(dialog).getByRole("button", { name: "Reject payment" }));

    expect(await within(dialog).findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("No cancel while a receipt waits on Operations", () => {
  const BASE =
    "This order cannot be cancelled while its receipt waits. Decide the receipt first — reject it if no money arrived, then cancel the unpaid order here.";

  it("names Quality check's Cancel only when confirming sends the order there", async () => {
    currentOrder = makeOrder({
      fileCheck: {
        status: "pending",
        requestedAt: "2026-12-06T04:10:00Z",
        reviewedAt: null,
        reason: null,
      } as Order["fileCheck"],
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(await screen.findByRole("button", { name: "Confirm this payment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancel this order/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        `${BASE} If you confirm it, the order goes to Quality check, where it can be cancelled.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
  });

  it("says only to decide the receipt when confirming skips Quality check (accept-first Express, files passed)", async () => {
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payBy: "2026-12-06T04:15:00Z",
        payment: { release: null },
      },
      fileCheck: {
        status: "passed",
        requestedAt: "2026-12-06T04:00:00Z",
        reviewedAt: "2026-12-06T04:01:00Z",
        reason: null,
      } as Order["fileCheck"],
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(await screen.findByText(BASE)).toBeInTheDocument();
    expect(screen.queryByText(/Quality check, where/)).not.toBeInTheDocument();
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument();
  });

  it("never offers Confirm or Reject for a regular initial receipt left pending on a cancelled order", async () => {
    currentOrder = makeOrder({
      state: "cancelled",
      cancelledAt: "2026-12-06T04:15:00Z",
      cancellationReason: "Duplicate order",
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByText(
        /This order is cancelled\. This receipt cannot be decided here and must be reconciled by hand\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm this payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    expect(mutations).toEqual([]);
  });
});

describe("A basket's shared receipt on a cancelled group", () => {
  it("is never decided from the cancelled group's workspace, and stays decidable from a live group", () => {
    const cancelled = groupOrder({ id: "ord_a", groupLabel: "Shop A", state: "cancelled" });
    const live = groupOrder({ id: "ord_b", groupLabel: "Shop B", supplierId: "shop2" });
    const basket = basketOf([cancelled, live]);
    const props = { basket, basketError: null, tree: "ops" as const, busy: false, onConfirm: vi.fn(), onReject: vi.fn() };

    const { unmount } = render(<BasketPayment order={cancelled} {...props} />);
    expect(
      screen.getByText(/This order is cancelled\. Decide the shared basket payment from an active group/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm payment for all/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    unmount();

    render(<BasketPayment order={live} {...props} />);
    expect(screen.getByRole("button", { name: "Confirm payment for all 2 groups" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
    expect(
      screen.queryByText(/Decide the shared basket payment from an active group/),
    ).not.toBeInTheDocument();
  });
});

describe("Express order client approval row", () => {
  it("does not show 'No approval collected' on a new Express document order with a compatibility snapshot", async () => {
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      state: "payment_authorized",
      approvalProof: {
        requirement: { version: 1, required: false, method: "one_tap" },
        records: [
          {
            id: "apr_legacy",
            phase: "checkout",
            status: "legacy_unrecorded",
            method: null,
            at: "2026-12-06T04:06:00Z",
            snapshotSha256: "abc",
          },
        ],
        readUrl: "/orders/ord_1/approval-proof",
        downloadUrl: "/orders/ord_1/approval-proof/download",
      },
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await screen.findByRole("heading", { name: "Document printing" });
    expect(screen.queryByText(/Client approval/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/No approval collected/i)).not.toBeInTheDocument();
  });
});
