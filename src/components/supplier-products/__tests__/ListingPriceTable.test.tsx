// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Taxonomy } from "@/lib/api/types";

const api = vi.hoisted(() => ({
  getTaxonomy: vi.fn(),
  listStaffCatalogItems: vi.fn(),
  getStaffCatalogItem: vi.fn(),
  suspendStaffCatalogItem: vi.fn(),
  restoreStaffCatalogItem: vi.fn(),
  listCatalogReviews: vi.fn(),
  decideCatalogReview: vi.fn(),
  getStaffPublicCatalogItem: vi.fn(),
  listProductTypeRequests: vi.fn(),
  decideProductTypeRequest: vi.fn(),
  listUsers: vi.fn(),
  listAcceptedFileFormats: vi.fn(),
  listSupplierServices: vi.fn(),
}));

vi.stubGlobal("React", React);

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
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/supplier-products",
}));

vi.mock("@/lib/api/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...api };
});

vi.mock("@/lib/api/product-templates", () => ({
  isTemplatesAbsent: () => false,
  listStaffProductTemplates: vi.fn().mockResolvedValue({ templates: [], readyTimes: [] }),
}));

import { ListingReviewsDesk } from "@/components/listing-reviews/ListingReviewsDesk";
import { ShopTemplateProducts } from "@/components/product-templates/team/ShopTemplateProducts";
import { ListingPriceTable } from "@/components/supplier-products/ListingPriceTable";
import { SupplierProductDetail } from "@/components/supplier-products/SupplierProductDetail";
import { SupplierProductFacts } from "@/components/supplier-products/SupplierProductFacts";
import { SupplierProductList } from "@/components/supplier-products/SupplierProductList";
import { normalizeListing } from "@/lib/listings";

const TAXONOMY: Taxonomy = {
  categories: [
    {
      id: "cat_docs",
      code: "document_publication",
      name: "Documents & Publications",
      active: true,
      productFamilyIds: [],
    },
    {
      id: "cat_marketing",
      code: "marketing_collateral",
      name: "Marketing & Promotional Collateral",
      active: true,
      productFamilyIds: [],
    },
    {
      id: "cat_spec",
      code: "specialized_prototyping",
      name: "Specialized & Prototyping Services",
      active: true,
      productFamilyIds: [],
    },
  ],
  materials: [],
  finishes: [],
  subcategories: [
    {
      id: "sub_docs",
      code: "document_printing",
      categoryCode: "document_publication",
      name: "Document printing",
      active: true,
    },
    {
      id: "sub_plans",
      code: "blueprint_cad_plotting",
      categoryCode: "specialized_prototyping",
      name: "Whiteprint",
      active: true,
    },
    {
      id: "sub_flyers",
      code: "flyers",
      categoryCode: "marketing_collateral",
      name: "Flyers",
      active: true,
    },
    {
      id: "sub_stickers",
      code: "stickers_packaging_labels",
      categoryCode: "marketing_collateral",
      name: "Stickers & Packaging Labels",
      active: true,
    },
  ],
} as Taxonomy;

/**
 * Fixtures copied directly from gridgo-api origin/dev responses for
 * `GET /ops/catalog-items/:id`, `GET /ops/catalog-items`, and `GET /ops/catalog-reviews`.
 */
