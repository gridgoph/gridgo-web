// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OrderWorkspace } from "@/components/orders/OrderWorkspace";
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
        if (path.endsWith("/transition") && body.state === "cancelled") {
          currentOrder = {
            ...currentOrder,
            state: "cancelled",
            cancelledAt: "2026-12-06T04:15:00Z",
            cancellationReason: body.reason,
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

  it("explains that a rejected Express receipt gives a new window and notifies the shop (never cancelled)", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      state: "initial_payment_review",
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱149\.00 payment/,
    });
    expect(dialog).toHaveTextContent(/does not cancel the order/i);
    expect(dialog).toHaveTextContent(/new window/i);
    expect(dialog).toHaveTextContent(/shop is notified/i);

    // Clicking a common reason fills the field and can be submitted.
    await user.click(
      within(dialog).getByRole("button", {
        name: "The receipt screenshot is unclear or cut off.",
      }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Reject payment" }));
    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/payments/initial/reject",
        body: { reason: "The receipt screenshot is unclear or cut off." },
      },
    ]);
  });

  it("says work continues when rejecting an instant-release Express receipt already in production", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      orderType: "express",
      title: "Document printing",
      totalMinor: 14900,
      state: "payment_authorized",
      payments: { initial: pendingRecord(14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱149\.00 payment/,
    });
    expect(dialog).toHaveTextContent(/does not cancel the order/i);
    expect(dialog).toHaveTextContent(/Work continues/i);
    expect(dialog).toHaveTextContent(/shop is notified/i);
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

describe("Cancelling an order before QC", () => {
  it("offers Cancel with a reason in initial_payment_review and sends the cancel transition", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    expect(mutations).toEqual([]);

    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    // Requires a reason before cancelling.
    await user.click(within(dialog).getByRole("button", { name: "Cancel order" }));
    expect(mutations).toEqual([]);
    expect(within(dialog).getByText(/Write the reason/i)).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText("Reason for the client"),
      "Duplicate order placed in error.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel order" }));

    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/transition",
        body: { state: "cancelled", reason: "Duplicate order placed in error." },
      },
    ]);
    expect(
      await screen.findByText("Duplicate order placed in error."),
    ).toBeInTheDocument();
  });

  it("does not offer Cancel on awaiting_initial_payment (API refuses with 409 transition_not_allowed)", async () => {
    currentOrder = makeOrder({
      state: "awaiting_initial_payment",
      payments: {
        initial: {
          ...pendingRecord(16150),
          status: "not_submitted",
          reference: null,
          proofFileId: null,
        },
      } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await screen.findByRole("heading", { name: "Booklets" });
    expect(
      screen.queryByRole("button", { name: "Cancel this order" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer Cancel on a cash order (uses cash-governed route, not transition)", async () => {
    currentOrder = makeOrder({
      state: "initial_payment_review",
      cash: { method: "cash", version: 1, status: "awaiting_pickup" } as Order["cash"],
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await screen.findByRole("heading", { name: "Booklets" });
    expect(
      screen.queryByRole("button", { name: "Cancel this order" }),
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
