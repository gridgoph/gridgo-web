// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { PlatformSettings, WaitingShop } from "@/lib/api/types";
import { SupplierOnboardingSettings } from "../SupplierOnboardingSettings";
import { WaitingShops } from "../WaitingShops";

const api = vi.hoisted(() => ({
  listAuditPage: vi.fn(),
  listWaitingShops: vi.fn(),
  updateSettings: vi.fn(),
  approveWaitingShop: vi.fn(),
  approveSelectedWaitingShops: vi.fn(),
  listCatalogReviews: vi.fn(),
}));
vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  ...api,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));

const settings: PlatformSettings = {
  version: 4,
  deliveryFeeBands: [],
  issueWindowHours: 24,
  serviceFeeRateBps: 1000,
  supplierOnboarding: { autoApproveDocuments: false, unverifiedShopsEnabled: true },
};
const props = { settings, disabled: false, onSaved: vi.fn(), onReload: vi.fn() };
const shop = (id: string, blockingReason: string | null = null): WaitingShop => ({
  shopId: id,
  shopName: id,
  signupAt: "2026-12-03T00:00:00Z",
  finishedAt: null,
  area: "Matina",
  approvalStatus: "pending",
  listingsWaiting: 1,
  standardListingsWaiting: 1,
  pendingStandardListings: [{ id: "item-" + id, version: 3 }],
  listingsNeedingRevision: 0,
  documentPricesSet: blockingReason !== "no_document_prices",
  printLayoutsSet: blockingReason !== "no_print_layouts",
  mapPinSet: blockingReason !== "no_map_pin",
  blockingReason,
  reviewVersion: id + "-v1",
});
beforeEach(() => {
  api.listAuditPage.mockResolvedValue({ audit: [] });
  api.listCatalogReviews.mockResolvedValue({
    items: ["Alpha", "Beta"].flatMap((id) => [
      {
        id: "custom-" + id,
        name: "Custom A3",
        version: 9,
        subcategoryCode: "document_printing",
        supplierId: id,
      },
      {
        id: "item-" + id,
        name: "Standard A4 for " + id,
        photos: id === "Alpha" ? [{ fileId: "photo", downloadUrl: "/sample.jpg" }] : [],
        version: 3,
        subcategoryCode: "document_printing",
        supplierId: id,
      },
    ]),
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("reads the current switches, requires a trimmed reason and saves both booleans at the displayed version", async () => {
  api.updateSettings.mockResolvedValue({ ...settings, version: 5 });
  render(<SupplierOnboardingSettings {...props} />);
  const [prices, unverified] = screen.getAllByRole("switch");
  expect(prices).not.toBeChecked();
  expect(unverified).toBeChecked();
  fireEvent.click(prices);
  const save = screen.getByRole("button", { name: "Save changes" });
  fireEvent.change(screen.getByLabelText("Reason for change"), {
    target: { value: "   " },
  });
  expect(save).toBeDisabled();
  expect(api.updateSettings).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Reason for change"), {
    target: { value: "  Publish signup prices  " },
  });
  fireEvent.click(save);
  await screen.findByText("Supplier onboarding settings saved.");
  expect(api.updateSettings).toHaveBeenCalledExactlyOnceWith({
    expectedVersion: 4,
    reason: "Publish signup prices",
    supplierOnboarding: { autoApproveDocuments: true, unverifiedShopsEnabled: true },
  });
});
it("marks the draft and warns on leaving until the switch is reverted", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  try {
    render(
      <>
        <SupplierOnboardingSettings {...props} />
        <a href="/elsewhere">Leave settings</a>
      </>,
    );
    await screen.findByText("No switch changes recorded yet.");
    const prices = screen.getAllByRole("switch")[0];
    fireEvent.click(prices);
    expect(screen.getByText("Not saved: will turn On")).toBeVisible();
    expect(screen.getByText("In force: Off")).toBeVisible();
    expect(fireEvent.click(screen.getByText("Leave settings"))).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(
      false,
    );
    fireEvent.click(prices);
    expect(screen.queryByText("Not saved: will turn On")).toBeNull();
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(
      true,
    );
  } finally {
    confirm.mockRestore();
  }
});

it("reloads after a stale version, retains the reason and preserves the other administrator's change", async () => {
  api.updateSettings
    .mockRejectedValueOnce(new ApiError(409, { error: "settings_version_conflict" }))
    .mockResolvedValue({ ...settings, version: 6 });
  const { rerender } = render(<SupplierOnboardingSettings {...props} />);
  fireEvent.click(screen.getAllByRole("switch")[0]);
  fireEvent.change(screen.getByLabelText("Reason for change"), {
    target: { value: "Open signup" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Someone else saved settings. Reload, then try again.",
  );
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Reload" }));
  expect(props.onReload).toHaveBeenCalledTimes(1);
  rerender(
    <SupplierOnboardingSettings
      {...props}
      settings={{
        ...settings,
        version: 5,
        supplierOnboarding: {
          autoApproveDocuments: false,
          unverifiedShopsEnabled: false,
        },
      }}
    />,
  );
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(api.updateSettings).toHaveBeenLastCalledWith({
    expectedVersion: 5,
    reason: "Open signup",
    supplierOnboarding: { autoApproveDocuments: true, unverifiedShopsEnabled: false },
  });
});
it.each([false, true])(
  "drops an edit already applied by another administrator (second edit pending: %s)",
  async (secondEdit) => {
    api.updateSettings.mockRejectedValueOnce(
      new ApiError(409, { error: "settings_version_conflict" }),
    );
    const { rerender } = render(<SupplierOnboardingSettings {...props} />);
    const [prices, unverified] = screen.getAllByRole("switch");
    fireEvent.click(prices);
    if (secondEdit) fireEvent.click(unverified);
    fireEvent.change(screen.getByLabelText("Reason for change"), {
      target: { value: "Open signup" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByRole("alert");
    rerender(
      <SupplierOnboardingSettings
        {...props}
        settings={{
          ...settings,
          version: 5,
          supplierOnboarding: {
            autoApproveDocuments: true,
            unverifiedShopsEnabled: true,
          },
        }}
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(prices).toBeChecked();
    if (secondEdit) {
      expect(screen.getByLabelText("Reason for change")).toHaveValue("Open signup");
      expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
    } else {
      expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    }

    rerender(
      <SupplierOnboardingSettings {...props} settings={{ ...settings, version: 6 }} />,
    );
    expect(prices).not.toBeChecked();
    expect(api.updateSettings).toHaveBeenCalledTimes(1);
    if (secondEdit) {
      expect(unverified).not.toBeChecked();
    } else {
      fireEvent.click(prices);
      expect(screen.getByLabelText("Reason for change")).toHaveValue("");
    }
  },
);
it("shows the filtered ten-entry history and keeps redacted values unknown", async () => {
  api.listAuditPage.mockResolvedValue({
    audit: [
      {
        id: "event",
        actorRole: "system",
        at: "2026-10-10T03:00:00Z",
        reason: "Open orders",
        before: { supplierOnboarding: { unverifiedShopsEnabled: false } },
        after: { supplierOnboarding: { unverifiedShopsEnabled: true } },
      },
    ],
  });
  render(<SupplierOnboardingSettings {...props} />);
  expect(await screen.findByText("Open orders")).toBeVisible();
  expect(screen.getByText(/System \(direct database change\)/)).toBeVisible();
  expect(screen.getByText(/value not recorded$/)).toBeVisible();
  expect(screen.getByText(/Off → On/)).toBeVisible();
  expect(api.listAuditPage).toHaveBeenCalledWith({
    settingsSection: "supplierOnboarding",
    limit: 10,
  });
});
it("handles settings without a supplier onboarding projection", async () => {
  render(
    <SupplierOnboardingSettings
      {...props}
      settings={{ ...settings, supplierOnboarding: undefined }}
    />,
  );
  expect(screen.getByText("Supplier onboarding settings are unavailable.")).toBeVisible();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(api.updateSettings).not.toHaveBeenCalled();
  await screen.findByText("No switch changes recorded yet.");
});

it.each(["missing listing", "wrong version", "wrong shop", "missing projection"])(
  "keeps approval disabled for a %s",
  async (problem) => {
    const row = shop("Alpha");
    api.listWaitingShops.mockResolvedValue([
      problem === "missing projection"
        ? { ...row, pendingStandardListings: undefined }
        : row,
    ]);
    api.listCatalogReviews.mockResolvedValue({
      items: [
        {
          id: problem === "missing listing" ? "custom-Alpha" : "item-Alpha",
          supplierId: problem === "wrong shop" ? "Beta" : "Alpha",
          version: problem === "wrong version" ? 4 : 3,
        },
      ],
    });
    render(<WaitingShops canApprove />);
    const table = within(await screen.findByRole("table"));
    fireEvent.click(table.getByRole("button", { name: "Approve shop and listings" }));
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("alert");
    expect(
      dialog.getByRole("button", { name: "Approve shop and listings" }),
    ).toBeDisabled();
    expect(api.approveWaitingShop).not.toHaveBeenCalled();
  },
);
it.each([
  ["waiting_shop_stale", "The shop changed. Review it again."],
  [
    "constructor",
    "The platform refused this change because the record moved on. Refresh and review where it stands now.",
  ],
])(
  "approves an empty standard listing set without fetching photos and reports %s",
  async (code, message) => {
    const row = {
      ...shop("Alpha"),
      standardListingsWaiting: 0,
      pendingStandardListings: [],
    };
    api.listWaitingShops.mockResolvedValue([row]);
    api.approveWaitingShop.mockRejectedValue(new ApiError(409, { error: code }));
    render(<WaitingShops canApprove />);
    const table = within(await screen.findByRole("table"));
    fireEvent.click(table.getByRole("button", { name: "Approve shop and listings" }));
    const dialog = within(await screen.findByRole("dialog"));
    const confirm = dialog.getByRole("button", { name: "Approve shop and listings" });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(dialog.queryByRole("checkbox")).toBeNull();
    fireEvent.click(confirm);
    expect(await screen.findByText("Alpha · " + message)).toBeVisible();
    expect(api.approveWaitingShop).toHaveBeenCalledExactlyOnceWith({
      shopId: row.shopId,
      reviewVersion: row.reviewVersion,
      expectedStandardListings: [],
      photosUnbranded: false,
    });
    expect(api.listCatalogReviews).not.toHaveBeenCalled();
  },
);

it("explains a photo-free review without requesting a photo attestation", async () => {
  api.listWaitingShops.mockResolvedValue([shop("Beta")]);
  api.approveWaitingShop.mockResolvedValue({
    shopId: "Beta",
    outcome: "approved",
    approvedListingIds: ["item-Beta"],
  });
  render(<WaitingShops canApprove />);
  const table = within(await screen.findByRole("table"));
  fireEvent.click(table.getByRole("button", { name: "Approve shop and listings" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(
    await dialog.findByText("These listings have no sample photos to check."),
  ).toBeVisible();
  expect(dialog.queryByRole("checkbox")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "Approve shop and listings" }));
  await screen.findByText("Beta · Approved · 1 listing approved");
  expect(api.approveWaitingShop.mock.calls[0][0].photosUnbranded).toBe(false);
});

it("explains the queue scope when empty and offers retry after a failed read", async () => {
  api.listWaitingShops.mockRejectedValueOnce(new Error()).mockResolvedValue([]);
  render(<WaitingShops canApprove />);
  const error = within(await screen.findByRole("alert"));
  fireEvent.click(error.getByRole("button", { name: "Retry" }));
  await screen.findByText(/approved shops missing the setup/);
  expect(screen.queryByRole("button", { name: "Approve selected" })).toBeNull();
});

it("keeps Operations read-only and never reads the settings history", async () => {
  api.listWaitingShops.mockResolvedValue([shop("Alpha")]);
  render(<WaitingShops canApprove={false} />);
  const table = within(await screen.findByRole("table"));
  expect(table.getByText("Alpha")).toBeVisible();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button", { name: /approve/i })).toBeNull();
  expect(api.listAuditPage).not.toHaveBeenCalled();
});
it.each([
  ["no_document_prices", "No document prices yet"],
  ["no_print_layouts", "No print layouts"],
  ["no_map_pin", "No map pin"],
])("disables single and bulk approval for %s", async (code, reason) => {
  api.listWaitingShops.mockResolvedValue([shop("Alpha", code)]);
  render(<WaitingShops canApprove />);
  const table = within(await screen.findByRole("table"));
  expect(table.getByText(reason)).toBeVisible();
  expect(table.getByRole("button", { name: "Approve shop and listings" })).toBeDisabled();
  expect(table.getByRole("checkbox")).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("button", { name: "Approve selected" })).toBeDisabled();
});
it.each([false, true])(
  "requires manual photo checks and reports each shop's outcome, bulk=%s",
  async (bulk) => {
    api.listWaitingShops.mockResolvedValue([shop("Alpha"), shop("Beta")]);
    const approved = {
      shopId: "Alpha",
      outcome: "approved",
      approvedListingIds: ["item-Alpha"],
    };
    api.approveSelectedWaitingShops.mockResolvedValue([
      approved,
      { shopId: "Beta", status: 409, error: "waiting_shop_stale" },
    ]);
    api.approveWaitingShop.mockResolvedValue(approved);
    render(<WaitingShops canApprove />);
    const table = within(await screen.findByRole("table"));
    if (bulk) {
      for (const name of ["Select Alpha", "Select Beta"])
        fireEvent.click(table.getByRole("checkbox", { name }));
      fireEvent.click(screen.getByRole("button", { name: "Approve selected (2)" }));
    } else
      fireEvent.click(
        table.getAllByRole("button", { name: "Approve shop and listings" })[0],
      );
    const review = within(await screen.findByRole("dialog"));
    const checks = await review.findAllByRole("checkbox");
    expect(review.queryByText("Custom A3")).toBeNull();
    expect(review.getByText("Standard A4 for Alpha")).toBeVisible();
    expect(Boolean(review.queryByText("Standard A4 for Beta"))).toBe(bulk);
    const confirm = review.getByRole("button", {
      name: bulk ? "Approve selected" : "Approve shop and listings",
    });
    expect(confirm).toBeDisabled();
    expect(api.approveWaitingShop).not.toHaveBeenCalled();
    expect(api.approveSelectedWaitingShops).not.toHaveBeenCalled();
    fireEvent.load(review.getByRole("img"));
    checks.forEach((b) => fireEvent.click(b));
    fireEvent.click(confirm);
    await screen.findByText("Alpha · Approved · 1 listing approved");
    const decision = (id: string) => ({
      shopId: id,
      reviewVersion: id + "-v1",
      expectedStandardListings: [{ id: "item-" + id, version: 3 }],
      photosUnbranded: id === "Alpha",
    });
    if (bulk) {
      expect(api.approveSelectedWaitingShops).toHaveBeenCalledExactlyOnceWith([
        decision("Alpha"),
        decision("Beta"),
      ]);
      expect(screen.getByText("Beta · The shop changed. Review it again.")).toBeVisible();
    } else
      expect(api.approveWaitingShop).toHaveBeenCalledExactlyOnceWith(decision("Alpha"));
    await waitFor(() => expect(api.listWaitingShops).toHaveBeenCalledTimes(2));
  },
);

it.each(["missing signed URL", "failed preview"])(
  "blocks attestation after a %s and reloads every preview before accepting fresh checks",
  async (failure) => {
    api.listWaitingShops.mockResolvedValue([shop("Alpha")]);
    const catalog = (secondUrl: string | null) => ({
      items: [
        {
          id: "item-Alpha",
          name: "A4",
          supplierId: "Alpha",
          version: 3,
          photos: [
            { fileId: "first", downloadUrl: "/first.jpg" },
            { fileId: "second", downloadUrl: secondUrl },
          ],
        },
      ],
    });
    api.listCatalogReviews
      .mockResolvedValueOnce(catalog(failure === "failed preview" ? "/failed.jpg" : null))
      .mockResolvedValueOnce(catalog("/fresh.jpg"));
    api.approveWaitingShop.mockResolvedValue({
      shopId: "Alpha",
      outcome: "approved",
      approvedListingIds: ["item-Alpha"],
    });
    render(<WaitingShops canApprove />);
    const table = within(await screen.findByRole("table"));
    const label = "Approve shop and listings";
    fireEvent.click(table.getByRole("button", { name: label }));
    const dialog = within(await screen.findByRole("dialog"));
    const approve = dialog.getByRole("button", { name: label });
    fireEvent.load(await dialog.findByAltText("Sample photo 1 of A4"));
    expect(approve).toBeDisabled();
    if (failure === "failed preview") {
      const second = dialog.getByAltText("Sample photo 2 of A4");
      const checks = dialog.getAllByRole("checkbox");
      for (const c of checks) expect(c).toHaveAttribute("aria-disabled", "true");
      fireEvent.load(second);
      checks.forEach((c) => fireEvent.click(c));
      expect(approve).toBeEnabled();
      fireEvent.error(second);
    }
    expect(await dialog.findByRole("alert")).toHaveTextContent("could not be opened");
    expect(approve).toBeDisabled();
    fireEvent.click(approve);
    expect(api.approveWaitingShop).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Reload photos" }));
    const fresh = await dialog.findByAltText("Sample photo 2 of A4");
    expect(fresh).toHaveAttribute("src", "/fresh.jpg");
    fireEvent.load(fresh);
    expect(approve).toBeDisabled();
    fireEvent.load(dialog.getByAltText("Sample photo 1 of A4"));
    for (const c of dialog.getAllByRole("checkbox")) {
      expect(c).not.toBeChecked();
      fireEvent.click(c);
    }
    fireEvent.click(approve);
    await screen.findByText("Alpha · Approved · 1 listing approved");
    expect(api.approveWaitingShop).toHaveBeenCalledExactlyOnceWith({
      shopId: "Alpha",
      reviewVersion: "Alpha-v1",
      expectedStandardListings: [{ id: "item-Alpha", version: 3 }],
      photosUnbranded: true,
    });
  },
);

it.each([
  ["service_not_live", "Open service lines", "/admin/verification?tab=services"],
  ["item_inactive", "Open supplier products", "/admin/supplier-products?shop=Alpha"],
])("links a blocked shop to the matching review for %s", async (code, label, href) => {
  api.listWaitingShops.mockResolvedValue([shop("Alpha", code)]);
  render(<WaitingShops canApprove />);
  const table = within(await screen.findByRole("table"));
  expect(table.getByRole("button", { name: "Approve shop and listings" })).toBeDisabled();
  expect(table.getByRole("link", { name: label })).toHaveAttribute("href", href);
});

it.each([
  ["express_off", undefined, "Express off"],
  ["constructor", undefined, "Constructor"],
  [
    "no_live_document_listing",
    "No Express document listing yet.",
    "No Express document listing yet.",
  ],
])(
  "shows future blockers on already approved shops for both roles",
  async (code, text, expected) => {
    const finishedShop = {
      ...shop("Alpha", code),
      approvalStatus: "approved",
      listingsWaiting: 0,
      blockingReasonText: text,
    };
    api.listWaitingShops.mockResolvedValue([finishedShop]);
    const { rerender } = render(<WaitingShops canApprove={false} />);
    const table = within(await screen.findByRole("table"));
    expect(table.getByText(expected)).toBeVisible();
    expect(table.queryByRole("link")).toBeNull();
    rerender(<WaitingShops canApprove />);
    expect(table.getByText(expected)).toBeVisible();
    expect(
      table.getByRole("button", { name: "Approve shop and listings" }),
    ).toBeDisabled();
  },
);