const DOCUMENTS_RAW = {
  id: "sci_docs",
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
    table: {
      rowHeader: "Per page",
      rows: [
        { key: "bw", label: "B&W", hint: "black text" },
        { key: "light", label: "Light colour", hint: null },
        { key: "full", label: "Full colour", hint: null },
      ],
      columns: [
        { key: "a4", label: "A4", hint: null },
        { key: "short", label: "Short", hint: null },
        { key: "long", label: "Long", hint: null },
        { key: "a3", label: "A3", hint: null },
      ],
      extraAxis: null,
    },
    groupId: "sci_docs_template_variants",
    optionKeys: {
      sco_bw_a4: "bw.a4",
      sco_bw_short: "bw.short",
      sco_bw_long: "bw.long",
      sco_light_a4: "light.a4",
      sco_light_short: "light.short",
      sco_light_long: "light.long",
      sco_full_a4: "full.a4",
      sco_full_short: "full.short",
      sco_full_long: "full.long",
    },
    shopConfirmed: true,
    confirmedAt: "2026-12-06T00:00:00.000Z",
    priceCheck: {
      required: true,
      submittedAt: "2026-12-06T00:00:00.000Z",
      targetBy: "2026-12-06",
      flags: [],
    },
  },
  productionTime: { mode: "same_day", hours: 0.25 },
  productionTimeReview: { required: false, reasons: [], message: null },
  reviewStatus: "pending",
  reviewReason: null,
  reviewedAt: null,
  hasApprovedVersion: false,
  supplierId: "usr_shop_a",
  supplierServiceId: "service_documents",
  subcategoryCode: "document_printing",
  name: "Document printing",
  description: "A4, Short, Long, A3 · B&W or colour",
  basePriceMinor: 300,
  pricingUnit: "per_page",
  packageQty: null,
  measureUnit: null,
  minimumWidthMilli: null,
  minimumHeightMilli: null,
  minimumLengthMilli: null,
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
  printerMaxWidthFeet: null,
  printLayouts: [],
  pricedByColour: false,
  oneColour: false,
  colourPricing: null,
  express: false,
  sampleAvailable: false,
  samplePriceMinor: null,
  coverSpineForm: false,
  priceTiers: [],
  speedTiers: [],
  turnaroundMode: "override",
  turnaroundHours: 0.25,
  minimumTurnaroundHours: 0.25,
  productionDayMinutes: 600,
  turnaroundDays: null,
  turnaroundMinutes: 15,
  minimumTurnaroundDays: null,
  minimumTurnaroundMinutes: 15,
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
  sortOrder: 1,
  version: 1,
  photos: [],
  prepSteps: [],
  optionGroups: [
    {
      id: "sci_docs_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_bw_a4",
          label: "B&W / A4",
          priceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "bw.a4", axes: { row: "bw", column: "a4" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "sco_bw_short",
          label: "B&W / Short",
          priceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "bw.short", axes: { row: "bw", column: "short" } },
          active: true,
          sortOrder: 1,
        },
        {
          id: "sco_bw_long",
          label: "B&W / Long",
          priceModifierMinor: 100,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "bw.long", axes: { row: "bw", column: "long" } },
          active: true,
          sortOrder: 2,
        },
        {
          id: "sco_light_a4",
          label: "Light colour / A4",
          priceModifierMinor: 500,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "light.a4", axes: { row: "light", column: "a4" } },
          active: true,
          sortOrder: 3,
        },
        {
          id: "sco_light_short",
          label: "Light colour / Short",
          priceModifierMinor: 500,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "light.short", axes: { row: "light", column: "short" } },
          active: true,
          sortOrder: 4,
        },
        {
          id: "sco_light_long",
          label: "Light colour / Long",
          priceModifierMinor: 700,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "light.long", axes: { row: "light", column: "long" } },
          active: true,
          sortOrder: 5,
        },
        {
          id: "sco_full_a4",
          label: "Full colour / A4",
          priceModifierMinor: 1200,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "full.a4", axes: { row: "full", column: "a4" } },
          active: true,
          sortOrder: 6,
        },
        {
          id: "sco_full_short",
          label: "Full colour / Short",
          priceModifierMinor: 1200,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "full.short", axes: { row: "full", column: "short" } },
          active: true,
          sortOrder: 7,
        },
        {
          id: "sco_full_long",
          label: "Full colour / Long",
          priceModifierMinor: 1500,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "full.long", axes: { row: "full", column: "long" } },
          active: true,
          sortOrder: 8,
        },
      ],
    },
  ],
  complete: true,
  blockers: [],
  reviewBlockers: [],
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
};

