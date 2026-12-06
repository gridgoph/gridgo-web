import { describe, expect, it } from "vitest";

import {
  EXPRESS_TABLE_NOT_SOLD_LABEL,
  buildPriceGrid,
  cellUnitSuffix,
  formatCellPrice,
  hasPriceTable,
  isExpressTableNotSoldYet,
  minimumOrderLine,
  priceTableSummary,
  rowHeaderText,
  splitAcceptedFormats,
  unitDisplayName,
} from "@/lib/listing-price-table";
import { listingChanges } from "@/lib/listing-review";
import { normalizeListing, priceLine, unitLine } from "@/lib/listings";
import { listingBoardState, specSummary } from "@/lib/supplier-products";

/** Real response shape from `GET /ops/catalog-items/:id` for `ap_document_printing` on origin/dev (S2). */
const DOCUMENTS_ITEM = {
  id: "sci_docs_1",
  template: {
    addProductsServiceId: "ap_document_printing",
    addProductsServiceVersion: 1,
    addProductsExpress: "documents",
    managed: true,
    priceOnly: true,
    unit: "page",
    addProductsUnit: { code: "page" },
    readyTime: 15,
    stockPhotos: [],
    clientTips: [],
    rowNames: {},
    groupId: "sci_docs_1_template_variants",
    optionKeys: {
      sco_bw_a4: "bw.a4",
      sco_bw_short: "bw.short",
      sco_light_a4: "light.a4",
      sco_full_long: "full.long",
    },
    shopConfirmed: true,
    priceCheck: { required: true, submittedAt: "2026-12-06T00:00:00.000Z", targetBy: "2026-12-06", flags: [] },
  },
  productionTime: { mode: "same_day", hours: 0.25 },
  productionTimeReview: { required: false, reasons: [], message: null },
  reviewStatus: "pending",
  reviewReason: null,
  reviewedAt: null,
  hasApprovedVersion: false,
  supplierId: "supplier_1",
  supplierServiceId: "service_documents",
  subcategoryCode: "document_printing",
  name: "Document printing",
  description: "A4, Short, Long, A3 · B&W or colour",
  basePriceMinor: 300,
  pricingUnit: "per_page",
  packageQty: null,
  minimumOrderQuantity: null,
  unitName: "page",
  minimumOrderPieces: null,
  table: {
    rowHeader: "Per page",
    rows: [
      { key: "bw", label: "B&W", hint: "black text", shopName: null },
      { key: "light", label: "Light colour", hint: null, shopName: null },
      { key: "full", label: "Full colour", hint: null, shopName: null },
    ],
    columns: [
      { key: "a4", label: "A4", hint: null },
      { key: "short", label: "Short", hint: null },
      { key: "long", label: "Long", hint: null },
      { key: "a3", label: "A3", hint: null },
    ],
    extraAxis: null,
  },
  express: false,
  turnaroundMode: "override",
  turnaroundMinutes: 15,
  turnaroundHours: 0.25,
  fileFormatMode: "inherit",
  acceptedFormats: [
    { code: "canva_link", displayName: "Canva link", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "google_drive", displayName: "Google Drive", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "pdf", displayName: "PDF", inputKind: "file", extensions: ["pdf"], mimeTypes: ["application/pdf"], active: true },
    { code: "png", displayName: "PNG", inputKind: "file", extensions: ["png"], mimeTypes: ["image/png"], active: true },
  ],
  active: true,
  suspendReason: null,
  suspendedAt: null,
  version: 1,
  photos: [],
  optionGroups: [
    {
      id: "sci_docs_1_template_variants",
      name: "Option",
      kind: "spec",
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_bw_a4",
          label: "B&W / A4",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "bw.a4", axes: { row: "bw", column: "a4" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "sco_bw_short",
          label: "B&W / Short",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "bw.short", axes: { row: "bw", column: "short" } },
          active: true,
          sortOrder: 1,
        },
        {
          id: "sco_light_a4",
          label: "Light colour / A4",
          priceModifierMinor: 500,
          specBinding: { fieldCode: "add_products_box", value: "light.a4", axes: { row: "light", column: "a4" } },
          active: true,
          sortOrder: 2,
        },
        {
          id: "sco_full_long",
          label: "Full colour / Long",
          priceModifierMinor: 1500,
          specBinding: { fieldCode: "add_products_box", value: "full.long", axes: { row: "full", column: "long" } },
          active: true,
          sortOrder: 3,
        },
      ],
    },
  ],
  updatedAt: "2026-12-06T00:00:00.000Z",
};

