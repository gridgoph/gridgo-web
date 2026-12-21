// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import OpsDispatchPage from "@/app/ops/dispatch/page";
import OpsPayoutReviewPage from "@/app/ops/payouts/[id]/page";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { setTokenProvider } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { counterPickup, counterPickupResponse } from "@/test/counter-pickup";

vi.stubGlobal("React", React);
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ord_pickup" }),
  useSearchParams: () => new URLSearchParams(),
}));

let order: Order;
let refusal: { status: number; error: string } | null;
let posts: { path: string; body: Record<string, unknown> }[];

beforeEach(() => {
  vi.stubGlobal("React", React);
  order = counterPickupResponse();
  posts = [];
  refusal = null;
  setTokenProvider(() => "fixture-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), "http://localhost").pathname.replace(
        /^\/api\/gridgo/,
        "",
      );
      const reply = (value: unknown, status = 200) =>
        new Response(JSON.stringify(value), {
          status,
          headers: { "Content-Type": "application/json" },
        });
      if (init?.method === "POST") {
        posts.push({ path, body: JSON.parse(String(init.body)) });
        if (refusal) return reply({ error: refusal.error }, refusal.status);
        const share = {
          ...order.payoutMilestones![0],
          status: "released",
          releasedAt: "2026-09-23T02:00:00.000Z",
        };
        order = { ...order, payoutMilestones: [share] };
        return reply({ order, milestone: share });
      }
      if (path === "/orders/ord_pickup") return reply({ order });
      if (path === "/orders") return reply({ orders: [order] });
      if (path === "/claims") return reply({ claims: [] });
      if (path === "/dispatch/offers") return reply({ offers: [] });
      if (path === "/users") return reply({ users: [] });
      return reply({ error: "not_found" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  vi.unstubAllGlobals();
});

it("releases a collected pickup for its full share and records what was checked", async () => {
  render(<OpsPayoutReviewPage />);
  const button = await screen.findByRole("button", { name: "Release ₱36.00" });
  expect(button).toBeEnabled();
  expect(screen.getByText("Ready to release")).toBeInTheDocument();
  expect(screen.getByText(/No proof photo is needed/)).toBeInTheDocument();
  expect(screen.queryByText("Proof needed")).toBeNull();
  expect(screen.queryByText(/rider|complaint window/i)).toBeNull();

  await userEvent.click(button);
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("Release ₱36.00 to the supplier?");
  expect(dialog).toHaveTextContent("The client collected it at the shop counter.");
  await userEvent.click(within(dialog).getByRole("button", { name: "Release payout" }));

  expect(await screen.findByText("₱36.00 released to the supplier.")).toBeInTheDocument();
  expect(posts).toHaveLength(1);
  expect(posts[0].path).toBe("/orders/ord_pickup/milestones/delivered/release");
  expect(posts[0].body.note).toBe(
    "Client collected at the shop counter with their pickup code",
  );
  expect(screen.queryByRole("button", { name: /^Release/ })).toBeNull();
});

it("shows the server's refusal when a hold arrived after the page loaded, and can retry", async () => {
  render(<OpsPayoutReviewPage />);
  await userEvent.click(await screen.findByRole("button", { name: "Release ₱36.00" }));
  const dialog = await screen.findByRole("alertdialog");
  const confirm = within(dialog).getByRole("button", { name: "Release payout" });

  refusal = { status: 409, error: "payout_held" };
  await userEvent.click(confirm);
  expect(await within(dialog).findByRole("alert")).toHaveTextContent(/hold|held|claim/i);
  expect(screen.queryByText("₱36.00 released to the supplier.")).toBeNull();

  refusal = null;
  await userEvent.click(confirm);
  expect(await screen.findByText("₱36.00 released to the supplier.")).toBeInTheDocument();
  expect(posts).toHaveLength(2);
});

it("keeps release disabled, and says why, while the client's receipt is still checked", async () => {
  order = counterPickupResponse({
    payments: {
      initial: { status: "pending_confirmation", amountMinor: 4_350 },
      final_online: { status: "not_required", amountMinor: 0 },
    },
  });
  render(<OpsPayoutReviewPage />);
  expect(await screen.findByRole("button", { name: "Release ₱36.00" })).toBeDisabled();
  expect(screen.getAllByText(/payment is not confirmed yet/).length).toBeGreaterThan(0);
});

it("does not tell the shop a pickup waits on proof or the complaint window", () => {
  const { rerender } = render(
    <MilestoneList order={counterPickup({ state: "production" })} />,
  );
  expect(screen.getByText("Not released yet")).toBeInTheDocument();
  rerender(<MilestoneList order={counterPickup()} />);
  expect(screen.getByText("Ready for Operations")).toBeInTheDocument();
});

it("does not list a ready pickup on the dispatch board or offer it a rider", async () => {
  order = counterPickupResponse({ state: "ready_for_dispatch" });
  render(<OpsDispatchPage />);
  expect(await screen.findByText("No orders in dispatch")).toBeInTheDocument();
  expect(screen.queryByText("No rider yet")).toBeNull();
  expect(screen.queryByRole("button", { name: "Assign rider" })).toBeNull();
});
