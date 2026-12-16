import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import {
  PHOTO_RULE_CHECKS,
  apiStatusOf,
  approveBlocker,
  blockerSentence,
  filterReviewEntries,
  listingChanges,
  normalizeProductTypeRequests,
  normalizeReviewPage,
  isUnfinished,
  newestFirst,
  productTypeCodeError,
  queuePriceLine,
  reviewQueueOrder,
  reviewableCount,
  reviewChip,
  reviewErrorMessage,
  suggestProductTypeCode,
  waitingEntriesFor,
} from "@/lib/listing-review";
import { normalizeListing } from "@/lib/listings";

const item = (overrides: Record<string, unknown> = {}) => ({
  id: "sci_1",
  supplierId: "usr_shop_a",
  supplierServiceId: "svc_1",
  subcategoryCode: "flyers",
  name: "Glossy flyers",
  basePriceMinor: 40000,
  pricingUnit: "per_unit",
  reviewStatus: "pending",
  hasApprovedVersion: false,
  version: 4,
  updatedAt: "2026-10-05T02:00:00Z",
  photos: [{ fileId: "f1", sortOrder: 0, downloadUrl: "https://files.example/f1" }],
  optionGroups: [
    {
      id: "grp_size",
      name: "Size",
      kind: "spec",
      required: true,
      options: [
        { id: "a5", label: "A5", priceModifierMinor: 0, active: true },
        { id: "a4", label: "A4", priceModifierMinor: 1500, active: true },
      ],
    },
  ],
  ...overrides,
});

const all = new Set(PHOTO_RULE_CHECKS.map((check) => check.id));

