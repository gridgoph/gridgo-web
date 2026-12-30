// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SupplierMyShopPage from "@/app/supplier/my-shop/page";
import { DesignPreview } from "@/lib/auth/design-preview";
import type { ShopRole } from "@/lib/api/types";

const access = vi.hoisted(() => ({ role: "owner" as string }));
const api = vi.hoisted(() => ({
  getMyShopStatus: vi.fn(),
  ownerShopCode: vi.fn(),
  updateMyShopStatus: vi.fn(),
  getMyPayoutAccount: vi.fn(),
  getSupplierProfile: vi.fn(),
  getShopMoneySchedule: vi.fn(),
  getMyShopTeam: vi.fn(),
  issueJoinQr: vi.fn(),
}));

vi.stubGlobal("React", React);
vi.mock("@/lib/api/shop-codes", () => ({ ownerShopCode: api.ownerShopCode }));
vi.mock("@/lib/api/shop-status", () => ({
  getMyShopStatus: api.getMyShopStatus,
  updateMyShopStatus: api.updateMyShopStatus,
}));
vi.mock("@/lib/api/shop-team", () => ({
  getMyShopTeam: api.getMyShopTeam,
  issueJoinQr: api.issueJoinQr,
  replaceShopInvite: vi.fn(),
}));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  getMyPayoutAccount: api.getMyPayoutAccount,
  getSupplierProfile: api.getSupplierProfile,
  getShopMoneySchedule: api.getShopMoneySchedule,
  getExpressSettings: vi.fn(),
}));
vi.mock("@/components/shop-verification/useShopVerification", () => ({
  useShopVerification: () => ({ state: { kind: "none" }, reload: vi.fn() }),
}));
vi.mock("@/app/supplier/_components/SupplierLegalGate", () => ({
  useSupplierLegal: () => ({ notices: [] }),
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => undefined }));
vi.mock("@/lib/auth/shop-access", async () => {
  const { shopCapabilities } = await import("@/lib/shop-team");
  return {
    useShopAccess: () => ({
      shop: { id: "shop_1", name: "Test Print Shop", role: access.role, status: "active" },
      staff: access.role !== "owner",
      manager: access.role === "manager",
      role: access.role,
      worker: null,
      can: shopCapabilities(access.role as ShopRole),
    }),
  };
});

const NOW = "2026-12-12T01:00:00.000Z";