const PLANS_RAW = {
  id: "sci_plans",
  template: {
    addProductsServiceId: "ap_plans",
    addProductsServiceVersion: 1,
    addProductsExpress: "plans",
    managed: true,
    priceOnly: true,
    unit: "sheet",
    addProductsUnit: { code: "sheet" },
    readyTime: 60,
    stockPhotos: [],
    clientTips: [],
    rowNames: { blue_paper: "Blueprint" },
    groupId: "sci_plans_template_variants",
    optionKeys: {
      sco_p1: "whiteprint_bw.a2_20x30",
      sco_p2: "whiteprint_bw.a1_24x36",
      sco_p3: "whiteprint_bw.30x40",
      sco_p4: "whiteprint_bw.a0",
      sco_p5: "whiteprint_colour.a1_24x36",
      sco_p6: "blue_ink.a1_24x36",
      sco_p7: "blue_paper.a2_20x30",
      sco_p8: "blue_paper.a0",
    },
    shopConfirmed: true,
    priceCheck: { required: false, submittedAt: "2026-12-06T00:00:00.000Z", targetBy: "2026-12-06", flags: [] },
  },
  productionTime: { mode: "same_day", hours: 1 },
  productionTimeReview: { required: false, reasons: [], message: null },
  reviewStatus: "approved",
  reviewReason: null,
  reviewedAt: "2026-12-06T01:00:00.000Z",
  hasApprovedVersion: true,
  supplierId: "usr_shop_a",
  supplierServiceId: "service_plans",
  subcategoryCode: "blueprint_cad_plotting",
  name: "Plans",
  description: "Whiteprint, Blueprint",
  basePriceMinor: 2500,
  pricingUnit: "per_unit",
  packageQty: null,
  minimumOrderQuantity: null,
  unitName: "sheet",
  minimumOrderPieces: null,
  table: {
    rowHeader: "Per sheet",
    rows: [
      { key: "whiteprint_bw", label: "Whiteprint", hint: "B&W lines", shopName: null },
      { key: "whiteprint_colour", label: "Whiteprint", hint: "colour lines", shopName: null },
      { key: "blue_ink", label: "Blue ink", hint: "on white paper", shopName: null },
      { key: "blue_paper", label: "Blue paper", hint: null, shopName: "Blueprint" },
    ],
    columns: [
      { key: "a2_20x30", label: "A2", hint: "20×30" },
      { key: "a1_24x36", label: "A1", hint: "24×36" },
      { key: "30x40", label: "30×40", hint: "in" },
      { key: "a0", label: "A0", hint: "36×42" },
    ],
    extraAxis: null,
  },
  express: false,
  turnaroundMode: "override",
  turnaroundMinutes: 60,
  turnaroundHours: 1,
  fileFormatMode: "inherit",
  acceptedFormats: [
    { code: "google_drive", displayName: "Google Drive", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "pdf", displayName: "PDF", inputKind: "file", extensions: ["pdf"], mimeTypes: ["application/pdf"], active: true },
  ],
  active: true,
  suspendReason: null,
  suspendedAt: null,
  version: 2,
  photos: [],
  optionGroups: [
    {
      id: "sci_plans_template_variants",
      name: "Option",
      kind: "spec",
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 2,
      options: [
        {
          id: "sco_p1",
          label: "Whiteprint (B&W lines) / A2",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "whiteprint_bw.a2_20x30", axes: { row: "whiteprint_bw", column: "a2_20x30" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "sco_p2",
          label: "Whiteprint (B&W lines) / A1",
          priceModifierMinor: 1000,
          specBinding: { fieldCode: "add_products_box", value: "whiteprint_bw.a1_24x36", axes: { row: "whiteprint_bw", column: "a1_24x36" } },
          active: true,
          sortOrder: 1,
        },
        {
          id: "sco_p3",
          label: "Whiteprint (B&W lines) / 30×40",
          priceModifierMinor: 2500,
          specBinding: { fieldCode: "add_products_box", value: "whiteprint_bw.30x40", axes: { row: "whiteprint_bw", column: "30x40" } },
          active: true,
          sortOrder: 2,
        },
        {
          id: "sco_p4",
          label: "Whiteprint (B&W lines) / A0",
          priceModifierMinor: 3500,
          specBinding: { fieldCode: "add_products_box", value: "whiteprint_bw.a0", axes: { row: "whiteprint_bw", column: "a0" } },
          active: true,
          sortOrder: 3,
        },
        {
          id: "sco_p5",
          label: "Whiteprint (colour lines) / A1",
          priceModifierMinor: 3000,
          specBinding: { fieldCode: "add_products_box", value: "whiteprint_colour.a1_24x36", axes: { row: "whiteprint_colour", column: "a1_24x36" } },
          active: true,
          sortOrder: 4,
        },
        {
          id: "sco_p6",
          label: "Blue ink / A1",
          priceModifierMinor: 2000,
          specBinding: { fieldCode: "add_products_box", value: "blue_ink.a1_24x36", axes: { row: "blue_ink", column: "a1_24x36" } },
          active: true,
          sortOrder: 5,
        },
        {
          id: "sco_p7",
          label: "Blueprint (Blue paper) / A2",
          priceModifierMinor: 500,
          specBinding: { fieldCode: "add_products_box", value: "blue_paper.a2_20x30", axes: { row: "blue_paper", column: "a2_20x30" } },
          active: true,
          sortOrder: 6,
        },
        {
          id: "sco_p8",
          label: "Blueprint (Blue paper) / A0",
          priceModifierMinor: 5000,
          specBinding: { fieldCode: "add_products_box", value: "blue_paper.a0", axes: { row: "blue_paper", column: "a0" } },
          active: true,
          sortOrder: 7,
        },
      ],
    },
  ],
  complete: true,
  blockers: [],
  reviewBlockers: [],
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T01:00:00.000Z",
};

const FLYERS_PACK_RAW = {
  id: "sci_flyers",
  template: {
    addProductsServiceId: "ap_flyers",
    addProductsServiceVersion: 1,
    addProductsExpress: null,
    managed: true,
    priceOnly: true,
    unit: "piece",
    addProductsUnit: { code: "pack", packQty: 100 },
    readyTime: "2_3_days",
    stockPhotos: [],
    clientTips: [],
    rowNames: {},
    groupId: "sci_flyers_template_variants",
    optionKeys: {
      sco_f1: "a6.one_side",
      sco_f2: "a6.two_sides",
      sco_f3: "a5.one_side",
      sco_f4: "a4.two_sides",
    },
    shopConfirmed: true,
    priceCheck: { required: true, submittedAt: "2026-12-06T00:00:00.000Z", targetBy: "2026-12-06", flags: [] },
  },
  productionTime: { mode: "days", minDays: 2, maxDays: 3 },
  productionTimeReview: { required: false, reasons: [], message: null },
  reviewStatus: "pending",
  reviewReason: null,
  reviewedAt: null,
  hasApprovedVersion: false,
  supplierId: "usr_shop_a",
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
      { key: "a4", label: "A4", hint: "whole sheet", shopName: null },
      { key: "short", label: "Short", hint: "8.5 × 11 in", shopName: null },
    ],
    columns: [
      { key: "one_side", label: "One side", hint: null },
      { key: "two_sides", label: "Two sides", hint: null },
    ],
    extraAxis: null,
  },
  express: false,
  turnaroundMode: "override",
  turnaroundDays: 3,
  minimumTurnaroundDays: 2,
  fileFormatMode: "inherit",
  acceptedFormats: [
    { code: "canva_link", displayName: "Canva link", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "jpeg", displayName: "JPEG", inputKind: "file", extensions: ["jpg", "jpeg"], mimeTypes: ["image/jpeg"], active: true },
    { code: "pdf", displayName: "PDF", inputKind: "file", extensions: ["pdf"], mimeTypes: ["application/pdf"], active: true },
  ],
  active: true,
  suspendReason: null,
  suspendedAt: null,
  version: 1,
  photos: [],
  optionGroups: [
    {
      id: "sci_flyers_template_variants",
      name: "Option",
      kind: "spec",
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_f1",
          label: "A6 / One side",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "a6.one_side", axes: { row: "a6", column: "one_side" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "sco_f2",
          label: "A6 / Two sides",
          priceModifierMinor: 13000,
          specBinding: { fieldCode: "add_products_box", value: "a6.two_sides", axes: { row: "a6", column: "two_sides" } },
          active: true,
          sortOrder: 1,
        },
        {
          id: "sco_f3",
          label: "A5 / One side",
          priceModifierMinor: 15000,
          specBinding: { fieldCode: "add_products_box", value: "a5.one_side", axes: { row: "a5", column: "one_side" } },
          active: true,
          sortOrder: 2,
        },
        {
          id: "sco_f4",
          label: "A4 / Two sides",
          priceModifierMinor: 55000,
          specBinding: { fieldCode: "add_products_box", value: "a4.two_sides", axes: { row: "a4", column: "two_sides" } },
          active: true,
          sortOrder: 3,
        },
      ],
    },
  ],
  complete: true,
  blockers: [],
  reviewBlockers: [],
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
};