describe("listing review queue", () => {
  it("reads the queue page with each listing's blockers and cursor", () => {
    const page = normalizeReviewPage({
      items: [
        item(),
        { ...item({ id: "sci_2" }), reviewBlockers: ["photo", "specs_required"] },
        { junk: true },
      ],
      nextCursor: "sci_2",
    });
    expect(page.entries.map((entry) => entry.listing.id)).toEqual(["sci_1", "sci_2"]);
    expect(page.entries[0].blockers).toEqual([]);
    expect(page.entries[1].blockers).toEqual(["photo", "specs_required"]);
    expect(page.entries[0].listing.photos[0].downloadUrl).toBe(
      "https://files.example/f1",
    );
    expect(page.nextCursor).toBe("sci_2");
  });

  it("keeps distinct paper, colour and plan rates, including partial sizes", () => {
    const expressPricing = {
      a4: { bw: 300, light: 500, full: 900 },
      long: { bw: 300, full: 1100 },
      plans: {
        whiteprint: { a1: { colour: 4800 }, "20x30": { bw: 3600 } },
        blue_ink: { a2: { blue: 4100 } },
        blue_paper: { a2: { blue: 4200 } },
      },
    };
    const { entries } = normalizeReviewPage({ items: [item({ expressPricing }), item()] });
    expect(entries[0].expressPrices).toEqual([
      { label: "A4 · B&W", priceMinor: 300, unit: "page" },
      { label: "A4 · Light colour", priceMinor: 500, unit: "page" },
      { label: "A4 · Full colour", priceMinor: 900, unit: "page" },
      { label: "Long · B&W", priceMinor: 300, unit: "page" },
      { label: "Long · Full colour", priceMinor: 1100, unit: "page" },
      { label: "A1 · Whiteprint colour", priceMinor: 4800, unit: "sheet" },
      { label: "20×30 · Whiteprint B&W", priceMinor: 3600, unit: "sheet" },
      { label: "A2 · Blue ink", priceMinor: 4100, unit: "sheet" },
      { label: "A2 · Blue paper", priceMinor: 4200, unit: "sheet" },
    ]);
    expect(entries[1].expressPrices).toEqual([]);
  });

  it("explains blockers in plain words, naming an empty option group", () => {
    const listing = normalizeListing(item())!;
    expect(blockerSentence("specs_required")).toMatch(/spec a client picks from/);
    expect(blockerSentence("option_group:grp_size", listing)).toBe(
      "“Size” has no active choice.",
    );
    expect(blockerSentence("option_group:missing", listing)).toMatch(/spec or add-on/);
    expect(blockerSentence("something_new")).toMatch(/still missing/);
  });

  it("approves only a finished, pending listing once every photo check is ticked", () => {
    const entry = { listing: normalizeListing(item())!, blockers: [] };
    expect(approveBlocker(entry, new Set())).toMatch(/Tick every photo check/);
    expect(approveBlocker(entry, new Set(["watermark", "logo"]))).toMatch(
      /Tick every photo check/,
    );
    expect(approveBlocker(entry, all)).toBeNull();
    expect(approveBlocker({ ...entry, blockers: ["photo"] }, all)).toMatch(
      /finish this listing/,
    );
    const decided = {
      listing: normalizeListing(item({ reviewStatus: "approved" }))!,
      blockers: [],
    };
    expect(approveBlocker(decided, all)).toMatch(/waiting for review/);
  });

  it("names the rule's three checks", () => {
    expect(PHOTO_RULE_CHECKS.map((check) => check.label)).toEqual([
      "No watermark",
      "No logo",
      "No shop branding",
    ]);
  });

  it("filters by search, kind, shop and product type, and sorts newest first", () => {
    const entries = normalizeReviewPage({
      items: [
        item({ id: "new", updatedAt: "2026-10-05T03:00:00Z" }),
        item({
          id: "change",
          hasApprovedVersion: true,
          supplierId: "usr_shop_b",
          subcategoryCode: "stickers",
          name: "Die-cut stickers",
          updatedAt: "2026-10-04T03:00:00Z",
        }),
      ],
    }).entries;
    const shop = (id: string | null) => (id === "usr_shop_b" ? "Shop B" : "Shop A");
    const type = (code: string) => (code === "stickers" ? "Stickers" : "Flyers");
    const base = { q: "", kind: "all" as const, supplierId: "", subcategoryCode: "" };
    expect(
      filterReviewEntries(entries, { ...base, kind: "revision" }, shop, type).map(
        (e) => e.listing.id,
      ),
    ).toEqual(["change"]);
    expect(
      filterReviewEntries(entries, { ...base, kind: "new" }, shop, type).map(
        (e) => e.listing.id,
      ),
    ).toEqual(["new"]);
    expect(
      filterReviewEntries(entries, { ...base, q: "shop b" }, shop, type).map(
        (e) => e.listing.id,
      ),
    ).toEqual(["change"]);
    expect(
      filterReviewEntries(entries, { ...base, q: "flyers" }, shop, type).map(
        (e) => e.listing.id,
      ),
    ).toEqual(["new"]);
    expect(
      filterReviewEntries(entries, { ...base, supplierId: "usr_shop_a" }, shop, type),
    ).toHaveLength(1);
    expect(
      filterReviewEntries(entries, { ...base, subcategoryCode: "stickers" }, shop, type),
    ).toHaveLength(1);
    expect(newestFirst(entries).map((e) => e.listing.id)).toEqual(["new", "change"]);
  });

  it("chips an unfinished listing apart from one ready to review", () => {
    const listing = normalizeListing(item())!;
    expect(reviewChip({ listing, blockers: [] }).label).toBe("Ready to review");
    expect(reviewChip({ listing, blockers: ["photo"] }).label).toBe("Not finished");
    expect(
      reviewChip({
        listing: normalizeListing(item({ reviewStatus: "needs_revision" }))!,
        blockers: [],
      }).label,
    ).toBe("Sent back");
  });

  it("shows what a change does to the version clients see", () => {
    const live = normalizeListing(item({ hasApprovedVersion: true }))!;
    const draft = normalizeListing(
      item({
        basePriceMinor: 45000,
        photos: [{ fileId: "f2", sortOrder: 0 }],
        optionGroups: [
          {
            id: "grp_size",
            name: "Size",
            kind: "spec",
            required: true,
            options: [{ id: "a5", label: "A5", priceModifierMinor: 0, active: true }],
          },
        ],
      }),
    )!;
    const changes = listingChanges(live, draft);
    expect(changes.map((change) => change.label)).toEqual(["Price", "Size", "Photos"]);
    expect(changes[0]).toEqual({
      label: "Price",
      before: "From ₱400.00 per piece",
      after: "₱450.00 per piece",
    });
    expect(changes[1].before).toBe("A5, A4 (+₱15.00)");
    expect(changes[2]).toEqual({
      label: "Photos",
      before: "1 photo",
      after: "1 new, 1 removed",
    });
    expect(listingChanges(live, live)).toEqual([]);
  });

  it("shows a colour-only change once, down to the centavo", () => {
    const live = normalizeListing(
      item({ expressPricing: { a3: { bw: 700, light: 1625, full: 1625 } } }),
    )!;
    const draft = normalizeListing(
      item({ expressPricing: { a3: { bw: 700, light: 1626, full: 1626 } } }),
    )!;
    expect(listingChanges(live, draft)).toEqual([
      { label: "A3 · Colour", before: "₱16.25 per page", after: "₱16.26 per page" },
    ]);
  });

  it("compares the affected tier when a shared colour price splits or returns", () => {
    const shared = normalizeListing(
      item({ expressPricing: { short: { light: 800, full: 800 } } }),
    )!;
    const split = normalizeListing(
      item({ expressPricing: { short: { light: 800, full: 925 } } }),
    )!;
    expect(listingChanges(shared, split)).toEqual([
      { label: "Short · Full colour", before: "₱8.00 per page", after: "₱9.25 per page" },
    ]);
    expect(listingChanges(split, shared)).toEqual([
      { label: "Short · Full colour", before: "₱9.25 per page", after: "₱8.00 per page" },
    ]);
  });

  it("shows changed, removed and added plan rates independently of the base price", () => {
    const live = normalizeListing(
      item({
        expressPricing: {
          plans: {
            whiteprint: { "36x42": { bw: 2100, colour: 4750 } },
            blue_ink: { a2: { blue: 3350 } },
          },
        },
      }),
    )!;
    const draft = normalizeListing(
      item({
        expressPricing: {
          plans: {
            whiteprint: { "36x42": { bw: 2100, colour: 4825 } },
            blue_paper: { a1: { blue: 3900 } },
          },
        },
      }),
    )!;
    expect(listingChanges(live, draft)).toEqual([
      {
        label: "36×42 · Whiteprint colour",
        before: "₱47.50 per sheet",
        after: "₱48.25 per sheet",
      },
      { label: "A2 · Blue ink", before: "₱33.50 per sheet", after: "Removed" },
      { label: "A1 · Blue paper", before: "Not offered", after: "₱39.00 per sheet" },
    ]);
  });

  it("ignores plan order and absent versus empty tables", () => {
    const plans = (sizes: Record<string, unknown>) =>
      normalizeListing(item({ expressPricing: { plans: { blue_ink: sizes } } }))!;
    const a1 = { blue: 4100 };
    const a2 = { blue: 3500 };
    expect(listingChanges(plans({ a1, a2 }), plans({ a2, a1 }))).toEqual([]);
    const absent = normalizeListing(item())!;
    const empty = normalizeListing(item({ expressPricing: {} }))!;
    expect(listingChanges(absent, empty)).toEqual([]);
    expect(listingChanges(empty, absent)).toEqual([]);
    expect(listingChanges(plans({ a2 }), absent)).toEqual([
      { label: "A2 · Blue ink", before: "₱35.00 per sheet", after: "Removed" },
    ]);
    expect(listingChanges(empty, plans({ a2 }))).toEqual([
      { label: "A2 · Blue ink", before: "Not offered", after: "₱35.00 per sheet" },
    ]);
  });

  it("shows a change to the print layouts clients must choose from", () => {
    const live = normalizeListing(item({ printLayouts: [] }))!;
    const draft = normalizeListing(
      item({ printLayouts: ["actual_size_original_position", "fit_to_paper"] }),
    )!;
    expect(listingChanges(live, draft)).toEqual([
      {
        label: "Print layouts",
        before: "None: clients are not asked",
        after: "Fit to paper; Actual size, in its original position",
      },
    ]);
    // An API without layouts sends none, so nothing is said.
    expect(listingChanges(normalizeListing(item())!, normalizeListing(item())!)).toEqual([]);
  });
});

