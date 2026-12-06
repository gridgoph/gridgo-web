// @vitest-environment jsdom

/**
 * The rail's Orders count reads with the queue's "Show test orders" scope, and
 * follows the switch the moment it flips on the queue, without a reload.
 */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { OrdersQueue } from "@/components/orders/OrdersQueue";
import { setTokenProvider } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { NavCountsProvider, useNavCounts } from "@/lib/live/useNavCounts";
import { SHOW_TEST_ORDERS_STORAGE_KEY } from "@/lib/review-data";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));

const testReceipt = {
  id: "ord_test_pay",
  clientId: "client1",
  state: "initial_payment_review",
  title: "Test flyers",
  quantity: 100,
  totalMinor: 55020,
  downpaymentPercent: 100,
  reviewData: true,
  timeline: [],
  updatedAt: "2026-12-06T01:00:00Z",
  payments: {
    initial: {
      status: "pending_confirmation",
      amountMinor: 55020,
      method: "qr_manual",
      reference: "REF-1",
      proofFileId: "proof-1",
      submittedAt: "2026-12-06T01:00:00Z",
      confirmedAt: null,
      confirmedBy: null,
      confirmationSource: null,
    },
  },
} as unknown as Order;

let orderReads: string[];

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("PointerEvent", MouseEvent);
  window.localStorage.removeItem(SHOW_TEST_ORDERS_STORAGE_KEY);
  orderReads = [];
  setTokenProvider(() => "fixture-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      const path = url.pathname.replace(/^\/api\/gridgo/, "");
      const reply = (value: unknown, status = 200) =>
        new Response(JSON.stringify(value), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (path === "/orders") {
        const withTest = url.searchParams.get("includeReviewData") === "1";
        orderReads.push(withTest ? "with test" : "live only");
        return reply({ orders: withTest ? [testReceipt] : [] });
      }
      return reply({ error: "not_found" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  window.localStorage.removeItem(SHOW_TEST_ORDERS_STORAGE_KEY);
  vi.unstubAllGlobals();
});

function RailOrdersCount() {
  const counts = useNavCounts();
  return <span data-testid="rail-orders">{`rail ${counts["orders-waiting"] ?? ""}`}</span>;
}

it("follows the queue's Show test orders switch without a reload", async () => {
  render(
    <NavCountsProvider sources={["orders-waiting"]} pathname="/ops/orders">
      <RailOrdersCount />
      <OrdersQueue tree="ops" />
    </NavCountsProvider>,
  );

  await waitFor(() => expect(screen.getByTestId("rail-orders")).toHaveTextContent("rail 0"));
  expect(screen.getByRole("button", { name: /^Payment: 0 orders/ })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("switch", { name: "Show test orders" }));

  await waitFor(() => expect(screen.getByTestId("rail-orders")).toHaveTextContent("rail 1"));
  expect(
    await screen.findByRole("button", { name: "Payment: 1 order, 1 need you" }),
  ).toBeInTheDocument();
  expect(orderReads).toContain("with test");

  await userEvent.click(screen.getByRole("switch", { name: "Show test orders" }));
  await waitFor(() => expect(screen.getByTestId("rail-orders")).toHaveTextContent("rail 0"));
});
