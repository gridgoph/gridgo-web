// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Order } from "@/lib/api/types";

const { listJobsMock, performanceMock, reviewsMock, access } = vi.hoisted(() => ({
  listJobsMock: vi.fn(),
  performanceMock: vi.fn(),
  reviewsMock: vi.fn(),
  access: { staff: false },
}));

vi.stubGlobal("React", React);

class FakePointerEvent extends MouseEvent {
  constructor(type: string, params: MouseEventInit = {}) {
    super(type, params);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

// The phone app invite has its own tests; these are about the figures.
vi.mock("@/components/pwa/PhoneApp", () => ({ PhoneAppInvite: () => null }));

vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>(
    "@/lib/api/client",
  );
  return { ...actual, listJobs: listJobsMock };
});
vi.mock("@/lib/api/supplier-record", () => ({
  getMyPerformance: performanceMock,
  getMyReviews: reviewsMock,
}));
vi.mock("@/lib/auth/shop-access", () => ({ useShopAccess: () => access }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));

import SupplierDashboardPage from "@/app/supplier/performance/page";

const REVIEWS = {
  summary: { count: 23, overall: 4.8, quality: 4.8, speed: 4.7, value: 4.9, onTime: null, reviewsUntilMatching: 0 },
  ranking: { position: 6, of: 41, byCategory: [] },
  reviews: [],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-21T10:00:00+08:00"));
  access.staff = false;
  listJobsMock.mockReset();
  performanceMock.mockReset().mockResolvedValue({
    performance: {
      expressAcceptance: { windowDays: 30, offered: 50, accepted: 49, declined: 1, timedOut: 0, rate: 0.98 },
    },
  });
  reviewsMock.mockReset().mockResolvedValue(REVIEWS);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

/** The figure's big number and the line under it, by its label. */
async function figure(label: string): Promise<{ value: string; hint: string }> {
  const card = await screen.findByTestId(`how-${label.toLowerCase().replace(/\s+/g, "-")}`);
  const [value, , hint] = Array.from(card.querySelectorAll("p")).map((p) => p.textContent ?? "");
  return { value: value.replace(`${label}: `, ""), hint };
}

describe("How the shop is doing", () => {
  it("counts the jobs still on the board, not what they pay", async () => {
    listJobsMock.mockResolvedValue([
      job({ id: "a", state: "production", title: "Open", supplierSubtotalMinor: 400_000 }),
      job({ id: "b", state: "ready_for_dispatch", title: "Ready", supplierSubtotalMinor: 100_000 }),
      job({ id: "c", state: "completed", title: "Closed", supplierSubtotalMinor: 900_000 }),
    ]);
    render(<SupplierDashboardPage />);
    await waitFor(async () => expect((await figure("On the board")).value).toBe("2"));
    expect(await figure("On the board")).toEqual({ value: "2", hint: "2 jobs not yet done" });
  });

  it("shows GRIDGO's Express accept rate, and not-known on an older API", async () => {
    listJobsMock.mockResolvedValue([]);
    render(<SupplierDashboardPage />);
    expect(await figure("Express accepted in time")).toEqual({
      value: "98%",
      hint: "49 of 50 offers, last 30 days",
    });
    cleanup();
    performanceMock.mockResolvedValue({ performance: { onTime: { completed: 0, onTime: 0, late: 0, rate: null } } });
    render(<SupplierDashboardPage />);
    expect(await figure("Express accepted in time")).toEqual({
      value: "—",
      hint: "GRIDGO has not sent this figure yet",
    });
  });

  it("scores ready on time against the shop's ready-by and says how many it saw", async () => {
    listJobsMock.mockResolvedValue([
      job({
        id: "a",
        state: "delivered",
        title: "Early",
        readyBy: "2026-10-05T12:00:00.000Z",
        readyAt: "2026-10-05T09:00:00.000Z",
      }),
      job({
        id: "b",
        state: "delivered",
        title: "Late",
        readyBy: "2026-10-05T12:00:00.000Z",
        readyAt: "2026-10-06T09:00:00.000Z",
      }),
    ]);
    render(<SupplierDashboardPage />);
    expect(await figure("Ready on time")).toEqual({ value: "50%", hint: "1 of 2 met your ready-by" });
  });

  it("says on time is unmeasured rather than showing a misleading zero", async () => {
    listJobsMock.mockResolvedValue([job({ id: "a", state: "production", title: "Under way" })]);
    render(<SupplierDashboardPage />);
    expect(await figure("Ready on time")).toEqual({
      value: "—",
      hint: "No finished job has a ready-by yet",
    });
  });

  it("gives the Owner the rating with the shop's rank", async () => {
    listJobsMock.mockResolvedValue([]);
    render(<SupplierDashboardPage />);
    expect(await figure("Client rating")).toEqual({
      value: "4.8",
      hint: "From 23 reviews, rank #6 of 41",
    });
  });

  it("never shows the rank to Staff or a Manager", async () => {
    access.staff = true;
    listJobsMock.mockResolvedValue([]);
    render(<SupplierDashboardPage />);
    expect(await figure("Client rating")).toEqual({ value: "4.8", hint: "From 23 reviews" });
    expect(screen.queryByText(/rank #/)).not.toBeInTheDocument();
  });

  it("draws eight weeks, marks the best one and says it is work, not money sent", async () => {
    listJobsMock.mockResolvedValue([
      job({ id: "a", state: "completed", title: "Big week", supplierSubtotalMinor: 1_290_000, readyAt: "2026-10-13T03:00:00.000Z" }),
      job({ id: "b", state: "completed", title: "This week", supplierSubtotalMinor: 460_000, readyAt: "2026-10-20T03:00:00.000Z" }),
    ]);
    render(<SupplierDashboardPage />);
    const bars = await screen.findAllByTestId("week-bar");
    expect(bars).toHaveLength(8);
    const best = bars.find((bar) => bar.dataset.best);
    expect(best).toBeDefined();
    expect(best).toHaveTextContent(/Week of (12 Oct|Oct 12) \(best week\): ₱12,900\.00, 1 job/);
    expect(best).toHaveTextContent("₱12.9k");
    expect(bars[7]).toHaveAttribute("data-current", "true");
    expect(bars[7]).toHaveTextContent("₱4.6k");
    expect(screen.getByTestId("best-week")).toHaveTextContent(
      /Best week: (12 October|October 12), ₱12,900\.00\./,
    );
    expect(screen.getByTestId("best-week")).toHaveTextContent(/work finished, not money sent/);
  });

  it("invites the first finished job instead of drawing empty bars", async () => {
    listJobsMock.mockResolvedValue([job({ id: "a", state: "production", title: "Under way" })]);
    render(<SupplierDashboardPage />);
    expect(
      await screen.findByText(/Your first finished job starts the chart/),
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId("week-bar")).toHaveLength(0);
  });

  it("keeps the page when the Express rate and reviews fail to load", async () => {
    performanceMock.mockRejectedValue(new Error("offline"));
    reviewsMock.mockRejectedValue(new Error("offline"));
    listJobsMock.mockResolvedValue([job({ id: "a", state: "production", title: "Under way" })]);
    render(<SupplierDashboardPage />);
    expect(await figure("On the board")).toEqual({ value: "1", hint: "1 job not yet done" });
    expect((await figure("Express accepted in time")).value).toBe("—");
    expect(await figure("Client rating")).toEqual({ value: "—", hint: "Reviews did not load" });
  });

  it("explains a refused page instead of drawing empty figures", async () => {
    const { ApiError } = await vi.importActual<typeof import("@/lib/api/client")>(
      "@/lib/api/client",
    );
    listJobsMock.mockRejectedValue(new ApiError(403, { error: "forbidden" }));
    render(<SupplierDashboardPage />);
    expect(await screen.findByText(/only for shop accounts/i)).toBeInTheDocument();
  });
});
