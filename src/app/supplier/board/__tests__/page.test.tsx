// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShopSummary } from "@/lib/api/types";
import { BOARD_FIXTURE_LANES, boardFixtures } from "@/test/board-fixtures";

vi.stubGlobal("React", React);

class FakePointerEvent extends MouseEvent {
  constructor(type: string, params: MouseEventInit = {}) {
    super(type, params);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

const { listJobsMock, liveReloadMock, nav } = vi.hoisted(() => ({
  listJobsMock: vi.fn(),
  liveReloadMock: vi.fn(),
  nav: { search: "", replace: vi.fn() },
}));

vi.mock("@/lib/api/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, listJobs: listJobsMock, listShopKnocks: async () => ({ count: 0, knocks: [] }) };
});

vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (resource: string, load: () => void) => liveReloadMock(resource, load),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/supplier/board",
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    children,
    ...rest
  }: {
    href: string;
    prefetch?: boolean;
    children: React.ReactNode;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} data-prefetch={prefetch} {...rest}>
      {children}
    </a>
  ),
}));

import SupplierBoardPage from "@/app/supplier/board/page";
import { ShopAccessProvider } from "@/lib/auth/shop-access";

const NOW = new Date();

beforeEach(() => {
  nav.search = "";
  listJobsMock.mockResolvedValue(boardFixtures(NOW));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage(shop: ShopSummary | null = null) {
  return render(
    <ShopAccessProvider shop={shop}>
      <SupplierBoardPage />
    </ShopAccessProvider>,
  );
}

async function boardTickets(): Promise<string[]> {
  await screen.findAllByTestId("board-ticket");
  return screen
    .getAllByTestId("board-ticket")
    .map((ticket) => ticket.getAttribute("data-order-id") ?? "");
}

const STAFF = {
  id: "shop_1",
  name: "Sample shop",
  role: "staff",
} as unknown as ShopSummary;
const MANAGER = {
  id: "shop_1",
  name: "Sample shop",
  role: "manager",
} as unknown as ShopSummary;

describe("the Board page", () => {
  it("draws every open job as a ticket and reloads on live job updates", async () => {
    renderPage();
    const ids = await boardTickets();
    expect(ids.sort()).toEqual(Object.values(BOARD_FIXTURE_LANES).flat().sort());
    expect(liveReloadMock).toHaveBeenCalledWith("jobs", expect.any(Function));
    // The cancelled job is not on the board, and the page says where it went.
    expect(screen.getByRole("link", { name: "All jobs" })).toHaveAttribute(
      "href",
      "/supplier/jobs",
    );

    const reload = liveReloadMock.mock.calls.at(-1)![1] as () => Promise<void>;
    listJobsMock.mockResolvedValueOnce(boardFixtures(NOW).slice(0, 1));
    await reload();
    await waitFor(() => expect(screen.getAllByTestId("board-ticket")).toHaveLength(1));
  });

  it("filters the tickets to what was typed in Find a job", async () => {
    nav.search = "q=tarpaulin";
    renderPage();
    expect(await boardTickets()).toEqual(["ord_c6a4e2d0f981"]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1 of 11 tickets match “tarpaulin”.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(nav.replace).toHaveBeenCalledWith("/supplier/board", { scroll: false });
  });

  it("matches a reference read out without dashes", async () => {
    nav.search = "q=e1a2b3c4";
    renderPage();
    expect(await boardTickets()).toEqual(["ord_e1a2b3c4d5e6"]);
  });

  it("writes the phone search into the address", async () => {
    renderPage();
    await boardTickets();
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Find a job on the Board" }),
      "f",
    );
    expect(nav.replace).toHaveBeenLastCalledWith("/supplier/board?q=f", {
      scroll: false,
    });
  });

  it("switches to the jobs table, which keeps the jobs off the board", async () => {
    renderPage();
    await boardTickets();
    await userEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(nav.replace).toHaveBeenCalledWith("/supplier/board?view=table", {
      scroll: false,
    });

    cleanup();
    nav.search = "view=table";
    renderPage();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(13);
    expect(within(table).getByText(/Brochures, tri-fold/)).toBeInTheDocument();
    expect(
      within(table).getByRole("columnheader", { name: /You earn/ }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("shop-board")).toBeNull();
    // The Board's own search narrows the table; it has no second search box.
    expect(screen.queryByPlaceholderText("Search jobs, sizes, materials…")).toBeNull();
  });

  it("shows the Owner what each job pays", async () => {
    renderPage();
    await boardTickets();
    expect(screen.getAllByTestId("ticket-earnings").length).toBeGreaterThan(0);
  });

  it.each([
    ["Staff", STAFF],
    ["a Manager", MANAGER],
  ])("never shows %s any money, on the board or in the table", async (_who, shop) => {
    renderPage(shop);
    await boardTickets();
    expect(screen.queryByTestId("ticket-earnings")).toBeNull();
    expect(screen.getByTestId("shop-board")).not.toHaveTextContent("₱");

    cleanup();
    nav.search = "view=table";
    renderPage(shop);
    const table = await screen.findByRole("table");
    expect(within(table).queryByRole("columnheader", { name: /You earn/ })).toBeNull();
    expect(table).not.toHaveTextContent("₱");
  });

  it("draws empty lanes when the shop has no jobs yet", async () => {
    listJobsMock.mockResolvedValue([]);
    renderPage();
    await waitFor(() => expect(screen.getAllByText("Nothing here")).toHaveLength(5));
    expect(
      screen.getByText("No jobs yet. A new job from GRIDGO lands in New."),
    ).toBeInTheDocument();
  });

  it("offers a retry when the jobs cannot load", async () => {
    listJobsMock.mockRejectedValue(new Error("offline"));
    renderPage();
    expect(await screen.findByText(/Could not load your jobs/)).toBeInTheDocument();
    listJobsMock.mockResolvedValue(boardFixtures(NOW));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await boardTickets()).toHaveLength(11);
  });
});
