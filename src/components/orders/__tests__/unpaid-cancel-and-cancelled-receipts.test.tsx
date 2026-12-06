// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BasketPayment } from "@/components/orders/BasketPayment";
import { ConfirmPaymentSheet } from "@/components/orders/ConfirmPaymentSheet";
import { OrderWorkspace } from "@/components/orders/OrderWorkspace";
import { setTokenProvider } from "@/lib/api/client";
import type { Basket, Order, OrderPayments, PaymentRecord, Role } from "@/lib/api/types";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { UNPAID_CANCEL_STATES } from "@/lib/order-cancel";
import { basketOf, groupOrder } from "@/test/baskets";

vi.setConfig({ testTimeout: 30_000 });
vi.stubGlobal("React", React);
let routeOrderId = "ord_1";
vi.mock("next/navigation", () => ({ useParams: () => ({ id: routeOrderId }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/components/orders/EvidencePreview", () => ({
  EvidencePlate: ({ fileId }: { fileId: string }) => <div>Receipt {fileId}</div>,
  EvidenceStrip: () => null,
}));
vi.mock("@/components/orders/ReceiptReferenceOcr", () => ({
  ReceiptReferenceOcr: () => null,
}));

const payment = (
  status: PaymentRecord["status"],
  amountMinor = 16150,
): PaymentRecord => ({
  status,
  amountMinor,
  method: "qr_manual",
  reference: status === "not_submitted" || status === "not_required" ? null : "SAMPLE-REF-1",
  proofFileId:
    status === "not_submitted" || status === "not_required" ? null : "file_receipt_1",
  submittedAt:
    status === "not_submitted" || status === "not_required" ? null : "2026-12-06T04:10:00Z",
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
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-06T04:00:00Z",
    updatedAt: "2026-12-06T04:10:00Z",
    timeline: [],
    payments: {
      initial: payment("not_submitted", 16150),
      final_online: payment("not_required", 0),
    } as unknown as OrderPayments,
    ...overrides,
  };
}

let currentOrder: Order;
let currentBasket: Basket | null;
let orderReads: number;
let mutations: { path: string; body: unknown }[];
let nextMutationReply:
  | ((path: string, body: Record<string, unknown>) => { status: number; body: unknown })
  | null;

beforeEach(() => {
  vi.stubGlobal("React", React);
  routeOrderId = "ord_1";
  currentOrder = makeOrder();
  currentBasket = null;
  orderReads = 0;
  mutations = [];
  nextMutationReply = null;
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
        const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        mutations.push({ path, body });
        if (nextMutationReply) {
          const reply = nextMutationReply(path, body);
          nextMutationReply = null;
          return json(reply.body, reply.status);
        }
        if (path.endsWith("/transition") && body.state === "cancelled") {
          currentOrder = {
            ...currentOrder,
            state: "cancelled",
            cancelledAt: "2026-12-06T05:00:00Z",
            cancellationReason: String(body.reason ?? ""),
          };
          if (currentBasket) {
            currentBasket = {
              ...currentBasket,
              groups: currentBasket.groups.map((group) =>
                group.orderId === currentOrder.id
                  ? { ...group, state: "cancelled", order: currentOrder }
                  : group,
              ),
            };
          }
          return json({ order: currentOrder });
        }
        if (path.endsWith("/payments/initial/confirm")) {
          const payments = currentOrder.payments as unknown as Record<string, PaymentRecord>;
          currentOrder = {
            ...currentOrder,
            payments: {
              ...payments,
              initial: {
                ...payments.initial,
                status: "confirmed",
                confirmedAt: "2026-12-06T05:05:00Z",
                confirmationSource: "manual_ops",
              },
            } as unknown as OrderPayments,
          };
          return json({ order: currentOrder });
        }
        if (path.endsWith("/payments/initial/reject")) {
          const payments = currentOrder.payments as unknown as Record<string, PaymentRecord>;
          currentOrder = {
            ...currentOrder,
            payments: {
              ...payments,
              initial: {
                ...payments.initial,
                status: "not_submitted",
                reference: null,
                proofFileId: null,
                rejectedAt: "2026-12-06T05:05:00Z",
                rejectionReason: String(body.reason ?? ""),
              },
            } as unknown as OrderPayments,
          };
          return json({ order: currentOrder });
        }
        if (path.endsWith("/payments/final_online/confirm")) {
          const payments = currentOrder.payments as unknown as Record<string, PaymentRecord>;
          currentOrder = {
            ...currentOrder,
            payments: {
              ...payments,
              final_online: {
                ...payments.final_online,
                status: "confirmed",
                confirmedAt: "2026-12-06T05:05:00Z",
                confirmationSource: "manual_ops",
              },
            } as unknown as OrderPayments,
          };
          return json({ order: currentOrder });
        }
        if (path.endsWith("/payments/final_online/reject")) {
          const payments = currentOrder.payments as unknown as Record<string, PaymentRecord>;
          currentOrder = {
            ...currentOrder,
            payments: {
              ...payments,
              final_online: {
                ...payments.final_online,
                status: "not_submitted",
                reference: null,
                proofFileId: null,
                rejectedAt: "2026-12-06T05:05:00Z",
                rejectionReason: String(body.reason ?? ""),
              },
            } as unknown as OrderPayments,
          };
          return json({ order: currentOrder });
        }
      }
      if (path === `/orders/${currentOrder.id}`) {
        orderReads += 1;
        return json({ order: currentOrder });
      }
      if (currentBasket && path === `/baskets/${currentBasket.id}`) {
        return json({ basket: currentBasket });
      }
      if (path === "/escalations") return json({ escalations: [] });
      if (path === `/orders/${currentOrder.id}/refund-requests`) return json({ refunds: [] });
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

describe("Part 1: Cancel an unpaid order by state and role", () => {
  it.each(UNPAID_CANCEL_STATES)(
    "offers Cancel in unpaid state %s for Operations and Super Admin",
    async (state) => {
      currentOrder = makeOrder({ state });
      const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);
      expect(
        await screen.findByRole("button", { name: "Cancel this order" }),
      ).toBeInTheDocument();
      unmount();

      render(<OrderWorkspace queueHref="/admin/orders" />);
      expect(
        await screen.findByRole("button", { name: "Cancel this order" }),
      ).toBeInTheDocument();
    },
  );

  it("hides Cancel when a receipt waits, when anything is collected, on cash orders, or past unpaid states", async () => {
    const hiddenCases: [string, Partial<Order>][] = [
      [
        "pending receipt in initial_payment_review",
        {
          state: "initial_payment_review",
          payments: { initial: payment("pending_confirmation") } as unknown as OrderPayments,
        },
      ],
      [
        "pending receipt in downpayment_review",
        {
          state: "downpayment_review",
          payments: { initial: payment("pending_confirmation") } as unknown as OrderPayments,
        },
      ],
      [
        "confirmed installment in awaiting_initial_payment",
        {
          state: "awaiting_initial_payment",
          payments: { initial: payment("confirmed") } as unknown as OrderPayments,
        },
      ],
      [
        "confirmed priced change before shop accepts",
        {
          state: "awaiting_initial_payment",
          supplementalTotalMinor: 1000,
        },
      ],
      [
        "cash on delivery order",
        {
          state: "awaiting_initial_payment",
          cash: { status: "open" } as unknown as Order["cash"],
          paymentMethod: "cash",
        },
      ],
      ["in production", { state: "production" }],
      ["already cancelled", { state: "cancelled", cancelledAt: "2026-12-06T04:15:00Z" }],
    ];

    for (const [label, overrides] of hiddenCases) {
      currentOrder = makeOrder(overrides);
      const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);
      await screen.findByRole("heading", { name: "Booklets" });
      expect(
        screen.queryByRole("button", { name: "Cancel this order" }),
        label,
      ).not.toBeInTheDocument();
      unmount();
    }
  });

  it("hides Cancel for non-staff roles and keeps test operations restricted to review data", async () => {
    currentOrder = makeOrder({ state: "awaiting_initial_payment", reviewData: false });

    for (const role of ["supplier", "client", "rider"] as Role[]) {
      const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" role={role} />);
      await screen.findByRole("heading", { name: "Booklets" });
      expect(
        screen.queryByRole("button", { name: "Cancel this order" }),
        role,
      ).not.toBeInTheDocument();
      unmount();
    }

    // Test operations on a real order: hidden
    const { unmount } = render(
      <TestOperationsProvider value>
        <OrderWorkspace queueHref="/ops/orders" />
      </TestOperationsProvider>,
    );
    await screen.findByRole("heading", { name: "Booklets" });
    expect(screen.queryByRole("button", { name: "Cancel this order" })).not.toBeInTheDocument();
    unmount();

    // Test operations on a review-data order: shown and submits
    const user = userEvent.setup();
    currentOrder = makeOrder({ state: "awaiting_initial_payment", reviewData: true });
    render(
      <TestOperationsProvider value>
        <OrderWorkspace queueHref="/ops/orders" />
      </TestOperationsProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(
      within(dialog).getByLabelText("Reason for cancelling"),
      "Test client abandoned checkout",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/transition",
        body: { state: "cancelled", reason: "Test client abandoned checkout" },
      },
    ]);
  });

  it("opens the cancel dialog, enforces a required reason, closes on Escape/Keep order, and sends the transition body", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByText(
        /^No payment has been confirmed on this order and no receipt is waiting\./,
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    expect(dialog).toHaveTextContent(/No money moves/);
    expect(dialog).toHaveTextContent(/client will see the reason/i);

    // Primary destructive action is the last button in the footer (right side on desktop).
    const footerButtons = within(dialog).getAllByRole("button");
    expect(footerButtons[footerButtons.length - 1]).toHaveTextContent("Cancel this order");

    // Empty reason is blocked client-side and sends nothing.
    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    expect(mutations).toEqual([]);
    expect(within(dialog).getByText(/Write why this order is being cancelled/i)).toBeInTheDocument();

    // Escape closes without sending.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mutations).toEqual([]);

    // Reopen and close with Keep order.
    await user.click(screen.getByRole("button", { name: "Cancel this order" }));
    const reopened = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.click(within(reopened).getByRole("button", { name: "Keep order" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mutations).toEqual([]);

    // Reopen, enter a reason, and cancel.
    await user.click(screen.getByRole("button", { name: "Cancel this order" }));
    const finalDialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(
      within(finalDialog).getByLabelText("Reason for cancelling"),
      "Client never sent payment after follow-up.",
    );
    await user.click(within(finalDialog).getByRole("button", { name: "Cancel this order" }));

    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/transition",
        body: {
          state: "cancelled",
          reason: "Client never sent payment after follow-up.",
        },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(
      await screen.findByText("Client never sent payment after follow-up."),
    ).toBeInTheDocument();
  });

  it("shows each server cancel refusal with its resolving action link and reloads on conflicts", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    const openAndSubmit = async () => {
      await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
      await user.type(within(dialog).getByLabelText("Reason for cancelling"), "No payment received");
      await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
      return dialog;
    };

    // 1. payment_decision_pending (single-shop receipt)
    const readsBeforePending = orderReads;
    nextMutationReply = () => ({
      status: 409,
      body: {
        error: "payment_decision_pending",
        installment: "initial",
        basketId: null,
      },
    });
    let dialog = await openAndSubmit();
    const pendingAlert = await within(dialog).findByRole("alert");
    expect(pendingAlert).toHaveTextContent(/Decide the receipt first/i);
    const receiptLink = within(pendingAlert).getByRole("link", {
      name: "Review the waiting receipt",
    });
    expect(receiptLink).toHaveAttribute("href", "/ops/orders/ord_1#payment");
    await waitFor(() => expect(orderReads).toBeGreaterThan(readsBeforePending));
    await user.click(receiptLink);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    // 2. payment_confirmed_refund_required
    nextMutationReply = () => ({
      status: 409,
      body: { error: "payment_confirmed_refund_required" },
    });
    dialog = await openAndSubmit();
    const confirmedAlert = await within(dialog).findByRole("alert");
    expect(confirmedAlert).toHaveTextContent(/refund request/i);
    expect(within(confirmedAlert).getByRole("link", { name: "Open Client refund" })).toHaveAttribute(
      "href",
      "/ops/orders/ord_1#refund",
    );
    await user.click(within(dialog).getByRole("button", { name: "Keep order" }));

    // 3. cancellation_reason_invalid
    nextMutationReply = () => ({
      status: 400,
      body: { error: "cancellation_reason_invalid" },
    });
    dialog = await openAndSubmit();
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/2,000 characters/i);
    await user.click(within(dialog).getByRole("button", { name: "Keep order" }));

    // 4. transition_not_allowed (already cancelled)
    const readsBeforeAlready = orderReads;
    nextMutationReply = () => ({
      status: 409,
      body: { error: "transition_not_allowed", from: "cancelled", to: "cancelled" },
    });
    dialog = await openAndSubmit();
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/already cancelled/i);
    await waitFor(() => expect(orderReads).toBeGreaterThan(readsBeforeAlready));
    await user.click(within(dialog).getByRole("button", { name: "Keep order" }));

    // 5. Unexpected error surfaces server message and reloads
    const readsBeforeUnexpected = orderReads;
    nextMutationReply = () => ({
      status: 409,
      body: { error: "custom_block", message: "Custom server cancellation block." },
    });
    dialog = await openAndSubmit();
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Custom server cancellation block.",
    );
    await waitFor(() => expect(orderReads).toBeGreaterThan(readsBeforeUnexpected));
    await user.click(within(dialog).getByRole("button", { name: "Keep order" }));

    // 6. reschedule_fulfillment_stopped omits a dead link when the #deadline row is not rendered
    nextMutationReply = () => ({
      status: 409,
      body: { error: "reschedule_fulfillment_stopped" },
    });
    dialog = await openAndSubmit();
    const deadlineAlert = await within(dialog).findByRole("alert");
    expect(deadlineAlert).toHaveTextContent(/deadline request/i);
    expect(document.getElementById("deadline")).toBeNull();
    expect(within(deadlineAlert).queryByRole("link")).not.toBeInTheDocument();
  });

  it("omits the Shop acceptance link for shop_recovery_pending when the #shop row is not rendered", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({ state: "draft", supplierId: null });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(within(dialog).getByLabelText("Reason for cancelling"), "Closing draft");

    nextMutationReply = () => ({
      status: 409,
      body: { error: "shop_recovery_pending" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    const recoveryAlert = await within(dialog).findByRole("alert");
    expect(recoveryAlert).toHaveTextContent(/shop recovery/i);
    expect(document.getElementById("shop")).toBeNull();
    expect(within(recoveryAlert).queryByRole("link")).not.toBeInTheDocument();
  });

  it("disables Cancel submit while keeping the refusal message and link once a reload removes cancel eligibility", async () => {
    const user = userEvent.setup();
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(within(dialog).getByLabelText("Reason for cancelling"), "No transfer arrived");

    // Simulate a receipt arriving concurrently before Cancel ran; reload returns pending receipt.
    nextMutationReply = () => {
      currentOrder = {
        ...currentOrder,
        state: "initial_payment_review",
        payments: {
          initial: payment("pending_confirmation", 16150),
          final_online: payment("not_required", 0),
        } as unknown as OrderPayments,
      };
      return {
        status: 409,
        body: {
          error: "payment_decision_pending",
          installment: "initial",
          basketId: null,
        },
      };
    };

    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/Decide the receipt first/i);
    expect(
      within(alert).getByRole("link", { name: "Review the waiting receipt" }),
    ).toHaveAttribute("href", "/ops/orders/ord_1#payment");
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Cancel this order" })).toBeDisabled(),
    );
    expect(within(dialog).getByRole("button", { name: "Keep order" })).toBeEnabled();
  });

  it("keeps the Shop acceptance and Deadline request links when the reload renders those rows", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({ state: "draft", supplierId: null });
    const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(within(dialog).getByLabelText("Reason for cancelling"), "Closing order");

    nextMutationReply = () => {
      currentOrder = {
        ...currentOrder,
        shopRecovery: {
          id: "rec_1",
          status: "ops_review",
        } as unknown as Order["shopRecovery"],
      };
      return { status: 409, body: { error: "shop_recovery_pending" } };
    };

    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    const alert = await within(dialog).findByRole("alert");
    expect(
      await within(alert).findByRole("link", { name: "Open Shop acceptance" }),
    ).toHaveAttribute("href", "/ops/orders/ord_1#shop");
    expect(document.getElementById("shop")).not.toBeNull();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Cancel this order" })).toBeDisabled(),
    );
    unmount();

    // Deadline request row appears after reload -> link shown and submit disabled
    currentOrder = makeOrder({ state: "awaiting_initial_payment" });
    render(<OrderWorkspace queueHref="/ops/orders" />);
    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const deadlineDialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(
      within(deadlineDialog).getByLabelText("Reason for cancelling"),
      "Closing order",
    );
    nextMutationReply = () => {
      currentOrder = {
        ...currentOrder,
        rescheduleRequest: {
          id: "res_1",
          status: "declined",
          workHeld: true,
          requestedAt: "2026-12-06T04:15:00Z",
          requestedReadyBy: "2026-12-07T04:15:00Z",
          reason: "Machine repair",
        } as unknown as Order["rescheduleRequest"],
      };
      return { status: 409, body: { error: "reschedule_fulfillment_stopped" } };
    };
    await user.click(within(deadlineDialog).getByRole("button", { name: "Cancel this order" }));
    const deadlineAlert = await within(deadlineDialog).findByRole("alert");
    expect(
      await within(deadlineAlert).findByRole("link", { name: "Open Deadline request" }),
    ).toHaveAttribute("href", "/ops/orders/ord_1#deadline");
    expect(document.getElementById("deadline")).not.toBeNull();
    await waitFor(() =>
      expect(
        within(deadlineDialog).getByRole("button", { name: "Cancel this order" }),
      ).toBeDisabled(),
    );
  });
});