describe("product-type requests", () => {
  it("reads requests and drops malformed rows", () => {
    const { requests, nextCursor } = normalizeProductTypeRequests({
      requests: [
        {
          id: "ptr_1",
          supplierId: "usr_shop_a",
          categoryCode: "labels",
          name: "Holographic stickers",
          description: "Rainbow foil.",
          status: "pending",
          version: 1,
          createdAt: "2026-10-05T00:00:00Z",
        },
        { id: "ptr_2", name: "Bad", status: "weird" },
        { name: "No id", status: "pending" },
      ],
      nextCursor: null,
    });
    expect(requests.map((request) => request.id)).toEqual(["ptr_1"]);
    expect(requests[0]).toMatchObject({
      categoryCode: "labels",
      version: 1,
      reason: null,
    });
    expect(nextCursor).toBeNull();
  });

  it("suggests a code the API accepts and checks the one typed", () => {
    expect(suggestProductTypeCode("Holographic Stickers (die-cut)")).toBe(
      "holographic_stickers_die_cut",
    );
    expect(suggestProductTypeCode("3D Prints")).toBe("d_prints");
    expect(suggestProductTypeCode("Café menus")).toBe("cafe_menus");
    const existing = new Set(["flyers"]);
    expect(productTypeCodeError("", existing)).toMatch(/Enter a code/);
    expect(productTypeCodeError("Flyers", existing)).toMatch(/lowercase/);
    expect(productTypeCodeError("1flyers", existing)).toMatch(/starting with a letter/);
    expect(productTypeCodeError("flyers", existing)).toMatch(/already uses/);
    expect(productTypeCodeError("a".repeat(101), existing)).toMatch(/100 characters/);
    expect(productTypeCodeError("holo_stickers", existing)).toBeNull();
  });
});

