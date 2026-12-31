// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Order } from "@/lib/api/types";

const { listJobsMock } = vi.hoisted(() => ({ listJobsMock: vi.fn() }));

vi.stubGlobal("React", React);

class FakePointerEvent extends MouseEvent {
  constructor(type: string, params: MouseEventInit = {}) {
    super(type, params);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>(
    "@/lib/api/client",
  );
  return {
    ...actual,
    listJobs: listJobsMock,
    listShopKnocks: async () => ({ count: 0, knocks: [] }),
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/supplier/jobs",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import SupplierJobsPage from "@/app/supplier/jobs/page";
import { ShopAccessProvider } from "@/lib/auth/shop-access";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function job(partial: Partial<Order> & Pick<Order, "id" | "state" | "title">): Order {
  return {
    clientId: "c1",
    supplierId: "user_supplier",
    riderId: null,
    deadline: null,
    address: "Somewhere",
    deliveryFeeMinor: 0,
    totalMinor: 0,
    paymentMethod: null,
    paymentStatus: "unpaid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    timeline: [],
    ...partial,
  } as Order;
}

/** Row order as rendered in the desktop table body. */
async function renderedJobOrder(): Promise<string[]> {
  const table = await screen.findByRole("table");
  const rows = within(table).getAllByRole("row").slice(1); // drop the header
  return rows
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent ?? "")
    .map((text) => text.trim());
}

describe("SupplierJobsPage", () => {
  it("opens sorted by last update, newest first — not by deadline", async () => {
    listJobsMock.mockResolvedValue([
      job({
        id: "stale-but-urgent",
        state: "production",
        title: "Urgent but quiet",
        deadline: "2026-08-02T00:00:00.000Z",
        updatedAt: "2026-08-01T00:00:00.000Z",
      }),
      job({
        id: "just-moved",
        state: "needs_qa",
        title: "Just moved",
        deadline: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-08-20T00:00:00.000Z",
      }),
      job({
        id: "middle",
        state: "production",
        title: "Middle",
        deadline: "2026-09-01T00:00:00.000Z",
        updatedAt: "2026-08-10T00:00:00.000Z",
      }),
    ]);

    render(<SupplierJobsPage />);

    await waitFor(async () => {
      const order = await renderedJobOrder();
      expect(order[0]).toContain("Just moved");
    });

    const order = await renderedJobOrder();
    expect(order[0]).toContain("Just moved");
    expect(order[1]).toContain("Middle");
    expect(order[2]).toContain("Urgent but quiet");
  });

  it("says the rows come newest update first", async () => {
    listJobsMock.mockResolvedValue([job({ id: "o1", state: "production", title: "A" })]);
    render(<SupplierJobsPage />);
    await screen.findByRole("table");
    expect(screen.getByText("Newest update first")).toBeInTheDocument();
  });

  it("counts what needs the shop's action on the Needs you chip", async () => {
    listJobsMock.mockResolvedValue([
      job({ id: "o1", state: "supplier_assigned", title: "Needs a decision" }),
      job({
        id: "o2",
        state: "delivered",
        title: "Nothing owed",
        supplierSubtotalMinor: 250_000,
      }),
    ]);

    render(<SupplierJobsPage />);

    await screen.findByRole("table");
    const chips = screen.getByRole("group", { name: "Show jobs" });
    const needs = within(chips).getByRole("button", { name: /^Needs you/ });
    expect(needs).toHaveTextContent("Needs you1");
    await userEvent.click(needs);
    // The page keeps the chip in the address; the router is mocked here.
    expect(within(chips).getByRole("button", { name: /^All/ })).toHaveTextContent("All2");
  });

  it("shows the shop's ready-by and never a client promise", async () => {
    // A shop's `promisedDate` is its own ready-by; GRIDGO withholds the client's promise.
    listJobsMock.mockResolvedValue([
      job({
        id: "o1",
        state: "production",
        title: "Thesis reprint",
        readyBy: "2026-08-03T01:00:00.000Z",
        promisedDate: "2026-08-03T01:00:00.000Z",
      }),
    ]);

    render(<SupplierJobsPage />);

    const table = await screen.findByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim());
    expect(headers.some((text) => /Ready by/.test(text ?? ""))).toBe(true);
    expect(headers.some((text) => /promise/i.test(text ?? ""))).toBe(false);
    expect(screen.queryByText(/Client promise/)).not.toBeInTheDocument();
  });

  it("explains a refused inbox rather than rendering an empty table", async () => {
    const { ApiError } = await vi.importActual<typeof import("@/lib/api/client")>(
      "@/lib/api/client",
    );
    listJobsMock.mockRejectedValue(new ApiError(403, { error: "forbidden" }));

    render(<SupplierJobsPage />);

    expect(
      await screen.findByText(/only available to supplier accounts/i),
    ).toBeInTheDocument();
  });
});

describe("SupplierJobsPage for shop Staff", () => {
  it("never shows what a job pays", async () => {
    // A Staff order arrives with its money stripped by the API.
    listJobsMock.mockResolvedValue([
      job({ id: "ord_staff", state: "in_production", title: "Flyers A5" }),
    ]);
    render(
      <ShopAccessProvider
        shop={{ id: "user_owner", name: "Blueprint Print Co.", role: "staff", status: "active" }}
      >
        <SupplierJobsPage />
      </ShopAccessProvider>,
    );
    const table = await screen.findByRole("table");
    expect(within(table).getAllByText("Flyers A5")[0]).toBeVisible();
    expect(within(table).queryByText("You earn")).not.toBeInTheDocument();
    expect(screen.queryByText(/₱/)).not.toBeInTheDocument();
  });

  it("keeps pay on the Owner's board", async () => {
    listJobsMock.mockResolvedValue([
      job({ id: "ord_owner", state: "in_production", title: "Flyers A5", supplierPriceMinor: 50000 }),
    ]);
    render(<SupplierJobsPage />);
    const table = await screen.findByRole("table");
    expect(within(table).getByText("You earn")).toBeVisible();
    expect(within(table).getByText("₱500.00")).toBeVisible();
  });
});