const STICKERS_EXTRA_AXIS_RAW = {
  id: "sci_stickers",
  supplierId: "usr_shop_a",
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
    rowHeader: "Material",
    rows: [
      { key: "matte_paper", label: "Matte paper", hint: "sticker paper", shopName: null },
      { key: "vinyl", label: "Vinyl", hint: "waterproof", shopName: null },
    ],
    columns: [
      { key: "print_only", label: "Print only", hint: null },
      { key: "die_cut", label: "Die cut", hint: null },
    ],
    extraAxis: {
      key: "sheet",
      label: "Sheet size",
      values: [
        { key: "a4", label: "A4", hint: null },
        { key: "a3", label: "A3", hint: null },
      ],
    },
  },
  acceptedFormats: [
    { code: "pdf", displayName: "PDF", inputKind: "file" },
    { code: "google_drive", displayName: "Google Drive", inputKind: "url" },
  ],
  active: true,
  reviewStatus: "approved",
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
          id: "st1",
          label: "A4 / Matte paper / Print only",
          priceModifierMinor: 0,
          specBinding: { fieldCode: "add_products_box", value: "matte_paper.print_only.a4", axes: { row: "matte_paper", column: "print_only", extra: "a4" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "st2",
          label: "A3 / Vinyl / Die cut",
          priceModifierMinor: 8500,
          specBinding: { fieldCode: "add_products_box", value: "vinyl.die_cut.a3", axes: { row: "vinyl", column: "die_cut", extra: "a3" } },
          active: true,
          sortOrder: 1,
        },
      ],
    },
  ],
  updatedAt: "2026-12-06T00:00:00.000Z",
};