describe("Multi-shop basket unpaid cancel and basket_payment_unavailable", () => {
  it("explains why the client can no longer pay after one unpaid group is cancelled and offers Cancel on remaining unpaid groups", async () => {
    const user = userEvent.setup();
    const cancelledA = groupOrder({
      id: "ord_a",
      groupLabel: "Shop A",
      state: "cancelled",
      payments: { downpayment: payment("not_submitted", 46500) },
    });
    const unpaidB = groupOrder({
      id: "ord_b",
      groupLabel: "Shop B",
      supplierId: "shop2",
      state: "awaiting_initial_payment",
      payments: { downpayment: payment("not_submitted", 22300) },
    });
    currentBasket = basketOf([cancelledA, unpaidB], {
      payment: {
        method: "qr_manual",
        amountMinor: 68800,
        status: "not_submitted",
        reference: null,
        proofFileId: null,
        rejectedAt: "2026-12-06T04:15:00Z",
        rejectionReason: "Reference not found",
      },
    });

    // Open Shop B (remaining unpaid group)
    routeOrderId = "ord_b";
    currentOrder = unpaidB;
    const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);

    const note = await screen.findByTestId("basket-payment-unavailable");
    expect(note).toHaveTextContent(/One transfer covers every group, and Shop A was cancelled/);
    expect(note).toHaveTextContent(/can no longer pay this basket/i);
    // Must not falsely promise resubmission after a previous rejection
    expect(screen.queryByText(/can submit a new reference/i)).not.toBeInTheDocument();

    // Cancel Shop B
    await user.click(screen.getByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(
      within(dialog).getByLabelText("Reason for cancelling"),
      "Closing remaining unpaid group",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));
    expect(mutations).toEqual([
      {
        path: "/orders/ord_b/transition",
        body: { state: "cancelled", reason: "Closing remaining unpaid group" },
      },
    ]);
    unmount();

    // Open Shop A (already cancelled) while Shop B is still unpaid: links to Shop B to cancel
    currentBasket = basketOf([cancelledA, unpaidB], {
      payment: {
        method: "qr_manual",
        amountMinor: 68800,
        status: "not_submitted",
        reference: null,
        proofFileId: null,
      },
    });
    routeOrderId = "ord_a";
    currentOrder = cancelledA;
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await screen.findByRole("heading", { name: cancelledA.title });
    // Payment row is closed on a cancelled order with no pending receipt; open it to inspect.
    await user.click(screen.getByRole("button", { name: /^Payment\b/ }));
    expect(screen.queryByRole("button", { name: "Cancel this order" })).not.toBeInTheDocument();
    const openBLink = screen.getByRole("link", { name: "Open Shop B to cancel" });
    expect(openBLink).toHaveAttribute("href", "/ops/orders/ord_b");
  });

  it("links to the basket payment when cancel is refused with payment_decision_pending carrying basketId", async () => {
    const user = userEvent.setup();
    const unpaidA = groupOrder({
      id: "ord_a",
      groupLabel: "Shop A",
      state: "awaiting_initial_payment",
      payments: { downpayment: payment("not_submitted", 46500) },
    });
    const unpaidB = groupOrder({
      id: "ord_b",
      groupLabel: "Shop B",
      supplierId: "shop2",
      state: "awaiting_initial_payment",
      payments: { downpayment: payment("not_submitted", 22300) },
    });
    currentBasket = basketOf([unpaidA, unpaidB], {
      payment: {
        method: "qr_manual",
        amountMinor: 68800,
        status: "not_submitted",
        reference: null,
        proofFileId: null,
      },
    });
    routeOrderId = "ord_a";
    currentOrder = unpaidA;

    nextMutationReply = () => ({
      status: 409,
      body: {
        error: "payment_decision_pending",
        installment: "initial",
        basketId: "bsk_1",
      },
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Cancel this order" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
    await user.type(within(dialog).getByLabelText("Reason for cancelling"), "No payment");
    await user.click(within(dialog).getByRole("button", { name: "Cancel this order" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent(/basket payment/i);
    expect(within(alert).getByRole("link", { name: "Review basket payment" })).toHaveAttribute(
      "href",
      "/ops/orders/ord_a#payment",
    );
  });

  it("keeps a cancelled group inside a live pending basket read-only and warns on the live group", () => {
    const cancelled = groupOrder({ id: "ord_a", groupLabel: "Shop A", state: "cancelled" });
    const live = groupOrder({ id: "ord_b", groupLabel: "Shop B", supplierId: "shop2" });
    const basket = basketOf([cancelled, live]);
    const props = {
      basket,
      basketError: null,
      tree: "ops" as const,
      busy: false,
      onConfirm: vi.fn(),
      onReject: vi.fn(),
    };

    const { unmount } = render(<BasketPayment order={cancelled} {...props} />);
    expect(
      screen.getByText(/Decide the shared basket payment from an active group/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    unmount();

    render(<BasketPayment order={live} {...props} />);
    expect(screen.getByRole("button", { name: "Confirm payment for all 2 groups" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(
      screen.getByText(
        "Confirming records every group’s share as paid, including the cancelled group’s; that share then needs a refund from that group’s order.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Part 2: Receipts on cancelled orders", () => {
  it("allows Confirm and Reject on a cancelled Express instant receipt (expressOrder.payment.release set) so a refund can be filed", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "cancelled",
      orderType: "express",
      title: "Home printer rush job",
      totalMinor: 14900,
      cancelledAt: "2026-12-06T04:20:00Z",
      cancellationReason: "Printer jammed",
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payBy: "2026-12-06T04:15:00Z",
        payment: { release: { method: "qr_ph", at: "2026-12-06T04:10:00Z" } },
      },
      payments: { initial: payment("pending_confirmation", 14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByText(
        /This order stays cancelled\. Confirming only records that the money arrived so a refund can be filed/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm this payment" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();

    // Check Reject dialog wording stays accurate for a cancelled order (never says shop keeps printing).
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const rejectDialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱149\.00 payment/,
    });
    expect(rejectDialog).toHaveTextContent(/This order stays cancelled/i);
    expect(rejectDialog).not.toHaveTextContent(/shop keeps printing/i);
    await user.click(within(rejectDialog).getByRole("button", { name: "Keep checking" }));

    // Confirming records the payment while keeping the order cancelled and opens Client refund.
    await user.click(screen.getByRole("button", { name: "Confirm this payment" }));
    expect(mutations).toEqual([{ path: "/orders/ord_1/payments/initial/confirm", body: {} }]);
    expect(
      await screen.findByRole("button", { name: "File a refund for the client" }),
    ).toBeInTheDocument();
    expect(currentOrder.state).toBe("cancelled");
  });

  it("allows Confirm and Reject on a cancelled order's balance (final_online) receipt even during an open refund hold", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "cancelled",
      downpaymentPercent: 75,
      refundHold: true,
      cancelledAt: "2026-12-06T04:20:00Z",
      cancellationReason: "Client requested cancellation",
      payments: {
        initial: payment("confirmed", 12113),
        final_online: payment("pending_confirmation", 4037),
      } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByText(/This order stays cancelled\. Confirming only records/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm balance payment" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Reject balance" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: /Reject the ₱40\.37 balance payment/,
    });
    expect(dialog).toHaveTextContent(/This order stays cancelled/i);
    expect(dialog).not.toHaveTextContent(/send a new balance receipt/i);

    await user.type(within(dialog).getByLabelText("Reason for the client"), "No transfer found");
    await user.click(within(dialog).getByRole("button", { name: "Reject balance" }));
    expect(mutations).toEqual([
      {
        path: "/orders/ord_1/payments/final_online/reject",
        body: { reason: "No transfer found" },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByText(/can submit a new reference/i)).not.toBeInTheDocument();
  });

  it("says no payment was confirmed on a cancelled order with an unconfirmed installment", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "cancelled",
      cancelledAt: "2026-12-06T04:20:00Z",
      cancellationReason: "No transfer arrived",
      payments: {
        initial: payment("not_submitted", 16150),
        final_online: payment("not_required", 0),
      } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await screen.findByRole("heading", { name: "Booklets" });
    await user.click(screen.getByRole("button", { name: /^Payment\b/ }));
    expect(
      screen.getByText("No payment was confirmed before this order was cancelled."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Not paid before this order/)).not.toBeInTheDocument();
  });

  it("keeps regular initial and checked Express receipts read-only on a cancelled order", async () => {
    const nonDecidableCases: [string, Partial<Order>][] = [
      [
        "regular initial receipt",
        {
          state: "cancelled",
          payments: { initial: payment("pending_confirmation", 16150) } as unknown as OrderPayments,
        },
      ],
      [
        "checked Express receipt (release is null)",
        {
          state: "cancelled",
          orderType: "express",
          expressOrder: {
            acceptFlow: 2,
            paymentTiming: "after_acceptance",
            payment: { release: null },
          },
          payments: { initial: payment("pending_confirmation", 14900) } as unknown as OrderPayments,
        },
      ],
    ];

    for (const [label, overrides] of nonDecidableCases) {
      currentOrder = makeOrder(overrides);
      const { unmount } = render(<OrderWorkspace queueHref="/ops/orders" />);
      expect(
        await screen.findByText(/cannot be decided here and must be reconciled by hand/i),
        label,
      ).toBeInTheDocument();
      expect(screen.getByText("Reconcile by hand")).toBeInTheDocument();
      expect(screen.queryByText("Needs review")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Confirm/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Reject/ })).not.toBeInTheDocument();
      unmount();
    }
  });

  it("hides Confirm and Reject on a cancelled Express instant receipt when an open refund hold blocks mutations", async () => {
    currentOrder = makeOrder({
      state: "cancelled",
      orderType: "express",
      refundHold: true,
      expressOrder: {
        acceptFlow: 2,
        paymentTiming: "after_acceptance",
        payment: { release: { method: "qr_ph", at: "2026-12-06T04:10:00Z" } },
      },
      payments: { initial: payment("pending_confirmation", 14900) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(
      await screen.findByText(/held by an open refund, recovery, or deadline case/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm this payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });

  it("shows the server message and reloads the order when a receipt decision gets an unexpected refusal", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "initial_payment_review",
      payments: { initial: payment("pending_confirmation", 16150) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    const readsBeforeConfirm = orderReads;
    nextMutationReply = () => {
      // Simulate concurrent cancel right before Confirm landed
      currentOrder = {
        ...currentOrder,
        state: "cancelled",
        cancelledAt: "2026-12-06T04:20:00Z",
        cancellationReason: "Cancelled in another tab",
      };
      return {
        status: 409,
        body: {
          error: "payment_order_cancelled",
          message: "This order is cancelled.",
        },
      };
    };

    await user.click(await screen.findByRole("button", { name: "Confirm this payment" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/reconciled by hand/i);
    await waitFor(() => expect(orderReads).toBeGreaterThan(readsBeforeConfirm));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Confirm this payment" })).not.toBeInTheDocument(),
    );
  });

  it("preserves an unexpected server error message after reloading closes the Reject dialog", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "initial_payment_review",
      payments: { initial: payment("pending_confirmation", 16150) } as unknown as OrderPayments,
    });
    render(<OrderWorkspace queueHref="/ops/orders" />);

    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(within(dialog).getByLabelText("Reason for the client"), "Reference mismatch");

    nextMutationReply = () => {
      currentOrder = { ...currentOrder, state: "cancelled" };
      return {
        status: 409,
        body: {
          error: "unexpected_payment_state",
          message: "Unexpected server payment block.",
        },
      };
    };

    await user.click(within(dialog).getByRole("button", { name: "Reject payment" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unexpected server payment block.",
    );
  });

  it("shows the server message and reloads in ConfirmPaymentSheet on an unexpected refusal", async () => {
    const user = userEvent.setup();
    currentOrder = makeOrder({
      state: "initial_payment_review",
      payments: { initial: payment("pending_confirmation", 16150) } as unknown as OrderPayments,
    });
    render(
      <ConfirmPaymentSheet
        order={currentOrder}
        onClose={vi.fn()}
        onDecided={vi.fn()}
        tree="ops"
      />,
    );

    const confirm = await screen.findByRole("button", { name: "Confirm this payment" });
    const readsBefore = orderReads;
    nextMutationReply = () => {
      currentOrder = { ...currentOrder, state: "cancelled" };
      return {
        status: 409,
        body: {
          error: "unexpected_sheet_gate",
          message: "Sheet payment refused by server.",
        },
      };
    };

    await user.click(confirm);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sheet payment refused by server.",
    );
    await waitFor(() => expect(orderReads).toBeGreaterThan(readsBefore));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Confirm this payment" })).not.toBeInTheDocument(),
    );
  });
});
