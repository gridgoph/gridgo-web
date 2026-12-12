// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { ShopKnock, ShopSummary, InvalidatePing } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { KnockPanel } from "../KnockPanel";
import { JobKnocks, jobFacts } from "../KnockCards";

vi.stubGlobal("React", React);
const mocks = vi.hoisted(() => ({
  listShopKnocks: vi.fn(),
  getShopKnock: vi.fn(),
  acceptShopKnock: vi.fn(),
  declineShopKnock: vi.fn(),
  replace: vi.fn(),
  getMyShopTeam: vi.fn(),
  subscribe: vi.fn(),
}));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  ...mocks,
}));
vi.mock("@/lib/api/shop-team", () => ({ getMyShopTeam: mocks.getMyShopTeam }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/lib/live/LiveProvider", () => ({
  useLiveOptional: () => ({ notifications: [], live: true, subscribe: mocks.subscribe }),
}));

const request = (patch: Partial<ShopKnock> = {}): ShopKnock => ({
  id: "knk_1",
  status: "waiting",
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 600000).toISOString(),
  needed: "now",
  listPriceMinor: 8000,
  distanceMeters: 800,
  answeredAt: null,
  job: {
    productType: "plans",
    fulfillmentMode: "pickup",
    items: [{ paper: "a1", quantity: 2, planType: "whiteprint", colour: "bw" }],
  },
  ...patch,
});
const panel = <KnockPanel id="knk_1" />;
const yes = () => screen.findByRole("button", { name: /Yes, I'll take it/ });
beforeEach(() => {
  mocks.getShopKnock.mockResolvedValue({ knock: request() });
  mocks.listShopKnocks.mockResolvedValue({ count: 1, knocks: [request()] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("Closed shop knocks", () => {
  it.each(["owner", "manager", "staff"] as const)(
    "shows only the job and list price to %s and opens the normal Express job on Yes",
    async (role) => {
      const shop: ShopSummary = { id: "shop", role, name: "Shop", status: "active" };
      mocks.getMyShopTeam.mockResolvedValue({
        members: [{ userId: "account", status: "active", jobAlerts: true }],
      });
      mocks.getShopKnock.mockResolvedValue({
        knock: {
          ...request(),
          clientName: "Private",
          phone: "Private",
          address: "Private",
          fileName: "Private",
        },
      });
      mocks.acceptShopKnock.mockResolvedValue({ orderId: "ord/a" });
      render(
        <ShopAccessProvider shop={shop} accountId="account">
          {panel}
        </ShopAccessProvider>,
      );
      const button = await yes();
      for (const label of [
        "Plans · Whiteprint",
        "A1 · 2 sheets",
        "Pick up at your shop",
        "Now",
        "₱80.00",
      ])
        expect(screen.getByText(label)).toBeVisible();
      expect(screen.queryByText(/Private/)).toBeNull();
      expect(screen.getByRole("timer")).toHaveAccessibleName("10 minutes left to answer");
      fireEvent.click(button);
      fireEvent.click(button);
      await waitFor(() =>
        expect(mocks.replace).toHaveBeenCalledWith("/supplier/jobs/ord%2Fa"),
      );
      expect(mocks.acceptShopKnock).toHaveBeenCalledExactlyOnceWith("knk_1");
      expect(mocks.declineShopKnock).not.toHaveBeenCalled();
    },
  );
  it.each([true, false])(
    "hides muted workers' requests (shared PC %s)",
    async (shared) => {
      mocks.getMyShopTeam.mockResolvedValue({
        members: [{ userId: "account", status: "active", jobAlerts: shared }],
        pinStaff: [{ id: "p", jobAlerts: false, status: "active" }],
      });
      render(
        <ShopAccessProvider
          accountId="account"
          shop={{
            id: "s",
            role: "staff",
            status: "active",
            name: "Shop",
            worker: shared
              ? { pinStaffId: "p", name: "Staff", role: "staff" }
              : undefined,
          }}
        >
          {panel}
        </ShopAccessProvider>,
      );
      expect(await screen.findByText(/no longer available/)).toBeVisible();
      expect(screen.queryByText(/₱/)).toBeNull();
    },
  );
  it("keeps each size paired with its colour for delivery", () => {
    expect(
      jobFacts(
        request({
          job: {
            productType: "documents",
            fulfillmentMode: "delivery",
            items: [
              { paper: "short", quantity: 1, colour: "bw" },
              { paper: "a4", quantity: 8, colour: "colour" },
            ],
          },
        }),
      ),
    ).toEqual({
      product: "Documents",
      sizes: ["B&W · Short · 1 page", "Colour · A4 · 8 pages"],
      method: "Delivery",
    });
  });
  it("says Not today once and removes both actions", async () => {
    mocks.declineShopKnock.mockResolvedValue({ knock: request({ status: "declined" }) });
    render(panel);
    fireEvent.click(await screen.findByText("Not today"));
    expect(await screen.findByText(/client knows/)).toBeVisible();
    expect(mocks.declineShopKnock).toHaveBeenCalledExactlyOnceWith("knk_1");
    expect(mocks.acceptShopKnock).not.toHaveBeenCalled();
    expect(screen.queryByText("Not today")).toBeNull();
  });
  it.each([
    ["accepted", "Someone on your team already answered."],
    ["declined", "Someone on your team already answered."],
    ["expired", "Time to answer ran out."],
    ["withdrawn", "This client found another shop"],
  ] as const)("shows a closed %s knock without answers", async (status, text) => {
    mocks.getShopKnock.mockResolvedValue({ knock: request({ status }) });
    render(panel);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(text));
    expect(screen.queryByText("Not today")).toBeNull();
  });
  it.each([
    ["knock_already_answered", /team already answered/],
    ["knock_expired", /Time to answer ran out/],
    ["knock_withdrawn", /This client found another shop/],
    ["knock_price_changed", /confirm your list price/],
    ["express_shop_unavailable", /can’t take this Express job/],
    ["shop_new_jobs_paused", /New jobs are paused/],
    ["knock_unavailable", /no longer available/],
  ] as const)("handles %s on Yes", async (code, copy) => {
    mocks.acceptShopKnock.mockRejectedValue(
      new ApiError(409, { error: code, orderId: "o1" }),
    );
    render(panel);
    fireEvent.click(await yes());
    expect(await screen.findByText(copy)).toBeVisible();
    expect(mocks.replace).not.toHaveBeenCalled();
    if (code === "knock_already_answered")
      expect(screen.getByText("Open the job")).toHaveAttribute(
        "href",
        "/supplier/jobs/o1",
      );
  });
  it("recovers from offline reads and checks the answer after a lost response", async () => {
    mocks.getShopKnock.mockRejectedValueOnce(new Error("offline"));
    mocks.acceptShopKnock.mockRejectedValueOnce(new Error("offline"));
    render(panel);
    fireEvent.click(await screen.findByText("Try again"));
    fireEvent.click(await yes());
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your connection");
    mocks.getShopKnock.mockResolvedValue({
      knock: request({ status: "accepted", orderId: "o" }),
    });
    fireEvent.click(screen.getByText("Reload"));
    expect(await screen.findByText("Open the job")).toBeVisible();
    expect(mocks.acceptShopKnock).toHaveBeenCalledTimes(1);
  });
  it("expires locally and never polls", async () => {
    vi.useFakeTimers();
    mocks.getShopKnock.mockResolvedValue({ knock: request() });
    await act(async () => {
      render(panel);
    });
    for (let minute = 0; minute < 10; minute++) {
      await act(() => vi.advanceTimersByTimeAsync(60000));
    }
    expect(screen.getByText(/Time to answer ran out/)).toBeVisible();
    expect(mocks.getShopKnock).toHaveBeenCalledTimes(1);
  });
  it("hides older servers and refreshes after the settings and notifications events", async () => {
    vi.useFakeTimers();
    mocks.listShopKnocks.mockRejectedValueOnce(new ApiError(404, { error: "not_found" }));
    let ping: (value: InvalidatePing) => void;
    mocks.subscribe.mockImplementation((fn) => {
      ping = fn;
      return () => {};
    });
    const { container } = render(<JobKnocks />);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(container).toBeEmptyDOMElement();
    await act(async () => {
      ping({ resource: "settings" } as InvalidatePing);
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(screen.getByText("See the job")).toHaveAttribute(
      "href",
      "/supplier/jobs/knocks/knk_1",
    );
    mocks.listShopKnocks.mockResolvedValue({ count: 0, knocks: [] });
    await act(async () => {
      ping({ resource: "notifications" } as InvalidatePing);
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(container).toBeEmptyDOMElement();
  });
});
