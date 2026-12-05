// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RoleMembership } from "@/lib/api/types";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { guidanceSettings, guidanceTaxonomy } from "@/test/artwork-guidance";

const auth = vi.hoisted(() => ({ memberships: [] as RoleMembership[] }));
const getSettings = vi.hoisted(() => vi.fn());
const getTaxonomy = vi.hoisted(() => vi.fn());

vi.stubGlobal("React", React);
vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({ memberships: auth.memberships }),
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  getSettings,
  getTaxonomy,
  listWaitingShops: async () => [],
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/listing-reviews/ListingReviewsDesk", () => ({
  ListingReviewsDesk: () => <h1>Listing reviews</h1>,
}));

import OpsAuditPage from "@/app/ops/audit/page";
import OpsListingReviewsPage from "@/app/ops/listing-reviews/page";
import OpsSettingsPage from "@/app/ops/settings/page";

const OPS_ONLY = [{ role: "ops_admin" }] as RoleMembership[];
const BOTH = [{ role: "ops_admin" }, { role: "super_admin" }] as RoleMembership[];

const SETTINGS = {
  version: 4,
  issueWindowHours: 24,
  serviceFeeRateBps: 1000,
  deliveryFeeBands: [],
  serviceFeeSchedule: {
    version: 2,
    rounding: "half_up_once",
    brackets: [
      { upToMinor: 200000, rateBps: 4500 },
      { upToMinor: 2000000, rateBps: 2500 },
      { upToMinor: null, rateBps: 1500 },
    ],
  },
  scheduledServiceFee: null,
};

afterEach(() => {
  cleanup();
  auth.memberships = [];
  getSettings.mockReset();
  getTaxonomy.mockReset();
});

describe("Operations settings and audit routes", () => {
  it("links regular Operations to waiting shops and keeps Test Operations on its review desk", () => {
    const { rerender } = render(<OpsListingReviewsPage />);
    const link = { name: "Shops waiting for approval" };
    expect(screen.getByRole("link", link)).toHaveAttribute(
      "href",
      "/ops/settings#shops-waiting-for-approval",
    );
    rerender(
      <TestOperationsProvider value>
        <OpsListingReviewsPage />
      </TestOperationsProvider>,
    );
    expect(screen.queryByRole("link", link)).toBeNull();
    expect(screen.getByRole("heading", { name: "Listing reviews" })).toBeVisible();
  });

  it("shows Super Admin only on settings, with no form, and says who to ask", () => {
    auth.memberships = OPS_ONLY;
    getSettings.mockResolvedValue(SETTINGS);
    render(<OpsSettingsPage />);
    expect(screen.getByRole("heading", { name: "Super Admin only" })).toBeVisible();
    expect(screen.getByText(/Ask a Super Admin/)).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
    expect(screen.queryByLabelText(/delivery/i)).toBeNull();
  });

  it("shows the waiting list without approval controls or onboarding switches, including for a dual member", async () => {
    auth.memberships = BOTH;
    getSettings.mockResolvedValue(SETTINGS);
    render(<OpsSettingsPage />);
    const queue = await screen.findByRole("region", { name: "Shops waiting for approval" });
    expect(await within(queue).findByText("No shops waiting for approval.")).toBeVisible();
    expect(within(queue).queryByRole("checkbox")).toBeNull();
    expect(within(queue).queryByRole("button", { name: /approve/i })).toBeNull();
    expect(screen.queryByRole("region", { name: "Supplier onboarding" })).toBeNull();
  });

  it("lets Operations read the service fee brackets, with nothing to change", async () => {
    auth.memberships = OPS_ONLY;
    getSettings.mockResolvedValue(SETTINGS);
    render(<OpsSettingsPage />);
    const card = await screen.findByRole("region", { name: "Service fee" });
    expect(within(card).getByText("First ₱2,000")).toBeVisible();
    expect(within(card).getByText("Above ₱20,000")).toBeVisible();
    expect(within(card).getByText("Only Super Admin changes the service fee.")).toBeVisible();
    expect(within(card).queryByRole("textbox")).toBeNull();
    expect(within(card).queryByRole("button")).toBeNull();
    // ₱5,000 under the brackets in force.
    expect(within(card).getAllByText("₱2,000.00 × 45% + ₱3,000.00 × 25%").length).toBeGreaterThan(0);
  });

  it("lets Operations read the artwork guidance, with nothing to change", async () => {
    auth.memberships = OPS_ONLY;
    getSettings.mockResolvedValue({ ...SETTINGS, artworkGuidance: guidanceSettings() });
    getTaxonomy.mockResolvedValue(guidanceTaxonomy());
    render(<OpsSettingsPage />);
    const card = await screen.findByRole("region", { name: "Artwork guidance" });
    expect(await within(card).findByText("Tarpaulins and outdoor banners")).toBeVisible();
    expect(within(card).getAllByText("100 DPI minimum").length).toBeGreaterThan(0);
    expect(within(card).getByText("Only Super Admin changes these.")).toBeVisible();
    expect(within(card).queryByRole("textbox")).toBeNull();
    expect(within(card).queryByRole("switch")).toBeNull();
    expect(within(card).queryByRole("button")).toBeNull();
  });

  it("shows Super Admin only on audit, with no rows", () => {
    auth.memberships = OPS_ONLY;
    render(<OpsAuditPage />);
    expect(screen.getByRole("heading", { name: "Super Admin only" })).toBeVisible();
    expect(screen.getByText(/Ask a Super Admin/)).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("row")).toBeNull();
  });

  it("links a person who is also Super Admin to the same page in that workspace", () => {
    auth.memberships = BOTH;
    getSettings.mockResolvedValue(SETTINGS);
    render(<OpsSettingsPage />);
    expect(
      screen.getByRole("link", { name: "Open settings as Super Admin" }),
    ).toHaveAttribute("href", "/admin/settings");
    cleanup();

    render(<OpsAuditPage />);
    expect(
      screen.getByRole("link", { name: "Open the audit log as Super Admin" }),
    ).toHaveAttribute("href", "/admin/audit");
    expect(screen.queryByText(/Ask a Super Admin/)).toBeNull();
  });
});
