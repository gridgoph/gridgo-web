// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Taxonomy } from "@/lib/api/types";

const api = vi.hoisted(() => ({
  listCatalogReviews: vi.fn(),
  decideCatalogReview: vi.fn(),
  getStaffPublicCatalogItem: vi.fn(),
  listProductTypeRequests: vi.fn(),
  decideProductTypeRequest: vi.fn(),
  listStaffCatalogItems: vi.fn(),
  listUsers: vi.fn(),
  getTaxonomy: vi.fn(),
  listAcceptedFileFormats: vi.fn(),
}));

const search = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.stubGlobal("React", React);

// Base UI's checkbox dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  constructor(type: string, params: MouseEventInit = {}) {
    super(type, params);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => search.params,
  usePathname: () => "/ops/listing-reviews",
}));

vi.mock("@/lib/api/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...api };
});

import { ListingReviewsDesk } from "@/components/listing-reviews/ListingReviewsDesk";
import { ProductionTimeChecks } from "@/components/listing-reviews/ProductionTimeChecks";
import { ApiError } from "@/lib/api/client";

const taxonomy: Taxonomy = {
  categories: [
    {
      id: "cat_labels",
      code: "labels",
      name: "Labels & stickers",
      active: true,
      productFamilyIds: [],
    },
  ],
  materials: [],
  finishes: [],
  subcategories: [
    {
      id: "job_stickers",
      code: "stickers",
      categoryCode: "labels",
      name: "Stickers",
      active: true,
    },
  ],
} as Taxonomy;

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: "sci_new",
    supplierId: "usr_shop_a",
    supplierServiceId: "svc_1",
    subcategoryCode: "stickers",
    name: "Die-cut stickers",
    description: "Vinyl, cut to shape.",
    basePriceMinor: 2500,
    pricingUnit: "per_unit",
    turnaroundMode: "override",
    turnaroundDays: 2,
    turnaroundHours: 20,
    reviewStatus: "pending",
    hasApprovedVersion: false,
    version: 7,
    updatedAt: "2026-10-05T02:00:00Z",
    acceptedFormats: [{ code: "pdf" }],
    photos: [
      { fileId: "f1", sortOrder: 0, downloadUrl: "https://files.example/f1" },
      { fileId: "f2", sortOrder: 1, downloadUrl: "https://files.example/f2" },
    ],
    optionGroups: [
      {
        id: "grp_size",
        name: "Size",
        kind: "spec",
        required: true,
        options: [{ id: "s", label: "2 in", priceModifierMinor: 0, active: true }],
      },
    ],
    reviewBlockers: [],
    ...overrides,
  };
}