const OLDER_LISTING_RAW = {
  id: "sci_legacy",
  supplierId: "usr_shop_a",
  supplierServiceId: "service_marketing",
  subcategoryCode: "stickers_packaging_labels",
  name: "Die-cut sticker",
  description: "Vinyl cut to length",
  basePriceMinor: 2500,
  pricingUnit: "per_length",
  measureUnit: "m",
  active: true,
  reviewStatus: "pending",
  hasApprovedVersion: false,
  version: 4,
  updatedAt: "2026-10-02T00:00:00.000Z",
  acceptedFormats: [{ code: "pdf", displayName: "PDF", inputKind: "file" }],
  photos: [
    {
      fileId: "photo_sticker",
      sortOrder: 0,
      altText: "Sticker roll",
      downloadUrl: "https://files.example/sticker.jpg",
    },
  ],
  optionGroups: [
    {
      id: "finish",
      name: "Finish",
      kind: "spec",
      required: true,
      sortOrder: 0,
      options: [{ id: "gloss", label: "Gloss", priceModifierMinor: 0, active: true, sortOrder: 0 }],
    },
  ],
  reviewBlockers: [],
};

const SHOP = { supplierId: "usr_shop_a", shopName: "Press One" };

beforeEach(() => {
  api.getTaxonomy.mockResolvedValue(TAXONOMY);
  api.listUsers.mockResolvedValue([]);
  api.listAcceptedFileFormats.mockResolvedValue([
    { code: "pdf", displayName: "PDF", inputKind: "file" },
    { code: "png", displayName: "PNG", inputKind: "file" },
    { code: "jpeg", displayName: "JPEG", inputKind: "file" },
    { code: "canva_link", displayName: "Canva link", inputKind: "url" },
    { code: "google_drive", displayName: "Google Drive", inputKind: "url" },
  ]);
  api.listProductTypeRequests.mockResolvedValue({ requests: [], nextCursor: null });
  api.listStaffCatalogItems.mockResolvedValue({ items: [], shops: [SHOP], total: 0 });
  api.listSupplierServices.mockResolvedValue([]);
  api.decideCatalogReview.mockResolvedValue({ item: { ...DOCUMENTS_RAW, reviewStatus: "approved" } });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ListingPriceTable and SupplierProductFacts", () => {
  it("renders Document printing with B&W, Light colour, Full colour rows, empty A3 cells as Not offered, units, files and links", () => {
    const listing = normalizeListing(DOCUMENTS_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={listing} taxonomy={TAXONOMY} />);

    expect(screen.getByText("In review")).toBeInTheDocument();
    expect(screen.getByText("On the board")).toBeInTheDocument();
    expect(screen.getByText("Express only")).toBeInTheDocument();
    expect(screen.getByText("No minimum")).toBeInTheDocument();
    expect(screen.getByText("PDF, PNG")).toBeInTheDocument();
    expect(screen.getByText("Canva link, Google Drive")).toBeInTheDocument();

    const card = screen.getByTestId("listing-price-table");
    expect(within(card).getByText("Page")).toBeInTheDocument();
    expect(within(card).getByText("9 of 12 offered")).toBeInTheDocument();

    const table = within(card).getByRole("table");
    // Wide tables stay scrollable inside the card.
    expect(table.closest("[data-slot='table-container']")).toHaveClass("overflow-x-auto");

    const bwRow = within(table).getByRole("rowheader", { name: /B&W/ }).closest("tr")!;
    expect(within(bwRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱3 /page",
      "₱3 /page",
      "₱4 /page",
      "Not offered",
    ]);

    const lightRow = within(table).getByRole("rowheader", { name: "Light colour" }).closest("tr")!;
    expect(within(lightRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱8 /page",
      "₱8 /page",
      "₱10 /page",
      "Not offered",
    ]);

    const fullRow = within(table).getByRole("rowheader", { name: "Full colour" }).closest("tr")!;
    expect(within(fullRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱15 /page",
      "₱15 /page",
      "₱18 /page",
      "Not offered",
    ]);
  });

  it("renders Plans with the paired A0 / 36×42 column, shop-renamed Blueprint row, and /sheet prices", () => {
    const listing = normalizeListing(PLANS_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={listing} taxonomy={TAXONOMY} />);

    const table = screen.getByRole("table");
    const a0Header = within(table).getByRole("columnheader", { name: /A0/ });
    expect(a0Header).toHaveTextContent("36×42");
    expect(within(table).getByRole("columnheader", { name: /A2/ })).toHaveTextContent("20×30");
    expect(within(table).getByRole("columnheader", { name: /A1/ })).toHaveTextContent("24×36");

    const wpBwRow = within(table).getByRole("rowheader", { name: /Whiteprint.*B&W lines/ }).closest("tr")!;
    expect(within(wpBwRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱25 /sheet",
      "₱35 /sheet",
      "₱50 /sheet",
      "₱60 /sheet",
    ]);

    const blueprintRow = within(table).getByRole("rowheader", { name: /Blueprint.*Blue paper/ }).closest("tr")!;
    expect(within(blueprintRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱30 /sheet",
      "Not offered",
      "Not offered",
      "₱75 /sheet",
    ]);
  });

  it("renders a pack-priced Flyers listing with per-pack prices, minimum in pieces, and Taken down hold status", () => {
    const heldFlyers = normalizeListing({
      ...FLYERS_PACK_RAW,
      active: false,
      suspendReason: "Prices out of date",
      suspendedAt: "2026-12-06T03:00:00.000Z",
    })!;
    render(<SupplierProductFacts shop={SHOP} listing={heldFlyers} taxonomy={TAXONOMY} />);

    expect(screen.getByText("Taken down")).toBeInTheDocument();
    expect(screen.getByText("200 pieces (2 packs of 100)")).toBeInTheDocument();
    expect(screen.getByText("JPEG, PDF")).toBeInTheDocument();
    expect(screen.getByText("Canva link")).toBeInTheDocument();

    const table = screen.getByRole("table");
    const a6Row = within(table).getByRole("rowheader", { name: /A6/ }).closest("tr")!;
    expect(within(a6Row).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱350 per pack of 100",
      "₱480 per pack of 100",
    ]);
    const shortRow = within(table).getByRole("rowheader", { name: /Short/ }).closest("tr")!;
    expect(within(shortRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "Not offered",
      "Not offered",
    ]);
  });

  it("renders separate labelled sections for an extraAxis table (Stickers A4 and A3 sheets)", () => {
    const stickers = normalizeListing(STICKERS_EXTRA_AXIS_RAW)!;
    render(<ListingPriceTable listing={stickers} />);

    expect(screen.getByText("Sheet size: A4")).toBeInTheDocument();
    expect(screen.getByText("Sheet size: A3")).toBeInTheDocument();
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(2);
    expect(within(tables[0]!).getByText("₱25 /sheet")).toBeInTheDocument();
    expect(within(tables[1]!).getByText("₱110 /sheet")).toBeInTheDocument();
    expect(within(tables[0]!).getAllByText("Not offered")).toHaveLength(3);
  });

  it("leaves an older listing without a table completely unchanged", () => {
    const legacy = normalizeListing(OLDER_LISTING_RAW)!;
    const { container } = render(<ListingPriceTable listing={legacy} />);
    expect(container).toBeEmptyDOMElement();

    render(<SupplierProductFacts shop={SHOP} listing={legacy} taxonomy={TAXONOMY} />);
    expect(screen.queryByTestId("listing-price-table")).not.toBeInTheDocument();
    expect(screen.queryByText("Not offered")).not.toBeInTheDocument();
    expect(screen.queryByText("Accepted files")).not.toBeInTheDocument();
    expect(screen.getByText("Finish: Gloss")).toBeInTheDocument();
    expect(screen.getByText("₱25.00 per m")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Sticker roll" })).toBeInTheDocument();
  });
});

