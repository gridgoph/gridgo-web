// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShopSummary } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { boardFixtures } from "@/test/board-fixtures";

vi.stubGlobal("React", React);
class FakePointerEvent extends MouseEvent {}
vi.stubGlobal("PointerEvent", FakePointerEvent);

const m = vi.hoisted(() => ({
  listJobs: vi.fn(),
  openTicket: vi.fn(),
  replace: vi.fn(),
  search: "",
}));

vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  listShopKnocks: async () => ({ count: 0, knocks: [] }),
  listJobs: m.listJobs,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/supplier/jobs",
  useRouter: () => ({ replace: m.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(m.search),
}));
vi.mock("@/app/supplier/_components/ticket/TicketDrawer", () => ({
  useTicketDrawer: () => ({ openTicket: m.openTicket, closeTicket: vi.fn(), openId: null }),
}));

const { default: SupplierJobsPage } = await import("@/app/supplier/jobs/page");

const STAFF = { id: "shop_1", name: "Sample shop", role: "staff" } as unknown as ShopSummary;
const MANAGER = { id: "shop_1", name: "Sample shop", role: "manager" } as unknown as ShopSummary;

function renderPage(shop: ShopSummary | null = null) {
  return render(
    <ShopAccessProvider shop={shop}>
      <SupplierJobsPage />
    </ShopAccessProvider>,
  );
}

function chip(name: RegExp) {
  return within(screen.getByRole("group", { name: "Show jobs" })).getByRole("button", {
    name,
  });
}

beforeEach(() => {
  m.search = "";
  m.listJobs.mockResolvedValue(boardFixtures(new Date()));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("All jobs", () => {
  it("draws the seven chips with their counts, All chosen", async () => {
    renderPage();
    await screen.findByRole("table");
    const group = screen.getByRole("group", { name: "Show jobs" });
    const names = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent?.replace(/,.*$/, ""));
    expect(names).toEqual([
      "All12",
      expect.stringMatching(/^Needs you\d+$/),
      "Express4",
      "Regular6",
      "Big orders2",
      "Cash on counter2",
      "Done2",
    ]);
    expect(chip(/^Done/)).toHaveAccessibleName(/Done\s*, 2 jobs/);
    expect(chip(/^All/)).toHaveAttribute("aria-pressed", "true");
    expect(chip(/^Express/)).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the chosen chip in the address, with the search", async () => {
    m.search = "q=flyers";
    renderPage();
    await screen.findByRole("table");
    await userEvent.click(chip(/^Cash on counter/));
    expect(m.replace).toHaveBeenCalledWith("/supplier/jobs?q=flyers&show=cash", {
      scroll: false,
    });
  });

  it("shows only the chip's jobs when the address names one", async () => {
    m.search = "show=express";
    renderPage();
    const table = await screen.findByRole("table");
    expect(chip(/^Express/)).toHaveAttribute("aria-pressed", "true");
    // Header plus the four Express jobs.
    expect(within(table).getAllByRole("row")).toHaveLength(5);
    expect(within(table).queryByText(/Event lanyards/)).toBeNull();
  });

  it("drops the Big orders chip when the shop has none", async () => {
    m.listJobs.mockResolvedValue(boardFixtures(new Date()).filter((job) => !job.bigOrder));
    renderPage();
    await screen.findByRole("table");
    expect(
      within(screen.getByRole("group", { name: "Show jobs" })).queryByRole("button", {
        name: /^Big orders/,
      }),
    ).toBeNull();
  });

  it("lays out the prototype's columns, with You earn for the Owner", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.replace(/sort by this column/i, "").trim());
    expect(headers).toEqual([
      "Ticket",
      "Order",
      "Paid by",
      "Lane",
      "Ready by",
      "You earn",
      "Next step",
    ]);
    expect(table).toHaveTextContent("₱");
  });

  it.each([
    ["Staff", STAFF],
    ["a Manager", MANAGER],
  ])("never shows %s the You earn column or any money", async (_who, shop) => {
    renderPage(shop);
    const table = await screen.findByRole("table");
    expect(within(table).queryByRole("columnheader", { name: /You earn/ })).toBeNull();
    expect(table).not.toHaveTextContent("₱");
    expect(document.body).not.toHaveTextContent("₱");
  });

  it("opens a row in the ticket drawer", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const title = within(table)
      .getAllByRole("link", { name: /Event lanyards/ })
      .find((link) => link.closest("tr"))!;
    expect(title).toHaveAttribute("href", "/supplier/jobs/ord_91d0c3e7b544");
    await userEvent.click(within(title.closest("tr")!).getByTestId("row-lane"));
    expect(m.openTicket).toHaveBeenCalledWith("ord_91d0c3e7b544", {
      onChange: expect.any(Function),
    });
  });

  it("draws each job as a small ticket card for a phone", async () => {
    renderPage();
    await screen.findByRole("table");
    const cards = screen.getAllByTestId("job-card");
    expect(cards).toHaveLength(12);
    const lanyards = cards.find((card) => card.textContent?.includes("Event lanyards"))!;
    expect(lanyards).toHaveTextContent("Big order");
    expect(lanyards).toHaveTextContent("₱16,500.00");
    await userEvent.click(within(lanyards).getByText(/Ready by/));
    expect(m.openTicket).toHaveBeenCalledWith("ord_91d0c3e7b544", {
      onChange: expect.any(Function),
    });
  });

  it("tints the shop's move yellow, and words a New offer's step as its clock", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const row = within(table)
      .getAllByRole("link", { name: /thesis copies/ })
      .find((link) => link.closest("tr"))!
      .closest("tr")!;
    const lane = within(row).getByTestId("row-lane");
    expect(lane).toHaveAttribute("data-your-move", "true");
    expect(lane.className).toContain("bg-action-yellow/30");
    expect(lane.className).not.toContain("bg-primary");
    expect(within(row).getByTestId("row-clock")).toHaveTextContent(/^Answer in \d+ min$/);
  });

  it("drops the order caption once a header sort replaces it", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    expect(screen.getByText("Newest update first")).toBeInTheDocument();
    await userEvent.click(within(table).getByRole("button", { name: /Ready by/ }));
    expect(screen.queryByText("Newest update first")).toBeNull();
  });

  it("does not open a row when the reader is selecting text in it", async () => {
    renderPage();
    const table = await screen.findByRole("table");
    const lane = within(table).getAllByTestId("row-lane")[0]!;
    const selection = vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "E1A2",
    } as unknown as Selection);
    await userEvent.click(lane);
    expect(m.openTicket).not.toHaveBeenCalled();
    selection.mockRestore();
  });

  it("offers All again when a chip holds nothing", async () => {
    m.search = "show=big";
    m.listJobs.mockResolvedValue(boardFixtures(new Date()).filter((job) => !job.bigOrder));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Show all jobs" }));
    expect(m.replace).toHaveBeenCalledWith("/supplier/jobs", { scroll: false });
  });
});