describe("review errors", () => {
  it("explains the API's review refusals by code", () => {
    const error = (code: string, status = 409) => new ApiError(status, { error: code });
    expect(reviewErrorMessage(error("listing_not_pending"))).toMatch(/already decided/);
    expect(reviewErrorMessage(error("catalog_item_stale"))).toMatch(
      /changed this listing/,
    );
    expect(reviewErrorMessage(error("listing_incomplete"))).toMatch(/not finished/);
    expect(reviewErrorMessage(error("photo_review_required", 400))).toMatch(
      /photo check/,
    );
    expect(reviewErrorMessage(error("product_type_exists"))).toMatch(
      /already uses that code/,
    );
    expect(reviewErrorMessage(error("forbidden", 403))).toBeNull();
  });
});

describe("template price check photo (gridgo-supplier#268)", () => {
  it("carries GRIDGO's stock photo for a template product with no photo of its own", () => {
    const [entry] = normalizeReviewPage({
      items: [
        item({
          photos: [{ url: "/product-template-photos/lst_flyers.jpg" }],
          template: { templateId: "tpl_flyers", managed: true, priceOnly: true },
        }),
      ],
    }).entries;
    expect(entry.listing.photos).toHaveLength(0);
    expect(entry.stockPhoto).toMatch(/\/product-template-photos\/lst_flyers\.jpg$/);
  });

  it("has no stock photo outside templates", () => {
    const [entry] = normalizeReviewPage({ items: [item()] }).entries;
    expect(entry.stockPhoto).toBeUndefined();
  });
});


describe("unfinished listings in Waiting", () => {
  const entry = (id: string, updatedAt: string, blockers: string[] = []) => ({
    listing: normalizeListing(item({ id, updatedAt }))!,
    blockers,
  });

  it("puts listings the shop has not finished last, newest first, and leaves them out of the count", () => {
    const entries = [
      entry("old_ready", "2026-10-01T00:00:00Z"),
      entry("new_draft", "2026-10-09T00:00:00Z", ["base_price"]),
      entry("new_ready", "2026-10-08T00:00:00Z"),
      entry("old_draft", "2026-10-02T00:00:00Z", ["photo"]),
    ];
    expect(reviewQueueOrder(entries).map((e) => e.listing.id)).toEqual([
      "new_ready",
      "old_ready",
      "new_draft",
      "old_draft",
    ]);
    expect(reviewableCount(entries)).toBe(2);
    expect(isUnfinished(entries[1])).toBe(true);
    expect(isUnfinished(entries[0])).toBe(false);
  });

  it("splits the waiting queue into Waiting and Not finished views", () => {
    const entries = [
      entry("old_ready", "2026-10-01T00:00:00Z"),
      entry("new_draft", "2026-10-09T00:00:00Z", ["base_price"]),
      entry("new_ready", "2026-10-08T00:00:00Z"),
    ];
    expect(waitingEntriesFor("pending", entries).map((e) => e.listing.id)).toEqual([
      "new_ready",
      "old_ready",
    ]);
    expect(waitingEntriesFor("unfinished", entries).map((e) => e.listing.id)).toEqual([
      "new_draft",
    ]);
    // Not finished is read from the API's waiting queue.
    expect(apiStatusOf("unfinished")).toBe("pending");
    expect(apiStatusOf("approved")).toBe("approved");
  });
});

describe("queue row price", () => {
  it("says a listing that works out to ₱0.00 has no price yet", () => {
    const free = normalizeListing(
      item({
        basePriceMinor: 0,
        optionGroups: [
          {
            id: "grp_size",
            name: "Size",
            kind: "spec",
            required: true,
            options: [{ id: "a5", label: "A5", priceModifierMinor: 0, active: true }],
          },
        ],
      }),
    )!;
    expect(queuePriceLine(free)).toBe("No price yet: it works out to ₱0.00");
    expect(queuePriceLine(free)).not.toMatch(/^From/);
  });

  it("keeps the ordinary price line for a priced listing", () => {
    expect(queuePriceLine(normalizeListing(item())!)).toMatch(/^From ₱400\.00/);
  });
});
