// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ShopMapVisibility, ShopMapVisibilityDetail } from "@/lib/api/types";
import {
  HIDDEN_MEANS,
  SHOP_MAP_AUDIENCES,
  changeActor,
  changeSummary,
  visibilityLevel,
  visibilityPatch,
  visibilitySummary,
} from "@/lib/shop-map-visibility";

vi.stubGlobal("React", React);
// Base UI's switch dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  pointerType = "mouse";
}
vi.stubGlobal("PointerEvent", FakePointerEvent);
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
const api = vi.hoisted(() => ({
  getShopMapVisibility: vi.fn(),
  updateShopMapVisibility: vi.fn(),
  listShopMapVisibility: vi.fn(),
  listShopHours: vi.fn(),
}));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  ...api,
}));
const { ApiError } = await import("@/lib/api/client");
const { ShopMapVisibilityCard } = await import("@/components/shop-visibility/ShopMapVisibilityCard");
const { ShopHoursDesk } = await import("@/components/shop-hours/ShopHoursDesk");

const vis = (patch: Partial<ShopMapVisibility> = {}): ShopMapVisibility => ({
  clients: true,
  shops: true,
  riders: true,
  version: 1,
  ...patch,
});

const SHOWN: ShopMapVisibilityDetail = { supplierId: "sup_a", mapVisibility: vis(), history: [] };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("rules", () => {
  it("summarises who cannot see a shop", () => {
    expect(visibilitySummary(vis())).toBe("Shown to all");
    expect(visibilitySummary(vis({ clients: false }))).toBe("Hidden from Clients");
    expect(visibilitySummary(vis({ clients: false, riders: false }))).toBe("Hidden from Clients and Riders");
    expect(visibilitySummary(vis({ clients: false, shops: false, riders: false }))).toBe("Hidden from all");
    expect([vis(), vis({ shops: false }), vis({ clients: false, shops: false, riders: false })].map(visibilityLevel)).toEqual([0, 1, 2]);
  });

  it("describes each logged change and who made it", () => {
    expect(changeSummary({ before: vis(), after: vis({ clients: false, version: 2 }) })).toBe("Hid from Clients");
    expect(changeSummary({ before: vis({ riders: false }), after: vis({ version: 2 }) })).toBe("Showed to Riders");
    expect(
      changeSummary({ before: vis({ riders: false }), after: vis({ shops: false, version: 2 }) }),
    ).toBe("Showed to Riders; hid from Other shops");
    expect(changeActor({ actorName: "Test Ops", actorRole: "ops_admin" })).toBe("Test Ops (Operations)");
    expect(changeActor({ actorName: null, actorRole: "super_admin" })).toBe("Super Admin");
  });

  it("sends only the switch that changed, the version and a trimmed reason", () => {
    expect(visibilityPatch(vis({ version: 4 }), "clients", false, "  Pin is wrong ")).toEqual({
      expectedVersion: 4,
      clients: false,
      reason: "Pin is wrong",
    });
    expect(visibilityPatch(vis(), "riders", true, "  ")).toEqual({ expectedVersion: 1, riders: true });
  });
});

describe("what hiding means", () => {
  // The captain's rule: a hidden shop leaves that audience's map only, never its lists.
  it("says the map only, never lists", () => {
    expect(HIDDEN_MEANS).toMatch(/^Hidden takes the shop off the map for that role only, not out of lists\./);
    for (const row of SHOP_MAP_AUDIENCES) {
      expect(row.hidden).toMatch(/map/);
      expect(row.hidden).not.toMatch(/list/i);
    }
  });
});