beforeEach(async () => {
  const { normalizeMyShopStatus } = await import("@/lib/my-shop-status");
  access.role = "owner";
  api.getMyShopStatus.mockResolvedValue(
    normalizeMyShopStatus({
      version: 2,
      shopName: "Test Print Shop",
      hours: { isOpenNow: true, schedule: { week: [{ weekday: 1, opensMinute: 480, closesMinute: 1080 }] } },
      todayHours: [{ opensMinute: 480, closesMinute: 1080 }],
      isOpenNow: true,
      expressEnabled: true,
      nightJobs: "until_23",
      printerDemandPings: false,
      pausedUntil: null,
    }),
  );
  api.getMyPayoutAccount.mockResolvedValue({ provider: "bank", accountName: "Test", accountNumber: "0000004821", institution: "Test bank" });
  api.getSupplierProfile.mockResolvedValue({
    userId: "shop_1",
    shopName: "Test Print Shop",
    contactName: "Test Owner",
    phone: "+639170000123",
    email: null,
    shop: { lat: 7.07, lng: 125.6, label: "Test Street, Test City" },
    version: 1,
  });
  api.getShopMoneySchedule.mockResolvedValue({ payoutTime: "16:00" });
  api.getMyShopTeam.mockResolvedValue({
    members: [
      { userId: "u_owner", name: "Owner One", role: "owner", status: "active", createdAt: NOW },
      { userId: "u_staff", name: "Staff Two", role: "staff", status: "active", createdAt: NOW },
    ],
    invites: [],
    pinStaff: [],
    stats: {
      weekStartsAt: NOW,
      weekEndsAt: NOW,
      fastestThisWeek: { userId: "u_staff", name: "Staff Two", badge: "fastest_this_week" },
      mission: null,
      members: [
        { userId: "u_owner", name: "Owner One", jobsThisWeek: 4, acceptedJobs: 3, averageAcceptSeconds: 75 },
        { userId: "u_staff", name: "Staff Two", jobsThisWeek: 9, acceptedJobs: 8, averageAcceptSeconds: 38 },
      ],
    },
    settings: null,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Shop details and team by role", () => {
  it("keeps the counter code separate from the rotating invitation", async () => {
    api.ownerShopCode.mockResolvedValue({ code: "AA-0123" });
    render(<DesignPreview.Provider value="supplier"><SupplierMyShopPage /></DesignPreview.Provider>);
    expect(await screen.findByRole("link", { name: /My shop QR AA-0123/ })).toHaveAttribute(
      "href", "/supplier/my-shop-qr",
    );
    expect(api.ownerShopCode).toHaveBeenCalledWith("shop_1", "read");
    expect(await screen.findByRole("button", { name: "Show the join QR" })).toBeVisible();
  });

  it("gives the Owner the details, the team's week, the join QR and the status panel", async () => {
    render(<SupplierMyShopPage />);
    const details = await screen.findByTestId("shop-details");
    expect(api.ownerShopCode).not.toHaveBeenCalled();
    expect(await within(details).findByText("Test Owner, 0917 ••• 0123")).toBeVisible();
    expect(within(details).getByText("Test Street, Test City")).toBeVisible();
    expect(within(details).getByRole("link", { name: /••4821, on business days at 4:00 PM/ })).toHaveAttribute(
      "href",
      "/supplier/payout-account",
    );
    expect(within(details).getByTestId("shop-sign")).toHaveTextContent("OPEN");
    expect(within(details).getByText("Night until 11 PM")).toBeVisible();

    const team = screen.getByTestId("team-table");
    expect(await within(team).findByText("Staff Two")).toBeVisible();
    expect(within(team).getByRole("columnheader", { name: "This week" })).toBeVisible();
    expect(within(team).getByText("38 sec")).toBeVisible();
    expect(within(team).getByRole("button", { name: "Show the join QR" })).toBeVisible();
    expect(within(team).getByRole("link", { name: "Manage team" })).toHaveAttribute("href", "/supplier/team");

    const panel = screen.getByRole("region", { name: "Shop status" });
    // Where GRIDGO pays lives on the details card now, once.
    expect(within(panel).queryByText("Where you get paid")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Show the join QR|Add/ })).toHaveLength(1);
  });

  it("keeps the Owner's payout link when the payout read fails", async () => {
    api.getMyPayoutAccount.mockRejectedValue(new Error("offline"));
    render(<SupplierMyShopPage />);
    const details = await screen.findByTestId("shop-details");
    expect(await within(details).findByRole("link", { name: "Open to check it" })).toHaveAttribute(
      "href",
      "/supplier/payout-account",
    );
  });

  it("reads a missing weekly figure as not counted, never zero", async () => {
    api.getMyShopTeam.mockResolvedValue({
      members: [
        { userId: "u_owner", name: "Owner One", role: "owner", status: "active", createdAt: NOW },
        { userId: "u_new", name: "New Three", role: "staff", status: "active", createdAt: NOW },
      ],
      invites: [],
      pinStaff: [],
      stats: {
        weekStartsAt: NOW,
        weekEndsAt: NOW,
        fastestThisWeek: null,
        mission: null,
        members: [
          { userId: "u_owner", name: "Owner One", jobsThisWeek: 4, acceptedJobs: 3, averageAcceptSeconds: 75 },
        ],
      },
      settings: null,
    });
    render(<SupplierMyShopPage />);
    const team = await screen.findByTestId("team-table");
    const row = (await within(team).findByText("New Three")).closest("tr") as HTMLElement;
    expect(within(row).getAllByText("Not counted")).toHaveLength(2);
    expect(within(row).queryByText("0")).not.toBeInTheDocument();
  });

  it("gives a Manager the team and a Staff code, but never contact, payout or papers", async () => {
    access.role = "manager";
    render(<SupplierMyShopPage />);
    const panel = await screen.findByRole("region", { name: "Shop status" });
    expect(within(panel).getByText("Only the shop owner can change these.")).toBeVisible();
    expect(within(panel).getByRole("link", { name: /Hours/ })).toBeVisible();
    expect(api.getMyPayoutAccount).not.toHaveBeenCalled();
    expect(api.getSupplierProfile).not.toHaveBeenCalled();
    expect(screen.queryByText("GRIDGO pays you")).not.toBeInTheDocument();
    expect(screen.queryByText("Shop papers")).not.toBeInTheDocument();
    const team = screen.getByTestId("team-table");
    expect(await within(team).findByText("Staff Two")).toBeVisible();
    expect(within(team).getByRole("button", { name: "Show the join QR" })).toBeVisible();
  });

  it("gives Staff a read-only shop and team with no figures and no join QR", async () => {
    access.role = "staff";
    api.getMyShopTeam.mockResolvedValue({
      members: [{ userId: "u_owner", name: "Owner One", role: "owner", status: "active", createdAt: NOW }],
      invites: [],
      pinStaff: [],
      stats: null,
      settings: null,
    });
    render(<SupplierMyShopPage />);
    const panel = await screen.findByRole("region", { name: "Shop status" });
    expect(within(panel).queryByRole("link")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("shop-sign")).queryByRole("button")).not.toBeInTheDocument();
    const team = screen.getByTestId("team-table");
    expect(await within(team).findByText("Owner One")).toBeVisible();
    expect(within(team).queryByRole("columnheader", { name: "This week" })).not.toBeInTheDocument();
    expect(within(team).queryByRole("button", { name: "Show the join QR" })).not.toBeInTheDocument();
    expect(within(team).getByRole("link", { name: "See the team" })).toBeVisible();
    expect(api.getMyPayoutAccount).not.toHaveBeenCalled();
    expect(api.issueJoinQr).not.toHaveBeenCalled();
  });
});
