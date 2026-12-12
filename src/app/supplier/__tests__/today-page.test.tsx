// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Order, ShopSummary } from "@/lib/api/types";
import type { ShopTeam } from "@/lib/api/shop-team";
import type { ShopMoneyRead } from "@/lib/supplier-money";
import { boardFixtures } from "@/test/board-fixtures";
import { ApiError } from "@/lib/api/client";

vi.stubGlobal("React", React);

const api = vi.hoisted(() => ({
  listShopKnocks: vi.fn(),
  listJobs: vi.fn(),
  getSupplierReadiness: vi.fn(),
  getMyShopMoney: vi.fn(),
  getShopMoneySchedule: vi.fn(),
  getMySupplierVerification: vi.fn(),
  getMyShopTeam: vi.fn(),
}));

vi.mock("@/lib/api/client", async (original) => {
  const actual = await original<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    listShopKnocks: api.listShopKnocks,
    listJobs: api.listJobs,
    getSupplierReadiness: api.getSupplierReadiness,
    getMyShopMoney: api.getMyShopMoney,
    getShopMoneySchedule: api.getShopMoneySchedule,
    getMySupplierVerification: api.getMySupplierVerification,
  };
});
vi.mock("@/lib/api/shop-team", async (original) => ({
  ...(await original<typeof import("@/lib/api/shop-team")>()),
  getMyShopTeam: api.getMyShopTeam,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => undefined }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({ user: { name: "Shop Owner" } }) }));