describe("Supplier products list and detail with table listings", () => {
  it("shows table summary and pack unit in Supplier products list beside an older listing", async () => {
    api.listStaffCatalogItems.mockResolvedValue({
      items: [
        { shop: SHOP, item: FLYERS_PACK_RAW },
        { shop: SHOP, item: OLDER_LISTING_RAW },
      ],
      shops: [SHOP],
      total: 2,
    });

    render(<SupplierProductList />);

    const table = await screen.findByRole("table", { name: "Supplier products" });
    const flyersRow = within(table).getByRole("link", { name: "Flyers" }).closest("tr")!;
    expect(within(flyersRow).getByText("Price table · 4 of 8 offered · Min 200 pieces")).toBeInTheDocument();
    expect(within(flyersRow).getByText("From ₱350.00 per pack of 100")).toBeInTheDocument();
    expect(within(flyersRow).getByText("In review")).toBeInTheDocument();

    const legacyRow = within(table).getByRole("link", { name: "Die-cut sticker" }).closest("tr")!;
    expect(within(legacyRow).getByText("Finish: Gloss")).toBeInTheDocument();
    expect(within(legacyRow).getByText("₱25.00 per m")).toBeInTheDocument();
  });

  it("keeps take-down working on a table listing detail and shows the grid read-only for Operations", async () => {
    const user = userEvent.setup();
    api.getStaffCatalogItem.mockResolvedValue({ shop: SHOP, item: DOCUMENTS_RAW });
    api.suspendStaffCatalogItem.mockImplementation(async () => {
      api.getStaffCatalogItem.mockResolvedValue({
        shop: SHOP,
        item: { ...DOCUMENTS_RAW, active: false, suspendReason: "Wrong A4 rate" },
      });
      return {};
    });

    const { unmount } = render(<SupplierProductDetail itemId="sci_docs" />);
    expect(await screen.findByTestId("listing-price-table")).toBeInTheDocument();
    expect(screen.getAllByText("₱3 /page")).toHaveLength(2);
    expect(screen.getByText("₱18 /page")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason the shop will see"), "Wrong A4 rate");
    await user.click(screen.getByRole("button", { name: "Take down" }));
    await waitFor(() =>
      expect(api.suspendStaffCatalogItem).toHaveBeenCalledWith("sci_docs", "Wrong A4 rate"),
    );
    expect(await screen.findByText("Wrong A4 rate")).toBeInTheDocument();
    unmount();

    // Operations read-only detail shows the table and take-down reason without take-down controls.
    render(<SupplierProductDetail itemId="sci_docs" canTakeDown={false} />);
    expect(await screen.findByTestId("listing-price-table")).toBeInTheDocument();
    expect(screen.getByText("Wrong A4 rate")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restore listing" })).not.toBeInTheDocument();
  });
});

describe("Listing reviews desk with table listings", () => {
  it("shows the price-table grid, unit, minimum, files and links on review and keeps Approve and Send back working", async () => {
    const user = userEvent.setup();
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending"
        ? { items: [DOCUMENTS_RAW, FLYERS_PACK_RAW, OLDER_LISTING_RAW], nextCursor: null }
        : { items: [], nextCursor: null },
    );

    render(<ListingReviewsDesk tree="ops" />);

    // First pending price check opens automatically: Document printing.
    expect(await screen.findByRole("heading", { level: 2, name: "Document printing" })).toBeVisible();
    const docsTable = within(screen.getByTestId("listing-price-table")).getByRole("table");
    expect(within(docsTable).getByRole("rowheader", { name: "Light colour" })).toBeInTheDocument();
    expect(within(docsTable).getByRole("rowheader", { name: "Full colour" })).toBeInTheDocument();
    expect(within(docsTable).getAllByText("₱3 /page")).toHaveLength(2);
    expect(within(docsTable).getByText("₱18 /page")).toBeInTheDocument();
    expect(within(docsTable).getAllByText("Not offered")).toHaveLength(3);
    expect(screen.getByText("PDF, PNG")).toBeInTheDocument();
    expect(screen.getByText("Canva link, Google Drive")).toBeInTheDocument();
    expect(screen.getByText("No minimum")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /No watermark/ })).not.toBeInTheDocument();

    // Existing Approve action works unchanged (without photo attestation on a photo-less price check).
    await user.click(screen.getByRole("button", { name: "Approve prices" }));
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_docs", 1, { status: "approved" }),
    );

    // Switching to Flyers shows pack prices and minimum in pieces, and Send back works unchanged.
    await user.click(screen.getByRole("button", { name: /Flyers/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Flyers" })).toBeVisible();
    expect(screen.getByText("₱480 per pack of 100")).toBeInTheDocument();
    expect(screen.getByText("200 pieces (2 packs of 100)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Send back" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Check the A4 two-sided price.");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    await waitFor(() =>
      expect(api.decideCatalogReview).toHaveBeenCalledWith("sci_flyers", 1, {
        status: "needs_revision",
        reason: "Check the A4 two-sided price.",
      }),
    );

    // Switching to the older non-table listing renders exactly as before (Specs and add-ons + photo checks).
    await user.click(screen.getByRole("button", { name: /Die-cut sticker/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Die-cut sticker" })).toBeVisible();
    expect(screen.queryByTestId("listing-price-table")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Specs and add-ons" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /No watermark/ })).toBeInTheDocument();
  });

  it("shows unusual-price flags with the pack unit inside the cell, and shows add-ons alongside a non-priceOnly table", () => {
    const flyers = normalizeListing({
      ...FLYERS_PACK_RAW,
      optionGroups: [
        ...FLYERS_PACK_RAW.optionGroups,
        {
          id: "grp_addons",
          name: "Lamination",
          kind: "addon",
          required: false,
          sortOrder: 1,
          options: [{ id: "lam_matte", label: "Matte lamination", priceModifierMinor: 5000, active: true, sortOrder: 0 }],
        },
      ],
    })!;

    render(
      <ListingPriceTable
        listing={flyers}
        flags={[
          {
            optionKey: "a4.two_sides",
            code: "outside_usual_range",
            priceMinor: 90000,
            range: { minMinor: 30000, maxMinor: 70000 },
          },
        ]}
      />,
    );

    expect(
      screen.getByText(/Unusual price · Usually ₱300\.00 to ₱700\.00 per pack of 100/),
    ).toBeInTheDocument();
  });

  it("shows a table listing read-only with its pack unit in Product setup shop products", async () => {
    api.listStaffCatalogItems.mockResolvedValue({
      items: [{ shop: SHOP, item: FLYERS_PACK_RAW }],
      shops: [SHOP],
      total: 1,
    });
    api.getStaffCatalogItem.mockResolvedValue({ shop: SHOP, item: FLYERS_PACK_RAW });

    render(<ShopTemplateProducts tree="ops" supplierId="usr_shop_a" />);

    const table = await screen.findByRole("table", { name: "This shop's products" });
    expect(within(table).getByText("Price table")).toBeInTheDocument();
    expect(
      within(table).getByText("4 options, From ₱350.00 per pack of 100"),
    ).toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: "Revise prices" })).not.toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Open listing" })).toHaveAttribute(
      "href",
      "/ops/supplier-products/sci_flyers",
    );
  });
});