describe("Visible to", () => {
  it("shows the three switches on, what hidden means, and an empty history", async () => {
    api.getShopMapVisibility.mockResolvedValue(SHOWN);
    render(<ShopMapVisibilityCard supplierId="sup_a" shopLabel="Test Shop" />);

    const card = await screen.findByTestId("shop-map-visibility");
    for (const label of ["Clients", "Other shops", "Riders"]) {
      expect(within(card).getByRole("switch", { name: label })).toBeChecked();
    }
    expect(within(card).getByText("Shown to all")).toBeInTheDocument();
    expect(within(card).getAllByText(HIDDEN_MEANS).length).toBeGreaterThan(0);
    expect(within(card).getByText("No changes yet. Every shop starts shown to everyone.")).toBeInTheDocument();
  });

  it("hides a shop from clients with an optional reason, then shows the change in history", async () => {
    api.getShopMapVisibility.mockResolvedValue(SHOWN);
    api.updateShopMapVisibility.mockResolvedValue({
      supplierId: "sup_a",
      mapVisibility: vis({ clients: false, version: 2 }),
      history: [
        {
          id: "aud_1",
          at: "2026-12-02T03:00:00.000Z",
          actorId: "ops_1",
          actorName: "Test Ops",
          actorRole: "ops_admin",
          reason: "Pin is wrong",
          before: vis(),
          after: vis({ clients: false, version: 2 }),
        },
      ],
    });
    render(<ShopMapVisibilityCard supplierId="sup_a" shopLabel="Test Shop" />);

    fireEvent.click(await screen.findByRole("switch", { name: "Clients" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Hide Test Shop from Clients?" });
    expect(within(dialog).getByText(/^Clients do not see this shop on the map\./)).toBeInTheDocument();
    expect(within(dialog).queryByText(/in lists/)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Reason (optional)"), {
      target: { value: "Pin is wrong" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Hide from Clients" }));

    await waitFor(() =>
      expect(api.updateShopMapVisibility).toHaveBeenCalledWith("sup_a", {
        expectedVersion: 1,
        clients: false,
        reason: "Pin is wrong",
      }),
    );
    expect(await screen.findByText("Test Shop is hidden from Clients.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Clients" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Riders" })).toBeChecked();
    expect(screen.getByText("Hidden from Clients")).toBeInTheDocument();
    expect(screen.getByText("Hid from Clients")).toBeInTheDocument();
    expect(screen.getByText(/Test Ops \(Operations\)/)).toBeInTheDocument();
    expect(screen.getByText("“Pin is wrong”")).toBeInTheDocument();
  });

  it("shows a hidden shop to riders again without a reason", async () => {
    api.getShopMapVisibility.mockResolvedValue({ ...SHOWN, mapVisibility: vis({ riders: false, version: 3 }) });
    api.updateShopMapVisibility.mockResolvedValue({ ...SHOWN, mapVisibility: vis({ version: 4 }) });
    render(<ShopMapVisibilityCard supplierId="sup_a" shopLabel="Test Shop" />);

    const riders = await screen.findByRole("switch", { name: "Riders" });
    expect(riders).not.toBeChecked();
    expect(screen.getByText(/Riders do not see it on their map/)).toBeInTheDocument();
    fireEvent.click(riders);
    const dialog = await screen.findByRole("alertdialog", { name: "Show Test Shop to Riders?" });
    expect(within(dialog).getByText("Riders see this shop on the map again.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Show to Riders" }));
    await waitFor(() =>
      expect(api.updateShopMapVisibility).toHaveBeenCalledWith("sup_a", { expectedVersion: 3, riders: true }),
    );
  });

  it("reloads and says so when someone else saved first", async () => {
    api.getShopMapVisibility.mockResolvedValue(SHOWN);
    api.updateShopMapVisibility.mockRejectedValue(
      new ApiError(409, { error: "shop_map_visibility_stale" }),
    );
    render(<ShopMapVisibilityCard supplierId="sup_a" shopLabel="Test Shop" />);

    fireEvent.click(await screen.findByRole("switch", { name: "Other shops" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hide from Other shops" }));
    expect(await within(dialog).findByText(/Someone else changed this shop's visibility first/)).toBeInTheDocument();
    expect(api.getShopMapVisibility).toHaveBeenCalledTimes(2);
  });

  it("says so on an API without visibility", async () => {
    api.getShopMapVisibility.mockRejectedValue(new ApiError(404, { error: "not_found" }));
    render(<ShopMapVisibilityCard supplierId="sup_a" shopLabel="Test Shop" />);
    expect(await screen.findByText(/does not have shop visibility yet/)).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});

describe("shop list", () => {
  const hours = {
    version: 1,
    week: [],
    closures: [],
    temporarilyClosed: false,
    isOpenNow: false,
    calendarAvailable: true,
    nextOpeningAt: null,
    todayExtension: null,
    dispatchWaits: false,
  };

  it("shows who sees each shop on the map, with a filter", async () => {
    api.listShopHours.mockResolvedValue([
      { supplierId: "sup_a", shopName: "Shop A", hours },
      { supplierId: "sup_b", shopName: "Shop B", hours },
    ]);
    api.listShopMapVisibility.mockResolvedValue([
      { supplierId: "sup_a", shopName: "Shop A", mapVisibility: vis() },
      { supplierId: "sup_b", shopName: "Shop B", mapVisibility: vis({ clients: false }) },
    ]);
    render(<ShopHoursDesk tree="ops" />);

    const table = await screen.findByRole("table", { name: "Shop hours" });
    expect(await within(table).findByRole("columnheader", { name: /On the map/ })).toBeInTheDocument();
    expect(within(table).getByText("Shown to all")).toBeInTheDocument();
    expect(within(table).getByText("Hidden from Clients")).toBeInTheDocument();
    // The column sorts and the toolbar filters by it.
    expect(screen.getAllByRole("button", { name: /On the map/ }).length).toBeGreaterThan(1);
  });

  it("keeps the hours when the visibility read fails", async () => {
    api.listShopHours.mockResolvedValue([{ supplierId: "sup_a", shopName: "Shop A", hours }]);
    api.listShopMapVisibility.mockRejectedValue(new ApiError(404, { error: "not_found" }));
    render(<ShopHoursDesk tree="ops" />);
    const table = await screen.findByRole("table", { name: "Shop hours" });
    expect(within(table).queryByRole("columnheader", { name: /On the map/ })).not.toBeInTheDocument();
    expect(within(table).getAllByText("Shop A").length).toBeGreaterThan(0);
  });
});