vi.mock("@/components/pwa/PhoneApp", () => ({ PhoneAppInvite: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/supplier/dashboard",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: { href: string; children: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import SupplierTodayPage from "@/app/supplier/dashboard/page";
import { ShopAccessProvider } from "@/lib/auth/shop-access";

const MONEY: ShopMoneyRead = {
  balances: {
    owedMinor: 90_000,
    owingMinor: 2_400,
    netMinor: 87_600,
    paidMinor: 0,
    overdue: false,
    paused: false,
    nextPayoutAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  },
  jobs: [],
  history: [],
  earningsByDay: [],
  paymentMethods: {},
  payGridgo: null,
};

const TEAM: ShopTeam = {
  members: [
    { userId: "u_owner", name: "Rosa Owner", role: "owner", status: "active" },
    { userId: "u_jun", name: "Jun Staff", role: "staff", status: "active" },
  ] as ShopTeam["members"],
  invites: [],
  pinStaff: null,
  stats: {
    weekStartsAt: "2026-12-07T00:00:00Z",
    weekEndsAt: "2026-12-14T00:00:00Z",
    fastestThisWeek: null,
    mission: null,
    members: [
      { userId: "u_owner", name: "Rosa Owner", jobsThisWeek: 3, acceptedJobs: 3, averageAcceptSeconds: 20 },
      { userId: "u_jun", name: "Jun Staff", jobsThisWeek: 7, acceptedJobs: 6, averageAcceptSeconds: 15 },
    ],
  },
  settings: null,
};

/** The API strips the shop's price from Staff and Managers. */
function withoutMoney(jobs: Order[]): Order[] {
  return jobs.map((job) => {
    const copy = { ...job } as Partial<Order>;
    delete copy.supplierPriceMinor;
    delete copy.supplierSubtotalMinor;
    return copy as Order;
  });
}

function renderAs(role: ShopSummary["role"] | null) {
  const shop = role ? ({ id: "shop_1", name: "Sample Print Shop", role, status: "active" } as ShopSummary) : null;
  return render(
    <ShopAccessProvider shop={shop}>
      <SupplierTodayPage />
    </ShopAccessProvider>,
  );
}

beforeEach(() => {
  const now = new Date();
  api.listShopKnocks.mockResolvedValue({ count: 0, knocks: [] });
  api.listJobs.mockResolvedValue(boardFixtures(now));
  api.getSupplierReadiness.mockResolvedValue({ ready: true, operational: { ready: true, steps: [], listings: [] } });
  api.getMyShopMoney.mockResolvedValue(MONEY);
  api.getShopMoneySchedule.mockResolvedValue(null);
  api.getMySupplierVerification.mockResolvedValue({ verification: { verified: true }, files: [] });
  api.getMyShopTeam.mockResolvedValue(TEAM);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Today, one screen: the Owner", () => {
  it("counts a waiting knock as the first thing to do when there are no orders", async () => {
    api.listJobs.mockResolvedValue([]);
    api.listShopKnocks.mockResolvedValue({ count: 1, knocks: [{
      id: "k", status: "waiting", createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 300000).toISOString(),
      job: { productType: "documents", fulfillmentMode: "pickup", items: [{ paper: "a4", quantity: 2 }] },
    }] });
    renderAs(null);
    expect(await screen.findByText("1 thing to do")).toBeVisible();
    const first = within(screen.getByTestId("do-this-first"));
    expect(first.getByText("See the job")).toHaveAttribute("href", "/supplier/jobs/knocks/k");
    expect(first.getByRole("timer")).toHaveAccessibleName("5 minutes left to answer");
    expect(screen.queryByText(/Nothing waiting/)).toBeNull();
  });

  it("leads with the Express offer, with what it pays, its clock and Accept", async () => {
    renderAs(null);
    const first = await screen.findByTestId("do-this-first");
    expect(within(first).getByRole("heading", { level: 2 })).toHaveTextContent(
      "New job: Document printing, A4",
    );
    expect(first).toHaveTextContent("You get ₱75.00");
    expect(within(first).getByRole("timer")).toBeInTheDocument();
    expect(within(first).getByRole("button", { name: /Accept/ })).toHaveAttribute("aria-keyshortcuts", "A");
    expect(within(first).getByRole("button", { name: "See the job" })).toBeInTheDocument();
  });

  it("draws the five lanes of the small board with every ticket from the jobs list", async () => {
    renderAs(null);
    const board = await screen.findByTestId("today-board");
    for (const lane of ["new", "printing", "checks", "ready", "done"]) {
      expect(within(board).getByTestId(`today-lane-${lane}`)).toBeInTheDocument();
    }
    // Every fixture except the cancelled one is on the board.
    expect(within(board).getAllByTestId("mini-ticket")).toHaveLength(11);
    expect(within(board).getByRole("link", { name: "Full board" })).toHaveAttribute("href", "/supplier/board");
    // The shop's move reads in words, not only an edge.
    const moves = within(board)
      .getAllByTestId("mini-ticket")
      .filter((ticket) => ticket.getAttribute("data-your-move") === "true");
    expect(moves.length).toBeGreaterThan(0);
    expect(moves[0]).toHaveTextContent("Your move");
  });

  it("shows the money card from GRIDGO's own balance and cut-off", async () => {
    renderAs(null);
    const card = await screen.findByTestId("today-money");
    expect(await within(card).findByText("GRIDGO pays you")).toBeInTheDocument();
    expect(within(card).getByTestId("today-money-amount")).toHaveTextContent("₱876.00");
    expect(within(card).getByTestId("today-money-cashout")).toHaveTextContent(/^Cash-out (today|tomorrow), .* \(in 2 h 59 min\)\. Set by GRIDGO\.$/);
    expect(within(card).getByTestId("today-money-counter")).toHaveTextContent("GRIDGO fee to settle: ₱24.00.");
    expect(api.getMyShopMoney).toHaveBeenCalledWith("week");
  });

  it("shows the team's faces with this week's jobs, the most in the dark badge, and no chat", async () => {
    renderAs(null);
    const team = await screen.findByTestId("today-team");
    const faces = await within(team).findAllByTestId("team-face");
    expect(faces).toHaveLength(2);
    expect(within(team).getByText(/Jun Staff, 7 jobs this week, most this week/)).toBeInTheDocument();
    expect(within(team).queryByRole("textbox")).toBeNull();
    expect(within(team).queryByRole("button", { name: /send/i })).toBeNull();
  });

  it("keeps the sound switch", async () => {
    renderAs(null);
    const sound = await screen.findByTestId("today-sound");
    expect(within(sound).getByRole("switch", { name: "Sound for new jobs" })).toBeInTheDocument();
  });
});

describe("Today, one screen: Staff and Managers never see money", () => {
  for (const role of ["staff", "manager"] as const) {
    it(`a ${role} gets the work, the team and the sound, and no money anywhere`, async () => {
      api.listJobs.mockResolvedValue(withoutMoney(boardFixtures(new Date())));
      const { container } = renderAs(role);
      const first = await screen.findByTestId("do-this-first");
      expect(first).not.toHaveTextContent("You get");
      expect(await screen.findByTestId("today-board")).toBeInTheDocument();
      expect(await screen.findByTestId("today-team")).toBeInTheDocument();
      expect(screen.getByTestId("today-sound")).toBeInTheDocument();
      expect(screen.queryByTestId("today-money")).toBeNull();
      expect(container.textContent).not.toMatch(/₱/);
      expect(api.getMyShopMoney).not.toHaveBeenCalled();
      expect(api.getShopMoneySchedule).not.toHaveBeenCalled();
      expect(api.getSupplierReadiness).not.toHaveBeenCalled();
    });
  }
});

describe("Today when a read fails", () => {
  it("still shows the jobs when the shop's readiness answers 500, with no setup step and no error", async () => {
    api.getSupplierReadiness.mockRejectedValue(new ApiError(500, { error: "internal_error" }));
    renderAs("owner");
    expect(await screen.findByTestId("do-this-first")).toBeInTheDocument();
    expect(screen.getAllByTestId("mini-ticket")).toHaveLength(11);
    expect(await screen.findByTestId("today-money")).toBeInTheDocument();
    expect(api.getSupplierReadiness).toHaveBeenCalled();
    expect(screen.queryByTestId("today-setup")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Today fits one screen from 1024 px", () => {
  it("holds the page to the window under the shop header, and the lanes in one row", async () => {
    renderAs("owner");
    await screen.findByTestId("do-this-first");
    // 5.5rem is the supplier header (4rem) plus the main column's padding:
    // change AppShell and this together, or Today scrolls at 1280×768.
    expect(screen.getByTestId("today").className).toMatch(/lg:h-\[calc\(100dvh-5\.5rem\)\]/);
    expect(screen.getByTestId("today").className).toContain("lg:overflow-hidden");
    // Five lanes in one row that scrolls sideways when the column is too narrow.
    expect(screen.getByTestId("today-lanes").className).toContain("lg:grid-flow-col");
    expect(screen.getByTestId("today-lanes").className).toContain("lg:overflow-x-auto");
  });
});

describe("Today with an older API", () => {
  it("falls back to today's earned figure when GRIDGO has no shop money", async () => {
    api.getMyShopMoney.mockResolvedValue(null);
    renderAs(null);
    const card = await screen.findByTestId("today-money");
    expect(await within(card).findByText("You earned today")).toBeInTheDocument();
  });

  it("says plainly when nothing is the shop's move", async () => {
    api.listJobs.mockResolvedValue([]);
    renderAs(null);
    expect(await screen.findByText(/Nothing waiting on you right now/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "All done for now" })).toBeInTheDocument();
  });
});

describe("Today: the client on the way to the counter (QA W1)", () => {
  /** The mixed fixture without its Express offer, with the cash pickup's client on the way. */
  function clientOnTheWay(now: Date): Order[] {
    return boardFixtures(now)
      .filter((job) => job.id !== "ord_e1a2b3c4d5e6")
      .map((job) =>
        job.id === "ord_d2b9f6e0a347"
          ? ({
              ...job,
              expressOrder: {
                ...(job.expressOrder as Record<string, unknown>),
                pickupHandover: "on_my_way_pin",
                onMyWay: { at: now.toISOString(), updatedAt: now.toISOString(), clientLabel: "Ana R." },
                counterCollection: { amountMinor: 10_000 },
              },
            } as Order)
          : job,
      );
  }

  it.each(["owner", "manager", "staff"] as const)(
    "%s: leads with The client is coming and the hand-over, not the Regular offer",
    async (role) => {
      const now = new Date();
      const jobs = clientOnTheWay(now);
      api.listJobs.mockResolvedValue(role === "owner" ? jobs : withoutMoney(jobs));
      renderAs(role === "owner" ? null : role);
      const first = await screen.findByTestId("do-this-first");
      expect(first).toHaveAttribute("data-order-id", "ord_d2b9f6e0a347");
      expect(within(first).getByRole("heading", { level: 2 })).toHaveTextContent(
        "The client is coming: Document printing, colour",
      );
      expect(within(first).getByRole("button", { name: /Type code/ })).toBeInTheDocument();
    },
  );

  it("counts the hand-over in the things to do", async () => {
    const now = new Date();
    api.listJobs.mockResolvedValue(boardFixtures(now).filter((job) => job.id !== "ord_e1a2b3c4d5e6"));
    renderAs(null);
    const before = (await screen.findByRole("heading", { level: 2, name: /things? to do/ })).textContent;
    cleanup();
    api.listJobs.mockResolvedValue(clientOnTheWay(now));
    renderAs(null);
    const after = (await screen.findByRole("heading", { level: 2, name: /things? to do/ })).textContent;
    expect(Number.parseInt(after ?? "", 10)).toBe(Number.parseInt(before ?? "", 10) + 1);
  });
});


describe("Today: the same quantity words for every role (QA W4)", () => {
  /** As the API sends it to Staff and Managers: no price and no `unit`, the print lines kept. */
  function staffView(now: Date): Order[] {
    return withoutMoney(boardFixtures(now)).map((job) => {
      if (job.id !== "ord_a83e6b1f4c70") return job;
      const copy = {
        ...job,
        productionItems: [
          { id: "li_1", itemName: "Flyers, A5", quantity: 10, measurement: null, pricingUnit: "per_package", packageQty: 100 },
        ],
      } as Partial<Order>;
      delete copy.unit;
      return copy as Order;
    });
  }

  it.each(["staff", "manager"] as const)("a %s reads packs of 100, as the Owner does", async (role) => {
    api.listJobs.mockResolvedValue(staffView(new Date()));
    renderAs(role);
    await screen.findAllByTestId("mini-ticket");
    const ticket = screen
      .getAllByTestId("mini-ticket")
      .find((node) => node.getAttribute("data-order-id") === "ord_a83e6b1f4c70")!;
    expect(ticket).toHaveTextContent(/10\s*packs of 100/);
    expect(ticket).not.toHaveTextContent(/items/);
    expect(document.body.textContent).not.toMatch(/₱/);
  });
});