beforeEach(() => {
  search.params = new URLSearchParams();
  api.listCatalogReviews.mockImplementation(async (status: string) =>
    status === "pending"
      ? {
          items: [
            item(),
            item({
              id: "sci_change",
              name: "Glossy flyers",
              hasApprovedVersion: true,
              updatedAt: "2026-10-04T23:00:00Z",
            }),
          ],
          nextCursor: null,
        }
      : { items: [], nextCursor: null },
  );
  api.listProductTypeRequests.mockResolvedValue({
    requests: [
      {
        id: "ptr_1",
        supplierId: "usr_shop_a",
        categoryCode: "labels",
        name: "Holographic stickers",
        description: "Rainbow foil stickers.",
        status: "pending",
        version: 2,
        createdAt: "2026-10-05T01:00:00Z",
      },
    ],
    nextCursor: null,
  });
  api.listStaffCatalogItems.mockResolvedValue({
    items: [],
    shops: [{ supplierId: "usr_shop_a", shopName: "Shop A" }],
    total: 0,
  });
  api.listUsers.mockResolvedValue([]);
  api.getTaxonomy.mockResolvedValue(taxonomy);
  api.listAcceptedFileFormats.mockResolvedValue([
    { code: "pdf", displayName: "PDF", inputKind: "file" },
  ]);
  api.getStaffPublicCatalogItem.mockResolvedValue({
    item: item({ id: "sci_change", name: "Glossy flyers", basePriceMinor: 2000 }),
  });
  api.decideCatalogReview.mockResolvedValue({ item: item({ reviewStatus: "approved" }) });
  api.decideProductTypeRequest.mockResolvedValue({ request: {} });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Listing reviews desk", () => {
  it("lists waiting listings newest first with their shop and opens the newest", async () => {
    render(<ListingReviewsDesk tree="ops" />);
    const list = await screen.findByRole("list", { name: "Listings" });
    expect(await screen.findByText("Ready in 2 working days")).toBeInTheDocument();
    expect(screen.queryByText("Ready in 20 hours")).not.toBeInTheDocument();
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Die-cut stickers"),
      expect.stringContaining("Glossy flyers"),
    ]);
    expect(rows[0]).toHaveTextContent("Shop A · Stickers");
    expect(rows[1]).toHaveTextContent("Change");
    expect(screen.getByRole("button", { name: "Listings · 2" })).toBeInTheDocument();
    expect(screen.getByText(/, newest first/)).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Die-cut stickers" }),
    ).toBeVisible();
    expect(screen.getByRole("img", { name: /Sample photo 1/ })).toHaveAttribute(
      "src",
      "https://files.example/f1",
    );
  });

  it("shows both Ask for price rates before any review action", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [
        item({
          name: "A3",
          subcategoryCode: "document_printing",
          photos: [],
          pricingUnit: "per_page",
          basePriceMinor: 700,
          express: true,
          expressPricing: { a3: { bw: 700, light: 1600, full: 1600 } },
        }),
      ],
    });
    render(<ListingReviewsDesk tree="ops" />);
    const prices = await screen.findByRole("list", { name: "Express prices" });
    const rows = within(prices).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("A3 · B&W ₱7.00 per page");
    expect(rows[1]).toHaveTextContent("A3 · Colour ₱16.00 per page");
    expect(prices).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve listing" })).toBeDisabled();
  });

  it("keeps the original shop price line for a single Express rate", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [
        item({
          express: true,
          pricingUnit: "per_page",
          expressPricing: { plans: { whiteprint: { a2: { bw: 2500 } } } },
        }),
      ],
    });
    render(<ListingReviewsDesk tree="admin" />);
    const facts = await screen.findByRole("region", { name: "Price and specs" });
    expect(within(facts).getByText("₱25.00 per page")).toBeVisible();
    expect(within(facts).queryByText("Express prices")).not.toBeInTheDocument();
  });

  it("shows a sheet rate alongside a different base price", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [
        item({
          express: true,
          expressPricing: { plans: { blue_paper: { a1: { blue: 4300 } } } },
        }),
      ],
    });
    render(<ListingReviewsDesk tree="admin" />);
    const facts = await screen.findByRole("region", { name: "Price and specs" });
    expect(within(facts).getByText("₱25.00 per piece")).toBeVisible();
    expect(within(facts).getByRole("list", { name: "Express prices" })).toHaveTextContent(
      "A1 · Blue paper ₱43.00 per sheet",
    );
  });

  it("unlocks Approve only after every photo check, and attests to it", async () => {
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    const approve = await screen.findByRole("button", { name: "Approve listing" });
    expect(approve).toBeDisabled();
    expect(screen.getByText("Check all 2 photos for")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: /No watermark/ }));
    await user.click(screen.getByRole("checkbox", { name: /No logo/ }));
    expect(approve).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /No shop branding/ }));
    expect(approve).toBeEnabled();
    await user.click(approve);
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_new", 7, {
        status: "approved",
        photosUnbranded: true,
      }),
    );
    expect(await screen.findByText(/Approved “Die-cut stickers”/)).toBeVisible();
  });

  it("will not approve an unfinished listing and says what is missing", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [item({ reviewBlockers: ["specs_required", "photo"] })],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    await user.click(await screen.findByRole("button", { name: "Not finished · 1" }));
    expect(
      await screen.findByText("Not finished, so it cannot be approved yet"),
    ).toBeVisible();
    expect(screen.getByText(/no spec a client picks from/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve listing" })).toBeDisabled();
  });

  it("keeps unfinished listings in their own view, out of Waiting and its count", async () => {
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending"
        ? {
            items: [
              item({
                id: "sci_draft",
                name: "Unpriced flyers",
                updatedAt: "2026-10-06T00:00:00Z",
                reviewBlockers: ["base_price"],
              }),
              item(),
            ],
            nextCursor: null,
          }
        : { items: [], nextCursor: null },
    );
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    const list = await screen.findByRole("list", { name: "Listings" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Die-cut stickers");
    expect(screen.getByRole("button", { name: "Listings · 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Waiting · 1" })).toBeInTheDocument();
    expect(screen.getByText(/^1 listing, newest first/)).toBeVisible();
    // The newest reviewable listing opens, not the newer unfinished one.
    expect(
      await screen.findByRole("heading", { level: 2, name: "Die-cut stickers" }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Not finished · 1" }));
    const unfinished = within(
      await screen.findByRole("list", { name: "Listings" }),
    ).getAllByRole("listitem");
    expect(unfinished).toHaveLength(1);
    expect(unfinished[0]).toHaveTextContent("Unpriced flyers");
    // The waiting queue was not read again for this view.
    expect(api.listCatalogReviews).not.toHaveBeenCalledWith("unfinished", expect.anything());
  });

  it("draws a No photo plate when a listing photo fails to load", async () => {
    render(<ListingReviewsDesk tree="ops" />);
    const photo = await screen.findByRole("img", { name: /Sample photo 1/ });
    fireEvent.error(photo);
    expect(await screen.findByRole("img", { name: /Sample photo 1.*no photo/ })).toBeVisible();
    expect(screen.queryByRole("img", { name: /^Sample photo 1 of [^:]*$/ })).toBeNull();
  });

  it("names no fallback artwork formats when the listing accepts none", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [item({ acceptedFormats: [], reviewBlockers: ["accepted_file_formats"] })],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    await user.click(await screen.findByRole("button", { name: "Not finished · 1" }));
    expect(await screen.findByText("It accepts no artwork formats.")).toBeVisible();
    expect(screen.queryByText("Artwork accepted")).not.toBeInTheDocument();
    expect(screen.queryByText("The service line's formats")).not.toBeInTheDocument();
  });

  it("names the service line's formats when the listing inherits them", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [item({ acceptedFormats: [] })],
      nextCursor: null,
    });
    render(<ListingReviewsDesk tree="ops" />);
    expect(await screen.findByText("The service line's formats")).toBeVisible();
  });

  it("sends back only with a reason the shop will read", async () => {
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    await user.click(await screen.findByRole("button", { name: "Send back" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    expect(
      within(dialog).getByText("Write the reason the shop will read."),
    ).toBeVisible();
    expect(api.decideCatalogReview).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: /watermark, logo or shop branding/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_new", 7, {
        status: "needs_revision",
        reason: expect.stringMatching(/^A sample photo shows a watermark/),
      }),
    );
  });

  it("compares a change with the version clients see now", async () => {
    const user = userEvent.setup();
    render(<ListingReviewsDesk tree="ops" />);
    const list = await screen.findByRole("list", { name: "Listings" });
    await user.click(
      within(within(list).getAllByRole("listitem")[1]).getByRole("button"),
    );
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("rowheader", { name: "Price" })).toBeVisible();
    expect(table).toHaveTextContent("₱20.00 per piece");
    expect(table).toHaveTextContent("₱25.00 per piece");
  });

  it("compares the approved and pending Express rates even when the shop price matches", async () => {
    const draft = item({
      hasApprovedVersion: true,
      expressPricing: { a3: { bw: 700, light: 16000, full: 16000 } },
    });
    api.listCatalogReviews.mockResolvedValue({ items: [draft] });
    api.getStaffPublicCatalogItem.mockResolvedValue({
      item: { ...draft, expressPricing: { a3: { bw: 700, light: 1600, full: 1600 } } },
    });
    render(<ListingReviewsDesk tree="ops" />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("rowheader")).toHaveLength(1);
    expect(within(table).getByRole("rowheader", { name: "A3 · Colour" })).toBeVisible();
    expect(
      within(table)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["₱16.00 per page", "₱160.00 per page"]);
    expect(screen.queryByText(/match what clients see now/)).not.toBeInTheDocument();
  });

  it("shows every draft rate as new when the live rate table is null", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [
        item({
          hasApprovedVersion: true,
          expressPricing: { a4: { bw: 350, light: 925, full: 925 } },
        }),
      ],
    });
    api.getStaffPublicCatalogItem.mockResolvedValue({
      item: item({ expressPricing: null }),
    });
    render(<ListingReviewsDesk tree="ops" />);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent),
    ).toEqual(["A4 · B&W", "A4 · Colour"]);
    expect(
      within(table)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Not offered", "₱3.50 per page", "Not offered", "₱9.25 per page"]);
    expect(screen.queryByText(/could not be compared/i)).not.toBeInTheDocument();
  });

  it("shows a match when the live rate table is null and the draft has no rates", async () => {
    api.listCatalogReviews.mockResolvedValue({
      items: [item({ hasApprovedVersion: true })],
    });
    api.getStaffPublicCatalogItem.mockResolvedValue({
      item: item({ expressPricing: null }),
    });
    render(<ListingReviewsDesk tree="ops" />);
    expect(await screen.findByText(/match what clients see now/)).toBeVisible();
    expect(screen.queryByText(/could not be compared/i)).not.toBeInTheDocument();
  });

  it.each([2500, 2000])(
    "explains missing live rates without inventing additions (base %i)",
    async (basePriceMinor) => {
      api.listCatalogReviews.mockResolvedValue({
        items: [item({ hasApprovedVersion: true, expressPricing: { a4: { bw: 350 } } })],
      });
      api.getStaffPublicCatalogItem.mockResolvedValue({ item: item({ basePriceMinor }) });
      render(<ListingReviewsDesk tree="admin" />);
      expect(
        await screen.findByText(/live Express prices could not be compared/i),
      ).toBeVisible();
      expect(screen.queryByText(/match what clients see now/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole("rowheader", { name: "A4 · B&W" }),
      ).not.toBeInTheDocument();
      if (basePriceMinor === 2000) {
        expect(screen.getByRole("rowheader", { name: "Price" })).toBeVisible();
      }
    },
  );

  it("explains a decision someone else already made and reloads", async () => {
    const user = userEvent.setup();
    api.decideCatalogReview.mockRejectedValueOnce(
      new ApiError(409, { error: "listing_not_pending" }),
    );
    render(<ListingReviewsDesk tree="ops" />);
    await screen.findByRole("button", { name: "Approve listing" });
    for (const name of [/No watermark/, /No logo/, /No shop branding/]) {
      await user.click(screen.getByRole("checkbox", { name }));
    }
    await user.click(screen.getByRole("button", { name: "Approve listing" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already decided/);
    expect(api.listCatalogReviews.mock.calls.length).toBeGreaterThan(1);
  });

  it("adds a requested product type under a code, without approving anything else", async () => {
    const user = userEvent.setup();
    search.params = new URLSearchParams("tab=types");
    render(<ListingReviewsDesk tree="admin" />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Holographic stickers" }),
    ).toBeVisible();
    expect(
      screen.getByText(/Asked for by Shop A, under Labels & stickers/),
    ).toBeVisible();
    expect(screen.getByText("Stickers")).toBeVisible();
    const code = screen.getByLabelText("Code for the new product type");
    expect(code).toHaveValue("holographic_stickers");
    await user.clear(code);
    await user.type(code, "stickers");
    await user.click(screen.getByRole("button", { name: "Add product type" }));
    expect(screen.getByText("A product type already uses that code.")).toBeVisible();
    expect(api.decideProductTypeRequest).not.toHaveBeenCalled();
    await user.clear(code);
    await user.type(code, "holo_stickers");
    await user.click(screen.getByRole("button", { name: "Add product type" }));
    await waitFor(() =>
      expect(api.decideProductTypeRequest).toHaveBeenCalledWith("ptr_1", 2, {
        status: "approved",
        code: "holo_stickers",
      }),
    );
  });

  it("links Super Admin to the listing on Supplier products, and Operations not", async () => {
    const { unmount } = render(<ListingReviewsDesk tree="admin" />);
    expect(
      await screen.findByRole("link", { name: "Open on Supplier products" }),
    ).toHaveAttribute("href", "/admin/supplier-products/sci_new");
    unmount();
    render(<ListingReviewsDesk tree="ops" />);
    await screen.findByRole("heading", { level: 2, name: "Die-cut stickers" });
    expect(screen.queryByRole("link", { name: "Open on Supplier products" })).toBeNull();
  });
});

describe("Listing reviews desk: Production time (gridgo-api#292)", () => {
  function flagged(tree: "ops" | "admin") {
    api.listStaffCatalogItems.mockImplementation(async (query: Record<string, unknown> = {}) =>
      query.productionTimeReview === "required"
        ? {
            items: [
              {
                shop: { supplierId: "usr_shop_a", shopName: "Shop A" },
                item: item({
                  id: "sci_one_day",
                  name: "Booklets",
                  productionTime: { mode: "days", minDays: 1, maxDays: 1 },
                  productionTimeReview: {
                    required: true,
                    reasons: ["legacy_one_working_day"],
                    message: "Check your production time",
                  },
                }),
              },
              {
                shop: { supplierId: "usr_shop_b", shopName: "Shop B" },
                item: item({
                  id: "sci_express",
                  name: "Rush flyers",
                  express: true,
                  productionTime: null,
                  productionTimeReview: {
                    required: true,
                    reasons: ["express_missing_hours"],
                    message: "Check your production time",
                  },
                }),
              },
            ],
            shops: [],
            total: 2,
          }
        : { items: [], shops: [{ supplierId: "usr_shop_a", shopName: "Shop A" }], total: 0 },
    );
    render(<ListingReviewsDesk tree={tree} />);
  }

  it("lists flagged listings with shop, reason and current time, linking into the ops tree", async () => {
    flagged("ops");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Production time · 2" }));
    const table = await screen.findByRole("table", { name: "Listings to check" });
    expect(api.listStaffCatalogItems).toHaveBeenCalledWith({
      productionTimeReview: "required",
      limit: 50,
    });
    const booklets = within(table).getByRole("row", { name: /Booklets/ });
    expect(booklets).toHaveTextContent("Shop A");
    expect(booklets).toHaveTextContent("Older 1-working-day setting, needs confirmation");
    expect(booklets).toHaveTextContent("1 working day");
    expect(within(booklets).getByRole("link", { name: "Booklets" })).toHaveAttribute(
      "href",
      "/ops/supplier-products/sci_one_day",
    );
    const express = within(table).getByRole("row", { name: /Rush flyers/ });
    expect(express).toHaveTextContent("Express with no hours");
    expect(express).toHaveTextContent("Not set yet");
  });

  it("opens Super Admin's own listing page from /admin", async () => {
    search.params = new URLSearchParams("tab=production-time");
    flagged("admin");
    const table = await screen.findByRole("table", { name: "Listings to check" });
    expect(within(table).getByRole("link", { name: "Booklets" })).toHaveAttribute(
      "href",
      "/admin/supplier-products/sci_one_day",
    );
    search.params = new URLSearchParams();
  });
});

describe("Production time checks: a failed refresh (gridgo-api#292)", () => {
  const flaggedRow = {
    shop: { supplierId: "usr_shop_a", shopName: "Shop A" },
    item: item({
      id: "sci_one_day",
      name: "Booklets",
      productionTimeReview: { required: true, reasons: ["legacy_one_working_day"] },
    }),
  };

  it("never leaves Nothing to check standing after a refresh fails", async () => {
    api.listStaffCatalogItems.mockResolvedValueOnce({ items: [], shops: [], total: 0 });
    const { rerender } = render(<ProductionTimeChecks tree="ops" refreshSignal={0} />);
    expect(await screen.findByText("Nothing to check")).toBeVisible();

    api.listStaffCatalogItems.mockRejectedValueOnce(new ApiError(500, { error: "server_error" }));
    rerender(<ProductionTimeChecks tree="ops" refreshSignal={1} />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText("Nothing to check")).not.toBeInTheDocument();
  });

  it("marks the earlier list as possibly out of date and retries", async () => {
    api.listStaffCatalogItems.mockResolvedValueOnce({ items: [flaggedRow], shops: [], total: 1 });
    const { rerender } = render(<ProductionTimeChecks tree="ops" refreshSignal={0} />);
    await screen.findByRole("table", { name: "Listings to check" });

    api.listStaffCatalogItems.mockRejectedValueOnce(new ApiError(500, { error: "server_error" }));
    rerender(<ProductionTimeChecks tree="ops" refreshSignal={1} />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/may be out of date/);
    expect(screen.getByRole("table", { name: "Listings to check" })).toBeVisible();

    api.listStaffCatalogItems.mockResolvedValueOnce({ items: [], shops: [], total: 0 });
    await userEvent.setup().click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nothing to check")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Listing reviews desk: template price checks (gridgo-supplier#268)", () => {
  function priceCheck(overrides: Record<string, unknown> = {}, template: Record<string, unknown> = {}) {
    return item({
      id: "sci_price",
      name: "A4 flyers",
      basePriceMinor: 500,
      updatedAt: "2026-10-01T00:00:00Z",
      hasApprovedVersion: true,
      photos: [],
      optionGroups: [
        {
          id: "grp_tpl",
          name: "Options",
          kind: "spec",
          required: true,
          options: [
            { id: "o1", label: "A4 / Glossy", priceModifierMinor: 0, active: true },
            { id: "o2", label: "A4 / Matte", priceModifierMinor: 99500, active: true },
          ],
        },
      ],
      template: {
        templateId: "tpl_flyers",
        managed: true,
        priceOnly: true,
        shopConfirmed: true,
        unit: "piece",
        optionKeys: { o1: "a4_glossy", o2: "a4_matte" },
        priceCheck: {
          required: true,
          submittedAt: "2026-10-01T01:00:00Z",
          targetBy: "2026-10-01",
          flags: [
            {
              optionKey: "a4_matte",
              code: "outside_usual_range",
              priceMinor: 100000,
              range: { minMinor: 500, maxMinor: 5000 },
            },
          ],
        },
        ...template,
      },
      ...overrides,
    });
  }

  it("leads the queue, reads as a price check, and approves without photo checks", async () => {
    const user = userEvent.setup();
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending" ? { items: [item(), priceCheck()], nextCursor: null } : { items: [], nextCursor: null },
    );
    render(<ListingReviewsDesk tree="ops" />);
    const list = await screen.findByRole("list", { name: "Listings" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("A4 flyers");
    expect(rows[0]).toHaveTextContent("Price check");
    await user.click(within(rows[0]).getByText("A4 flyers"));
    expect(await screen.findByRole("heading", { level: 3, name: "Price check" })).toBeVisible();
    const table = screen.getByRole("table");
    expect(within(table).getByRole("rowheader", { name: /A4 \/ Matte/ })).toHaveTextContent("Unusual price");
    expect(within(table).getByText("₱1,000.00")).toBeVisible();
    expect(screen.getByText(/Usually ₱5\.00 to ₱50\.00/)).toBeVisible();
    expect(screen.getByText("Shop confirmed")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /No watermark/ })).not.toBeInTheDocument();
    const approve = screen.getByRole("button", { name: "Approve prices" });
    expect(approve).toBeEnabled();
    await user.click(approve);
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_price", 7, { status: "approved" }),
    );
  });

  it("keeps Approve shut, with the reason, until the shop confirms GRIDGO's prices", async () => {
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending"
        ? { items: [priceCheck({}, { shopConfirmed: false })], nextCursor: null }
        : { items: [], nextCursor: null },
    );
    render(<ListingReviewsDesk tree="ops" />);
    const approve = await screen.findByRole("button", { name: "Approve prices" });
    expect(approve).toBeDisabled();
    expect(screen.getByText(/The shop has not confirmed these prices yet/)).toBeVisible();
  });

  it("still asks for the photo checks when the shop added its own photos", async () => {
    const user = userEvent.setup();
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending"
        ? {
            items: [priceCheck({ photos: [{ fileId: "f1", sortOrder: 0, downloadUrl: "https://files.example/f1" }] })],
            nextCursor: null,
          }
        : { items: [], nextCursor: null },
    );
    render(<ListingReviewsDesk tree="ops" />);
    const approve = await screen.findByRole("button", { name: "Approve prices" });
    expect(approve).toBeDisabled();
    for (const name of [/No watermark/, /No logo/, /No shop branding/])
      await user.click(screen.getByRole("checkbox", { name }));
    await user.click(approve);
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_price", 7, {
        status: "approved",
        photosUnbranded: true,
      }),
    );
  });
});