const FLYERS_ITEM = {
  id: "sci_flyers_1",
  supplierId: "supplier_1",
  supplierServiceId: "service_marketing",
  subcategoryCode: "flyers",
  name: "Flyers",
  description: "A6 to A4, one or two sides",
  basePriceMinor: 35000,
  pricingUnit: "per_package",
  packageQty: 100,
  minimumOrderQuantity: 2,
  unitName: "pack",
  minimumOrderPieces: 200,
  table: {
    rowHeader: "Size",
    rows: [
      { key: "a6", label: "A6", hint: "postcard size", shopName: null },
      { key: "a5", label: "A5", hint: "half of A4", shopName: null },
    ],
    columns: [
      { key: "one_side", label: "One side", hint: null },
      { key: "two_sides", label: "Two sides", hint: null },
    ],
    extraAxis: null,
  },
  acceptedFormats: [
    { code: "pdf", displayName: "PDF", inputKind: "file" },
    { code: "canva_link", displayName: "Canva link", inputKind: "url" },
  ],
  active: true,
  reviewStatus: "approved",
  version: 1,
  photos: [],
  optionGroups: [
    {
      id: "grp_flyers",
      name: "Option",
      kind: "spec",
      required: true,
      sortOrder: 0,
      options: [
        {
          id: "o1",
          label: "A6 / One side",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "a6.one_side", axes: { row: "a6", column: "one_side" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "o2",
          label: "A6 / Two sides",
          priceModifierMinor: 13000,
          specBinding: { fieldCode: "add_products_box", value: "a6.two_sides", axes: { row: "a6", column: "two_sides" } },
          active: true,
          sortOrder: 1,
        },
      ],
    },
  ],
};

/** Real `ap_stickers` response shape from `gridgo-api` `origin/dev`. */
const STICKERS_ITEM = {
  id: "sci_stickers_1",
  supplierId: "supplier_1",
  supplierServiceId: "service_marketing",
  subcategoryCode: "stickers_packaging_labels",
  name: "Stickers & labels",
  description: "Sheets, vinyl, die-cut",
  basePriceMinor: 2500,
  pricingUnit: "per_unit",
  packageQty: null,
  minimumOrderQuantity: 1,
  unitName: "sheet",
  minimumOrderPieces: 1,
  table: {
    rowHeader: "Sticker",
    rows: [
      { key: "matte_paper", label: "Matte paper", hint: "sticker paper", shopName: null },
      { key: "glossy_paper", label: "Glossy paper", hint: "sticker paper", shopName: null },
      { key: "vinyl", label: "Vinyl", hint: "waterproof", shopName: null },
      { key: "clear", label: "Clear", hint: "see-through", shopName: null },
    ],
    columns: [
      { key: "print_only", label: "Print only", hint: null },
      { key: "kiss_cut", label: "Kiss cut", hint: null },
      { key: "die_cut", label: "Die cut", hint: null },
    ],
    extraAxis: {
      key: "sheet_size",
      label: "Sheet size",
      values: [
        { key: "a4", label: "A4", hint: null },
        { key: "a3", label: "A3", hint: null },
      ],
    },
  },
  active: true,
  version: 1,
  photos: [],
  optionGroups: [
    {
      id: "grp_stk",
      name: "Option",
      kind: "spec",
      required: true,
      sortOrder: 0,
      options: [
        {
          id: "s1",
          label: "A4 / Matte paper / Print only",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "matte_paper.print_only.a4", axes: { row: "matte_paper", column: "print_only", extra: "a4" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "s2",
          label: "A3 / Vinyl / Die cut",
          priceModifierMinor: 8500,
          specBinding: { fieldCode: "add_products_box", value: "vinyl.die_cut.a3", axes: { row: "vinyl", column: "die_cut", extra: "a3" } },
          active: true,
          sortOrder: 1,
        },
      ],
    },
  ],
};

const LEGACY_ITEM = {
  id: "sci_legacy",
  supplierId: "supplier_1",
  supplierServiceId: "service_marketing",
  subcategoryCode: "stickers",
  name: "Die-cut sticker",
  basePriceMinor: 2500,
  pricingUnit: "per_length",
  measureUnit: "m",
  active: true,
  version: 2,
  photos: [],
  optionGroups: [
    {
      id: "grp_finish",
      name: "Finish",
      kind: "spec",
      required: true,
      sortOrder: 0,
      options: [{ id: "gloss", label: "Gloss", priceModifierMinor: 0, active: true, sortOrder: 0 }],
    },
  ],
};

describe("listing price-table helpers", () => {
  it("normalizes Add products table fields and builds a Documents grid with Light/Full colour and empty cells", () => {
    const listing = normalizeListing(DOCUMENTS_ITEM)!;
    expect(hasPriceTable(listing)).toBe(true);
    expect(listing.unitName).toBe("page");
    expect(listing.minimumOrderPieces).toBeNull();
    expect(listing.addProductsExpress).toBe("documents");
    expect(listing.hasExpressPricing).toBe(false);
    expect(isExpressTableNotSoldYet(listing)).toBe(true);
    expect(listingBoardState(listing).label).toBe(EXPRESS_TABLE_NOT_SOLD_LABEL);

    const grid = buildPriceGrid(listing)!;
    expect(grid.rowHeader).toBe("Per page");
    expect(grid.columns.map((c) => c.key)).toEqual(["a4", "short", "long", "a3"]);
    expect(grid.sections).toHaveLength(1);
    expect(grid.pricedCount).toBe(4);
    expect(grid.totalCells).toBe(12);
    expect(grid.unplacedCount).toBe(0);

    const [bw, light, full] = grid.sections[0]!.rows;
    expect(bw!.row.label).toBe("B&W");
    expect(bw!.cells[0]).toMatchObject({ offered: true, priceMinor: 300, optionKey: "bw.a4" });
    expect(bw!.cells[2]).toEqual({ offered: false });
    expect(bw!.cells[3]).toEqual({ offered: false });
    expect(light!.row.label).toBe("Light colour");
    expect(light!.cells[0]).toMatchObject({ offered: true, priceMinor: 800, optionKey: "light.a4" });
    expect(full!.row.label).toBe("Full colour");
    expect(full!.cells[2]).toMatchObject({ offered: true, priceMinor: 1800, optionKey: "full.long" });
    expect(full!.cells[3]).toEqual({ offered: false });

    expect(priceLine(listing)).toBe("From ₱3.00 per page");
    expect(specSummary(listing)).toBe("Price table · 4 of 12 offered");
  });

  it("treats S3 Express-priced Documents and Plans tables as live/Express once express:true and expressPricing rows arrive", () => {
    const docsS3 = normalizeListing({
      ...DOCUMENTS_ITEM,
      express: true,
      reviewStatus: "approved",
      expressPricing: { a4: { bw: 300, light: 800 }, long: { full: 1800 } },
    })!;
    expect(docsS3.hasExpressPricing).toBe(true);
    expect(isExpressTableNotSoldYet(docsS3)).toBe(false);
    expect(listingBoardState(docsS3).label).toBe("On the board");

    const plansS3 = normalizeListing({
      ...DOCUMENTS_ITEM,
      id: "sci_plans_s3",
      template: { ...DOCUMENTS_ITEM.template, addProductsExpress: "plans" },
      express: true,
      reviewStatus: "approved",
      expressPricing: { plans: { whiteprint: { a0: { bw: 6000 }, "36x42": { bw: 6000 } } } },
    })!;
    expect(plansS3.hasExpressPricing).toBe(true);
    expect(isExpressTableNotSoldYet(plansS3)).toBe(false);
    expect(listingBoardState(plansS3).label).toBe("On the board");

    // express:true with no Express price rows still counts as not sold yet (mirrors S3 approvedExpressTable).
    const docsNoRows = normalizeListing({
      ...DOCUMENTS_ITEM,
      express: true,
      reviewStatus: "approved",
    })!;
    expect(docsNoRows.hasExpressPricing).toBe(false);
    expect(isExpressTableNotSoldYet(docsNoRows)).toBe(true);
    expect(listingBoardState(docsNoRows).label).toBe(EXPRESS_TABLE_NOT_SOLD_LABEL);

    // Taken down still wins over not-sold-yet.
    const takenDown = normalizeListing({
      ...DOCUMENTS_ITEM,
      suspendReason: "Wrong prices",
    })!;
    expect(listingBoardState(takenDown).label).toBe("Taken down");
  });

  it("formats peso cell prices consistently via formatPhp with unit suffixes", () => {
    expect(formatCellPrice(300, { unitName: "page", pricingUnit: "per_page", packageQty: null })).toBe("₱3.00 /page");
    expect(formatCellPrice(48000, { unitName: "pack", pricingUnit: "per_package", packageQty: 100 })).toBe(
      "₱480.00 per pack of 100",
    );
    expect(formatCellPrice(35000, { unitName: "box", pricingUnit: "per_package", packageQty: 100 })).toBe(
      "₱350.00 per box of 100",
    );
    expect(formatCellPrice(240000, { unitName: "dozen", pricingUnit: "per_package", packageQty: 12 })).toBe(
      "₱2,400.00 per dozen",
    );
    expect(formatCellPrice(2500, { unitName: "sheet", pricingUnit: "per_unit", packageQty: null })).toBe(
      "₱25.00 /sheet",
    );
    expect(formatCellPrice(5000, { unitName: "set", pricingUnit: "per_unit", packageQty: null })).toBe("₱50.00 /set");
    expect(formatCellPrice(25000, { unitName: "shirt", pricingUnit: "per_unit", packageQty: null })).toBe(
      "₱250.00 /shirt",
    );
    expect(formatCellPrice(150000, { unitName: "ream", pricingUnit: "per_package", packageQty: 500 })).toBe(
      "₱1,500.00 per ream of 500",
    );
    expect(formatCellPrice(15000, { unitName: "roll", pricingUnit: "per_unit", packageQty: null })).toBe(
      "₱150.00 /roll",
    );
    expect(cellUnitSuffix({ unitName: "pc", pricingUnit: "per_unit", packageQty: null })).toBe("/pc");
  });

  it("formats pack minimums in pieces with pack counts and non-pack minimums in the listing's unit", () => {
    const flyers = normalizeListing(FLYERS_ITEM)!;
    expect(unitDisplayName(flyers)).toBe("Pack of 100");
    expect(unitLine(flyers)).toBe("per pack of 100");
    expect(minimumOrderLine(flyers)).toBe("200 pieces (2 packs of 100)");
    expect(priceTableSummary(flyers)).toBe("Price table · 2 of 4 offered · Min 200 pieces");

    expect(
      unitDisplayName({ unitName: "box", pricingUnit: "per_package", packageQty: 100 }),
    ).toBe("Box of 100");
    expect(
      minimumOrderLine({
        unitName: "box",
        pricingUnit: "per_package",
        packageQty: 100,
        minimumOrderQuantity: 1,
        minimumOrderPieces: 100,
      }),
    ).toBe("100 pieces (1 box of 100)");
    expect(
      minimumOrderLine({
        unitName: "dozen",
        pricingUnit: "per_package",
        packageQty: 12,
        minimumOrderQuantity: 2,
        minimumOrderPieces: 24,
      }),
    ).toBe("24 pieces (2 dozen)");
    expect(
      minimumOrderLine({
        unitName: "sheet",
        pricingUnit: "per_unit",
        packageQty: null,
        minimumOrderQuantity: 1,
        minimumOrderPieces: 1,
      }),
    ).toBe("1 sheet");
    expect(
      minimumOrderLine({
        unitName: "roll",
        pricingUnit: "per_unit",
        packageQty: null,
        minimumOrderQuantity: 5,
        minimumOrderPieces: 5,
      }),
    ).toBe("5 rolls");
    expect(
      minimumOrderLine({
        unitName: "shirt",
        pricingUnit: "per_unit",
        packageQty: null,
        minimumOrderQuantity: 12,
        minimumOrderPieces: 12,
      }),
    ).toBe("12 shirts");
    expect(
      minimumOrderLine({
        unitName: "pc",
        pricingUnit: "per_unit",
        packageQty: null,
        minimumOrderQuantity: 150,
        minimumOrderPieces: 150,
      }),
    ).toBe("150 pieces");
    expect(
      minimumOrderLine({
        unitName: "page",
        pricingUnit: "per_page",
        packageQty: null,
        minimumOrderQuantity: null,
        minimumOrderPieces: null,
      }),
    ).toBe("No minimum");
  });

  it("splits accepted formats into uploaded files and links from server inputKind", () => {
    const docs = normalizeListing(DOCUMENTS_ITEM)!;
    expect(splitAcceptedFormats(docs)).toEqual({
      files: ["PDF", "PNG"],
      links: ["Canva link", "Google Drive"],
    });
  });

  it("builds separate sections for the real Stickers extraAxis shape (rowHeader Sticker, extraAxis key sheet_size)", () => {
    const stickers = normalizeListing(STICKERS_ITEM)!;
    const grid = buildPriceGrid(stickers)!;
    expect(grid.rowHeader).toBe("Sticker");
    expect(grid.extraAxisLabel).toBe("Sheet size");
    expect(grid.sections.map((s) => s.extraLabel)).toEqual(["A4", "A3"]);
    expect(grid.pricedCount).toBe(2);
    expect(grid.totalCells).toBe(24);
    expect(grid.unplacedCount).toBe(0);
    expect(grid.sections[0]!.rows[0]!.cells[0]).toMatchObject({ offered: true, priceMinor: 2500 });
    expect(grid.sections[0]!.rows[2]!.cells[2]).toEqual({ offered: false });
    expect(grid.sections[1]!.rows[2]!.cells[2]).toMatchObject({ offered: true, priceMinor: 11000 });
    expect(priceTableSummary(stickers)).toBe("Price table · 2 of 24 offered · Min 1 sheet");
  });

  it("counts active spec options that cannot be placed in the grid instead of dropping them silently", () => {
    const listing = normalizeListing({
      ...FLYERS_ITEM,
      optionGroups: [
        {
          id: "grp_flyers",
          name: "Option",
          kind: "spec",
          required: true,
          sortOrder: 0,
          options: [
            {
              id: "o1",
              label: "A6 / One side",
              priceModifierMinor: 0,
              specBinding: { fieldCode: "add_products_box", value: "a6.one_side", axes: { row: "a6", column: "one_side" } },
              active: true,
              sortOrder: 0,
            },
            {
              id: "o_bad_row",
              label: "Unknown / One side",
              priceModifierMinor: 5000,
              specBinding: { fieldCode: "add_products_box", value: "missing.one_side", axes: { row: "missing", column: "one_side" } },
              active: true,
              sortOrder: 1,
            },
            {
              id: "o_bad_extra",
              label: "Extra mismatch",
              priceModifierMinor: 7000,
              specBinding: { fieldCode: "add_products_box", value: "a6.two_sides.a4", axes: { row: "a6", column: "two_sides", extra: "a4" } },
              active: true,
              sortOrder: 2,
            },
            {
              id: "o_inactive",
              label: "Inactive option",
              priceModifierMinor: 9000,
              specBinding: null,
              active: false,
              sortOrder: 3,
            },
          ],
        },
      ],
    })!;
    const grid = buildPriceGrid(listing)!;
    expect(grid.pricedCount).toBe(1);
    expect(grid.unplacedCount).toBe(2);
  });

  it("formats shop-renamed rows alongside their canonical type and hint", () => {
    expect(
      rowHeaderText({ key: "blue_paper", label: "Blue paper", hint: null, shopName: "Blueprint" }),
    ).toEqual({ primary: "Blueprint", secondary: "Blue paper" });
    expect(
      rowHeaderText({ key: "whiteprint_bw", label: "Whiteprint", hint: "B&W lines", shopName: "Xerox" }),
    ).toEqual({ primary: "Xerox", secondary: "Whiteprint · B&W lines" });
    expect(
      rowHeaderText({ key: "whiteprint_colour", label: "Whiteprint", hint: "colour lines", shopName: null }),
    ).toEqual({ primary: "Whiteprint", secondary: "colour lines" });
  });

  it("leaves older listings without a table completely unchanged", () => {
    const legacy = normalizeListing(LEGACY_ITEM)!;
    expect(hasPriceTable(legacy)).toBe(false);
    expect(buildPriceGrid(legacy)).toBeNull();
    expect(priceTableSummary(legacy)).toBeNull();
    expect(unitLine(legacy)).toBe("per m");
    expect(priceLine(legacy)).toBe("₱25.00 per m");
    expect(specSummary(legacy)).toBe("Finish: Gloss");
  });

  it("records unit and minimum changes on table revisions in listingChanges", () => {
    const live = normalizeListing(FLYERS_ITEM)!;
    const draft = normalizeListing({
      ...FLYERS_ITEM,
      unitName: "pc",
      pricingUnit: "per_unit",
      packageQty: null,
      minimumOrderQuantity: 150,
      minimumOrderPieces: 150,
    })!;
    const changes = listingChanges(live, draft);
    expect(changes).toContainEqual({
      label: "Price",
      before: "From ₱350.00 per pack of 100",
      after: "From ₱350.00 per piece",
    });
    expect(changes).toContainEqual({
      label: "Minimum order",
      before: "200 pieces (2 packs of 100)",
      after: "150 pieces",
    });
  });
});
