// @vitest-environment jsdom
/**
 * gridgo-web#400: the order workspace as production's test operations login
 * opened it. The crash itself was the Express line's print-layout check:
 * once GRIDGO prepared the print file the API sends only
 * `{ prepared, outputAlreadyApplied }`, and the page read `files.find` on it.
 * The API also refuses that login every history read (`403
 * test_operations_forbidden` on `/audit` and `/orders/:id/audit`); the page
 * must still show the order, and no side read's missing list may take it down.
 */
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OrderWorkspace } from "@/components/orders/OrderWorkspace";
import { setTokenProvider } from "@/lib/api/client";
import type { Order, OrderPayments } from "@/lib/api/types";

vi.setConfig({ testTimeout: 30_000 });
vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "ord_express" }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/components/orders/EvidencePreview", () => ({
  EvidencePlate: ({ fileId }: { fileId: string }) => <div>Receipt {fileId}</div>,
  EvidenceStrip: () => null,
}));
vi.mock("@/components/orders/ReceiptReferenceOcr", () => ({
  ReceiptReferenceOcr: () => null,
}));

/** An Express job the shop is printing while its QR receipt waits on Operations. */
function expressOrder(): Order {
  return {
    id: "ord_express",
    clientId: "client1",
    supplierId: "shop1",
    riderId: null,
    state: "payment_authorized",
    orderType: "express",
    reviewData: true,
    title: "Document printing",
    quantity: 25,
    deadline: null,
    address: "Davao",
    supplierPriceMinor: 5500,
    serviceFeeRateBps: 1000,
    serviceFeeMinor: 550,
    subtotalMinor: 6050,
    deliveryFeeMinor: 8900,
    totalMinor: 14650,
    downpaymentPercent: 100,
    downpaymentMinor: 14650,
    balanceMinor: 0,
    paymentMethod: "qr_manual",
    paymentStatus: "initial_payment_pending",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-05T18:00:00Z",
    updatedAt: "2026-12-05T18:10:00Z",
    timeline: [],
    // The line exactly as production sent it (keys only were captured).
    productionItems: [
      {
        id: "line_1",
        itemName: "Document printing",
        quantity: 25,
        measurement: null,
        options: [],
        printLayout: "actual_size_centered",
        printLayoutCheck: { prepared: true, outputAlreadyApplied: true },
      },
    ],
    payments: {
      initial: {
        status: "pending_confirmation",
        amountMinor: 14650,
        method: "qr_manual",
        reference: "SAMPLE-REF-1",
        submittedAt: "2026-12-05T18:10:00Z",
        confirmedAt: null,
        confirmedBy: null,
        confirmationSource: null,
      },
    } as unknown as OrderPayments,
  } as unknown as Order;
}

let calls: string[];

/** `/orders/:id` answers; every other read gets `other`. */
function serve(other: (path: string) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      calls.push(path);
      if (path === "/orders/ord_express") {
        return Response.json({ order: expressOrder() });
      }
      return other(path);
    }),
  );
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  calls = [];
  setTokenProvider(() => "fixture-token");
});
afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  vi.unstubAllGlobals();
});

describe("OrderWorkspace for a test operations login", () => {
  it("shows the order when every history read is refused", async () => {
    serve(() => Response.json({ error: "test_operations_forbidden" }, { status: 403 }));
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(await screen.findByRole("heading", { name: "Document printing" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm this payment" })).toBeEnabled();
    await waitFor(() => expect(calls).toContain("/audit"));

    // The history row says what it is, without a failed-read alarm.
    await userEvent.click(screen.getByRole("button", { name: /^Audit/ }));
    expect(
      await screen.findByText(/^History not available for test operations\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Document printing" })).toBeInTheDocument();
  });

  it("shows a line whose print file GRIDGO already prepared", async () => {
    serve(() => Response.json({ error: "test_operations_forbidden" }, { status: 403 }));
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(await screen.findByRole("heading", { name: "Document printing" })).toBeInTheDocument();
    expect(
      screen.getAllByText("GRIDGO already prepared this file for the paper. Print it as it is.")
        .length,
    ).toBeGreaterThan(0);
  });

  it("shows the order when side reads answer without their lists", async () => {
    serve(() => Response.json({}));
    render(<OrderWorkspace queueHref="/ops/orders" />);

    expect(await screen.findByRole("heading", { name: "Document printing" })).toBeInTheDocument();
    await waitFor(() => expect(calls).toContain("/audit"));
    await userEvent.click(screen.getByRole("button", { name: /^Audit/ }));
    expect(screen.getByRole("heading", { name: "Document printing" })).toBeInTheDocument();
  });
});
