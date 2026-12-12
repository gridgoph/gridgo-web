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
import { EXPRESS_TABLE_NOT_SOLD_LABEL } from "@/lib/listing-price-table";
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
 * Fixtures matching real gridgo-api origin/dev (`GET /ops/catalog-items/:id`,
 * `GET /ops/catalog-items`, `GET /ops/catalog-reviews`) response shapes for
 * `ap_document_printing`, `ap_plans`, `ap_flyers`, and `ap_stickers`.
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

/** Same Documents table once S3 writes `express: true`, `printLayouts`, and `expressPricing`. */
const DOCUMENTS_S3_LIVE_RAW = {
  ...DOCUMENTS_RAW,
  id: "sci_docs_s3",
  reviewStatus: "approved",
  reviewedAt: "2026-12-06T01:00:00.000Z",
  hasApprovedVersion: true,
  express: true,
  printLayouts: ["actual_size_original_position", "fit_to_paper"],
  expressPricing: {
    a4: { bw: 300, light: 800, full: 1500 },
    short: { bw: 300, light: 800, full: 1500 },
    long: { bw: 400, light: 1000, full: 1800 },
  },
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

/** Same Plans table once S3 writes `express: true`, `printLayouts`, and `expressPricing.plans`. */
const PLANS_S3_LIVE_RAW = {
  ...PLANS_RAW,
  id: "sci_plans_s3",
  express: true,
  printLayouts: ["actual_size_original_position", "fit_to_paper"],
  expressPricing: {
    plans: {
      whiteprint: {
        a2: { bw: 2500 },
        "20x30": { bw: 2500 },
        a1: { bw: 3500, colour: 5500 },
        "24x36": { bw: 3500, colour: 5500 },
        "30x40": { bw: 5000 },
        a0: { bw: 6000 },
        "36x42": { bw: 6000 },
      },
      blue_ink: { a1: { blue: 4500 }, "24x36": { blue: 4500 } },
      blue_paper: {
        a2: { blue: 3000 },
        "20x30": { blue: 3000 },
        a0: { blue: 7500 },
        "36x42": { blue: 7500 },
      },
    },
  },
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

/** Copied from `GET /ops/catalog-items/:id` for `ap_stickers` on `gridgo-api` `origin/dev`. */
const STICKERS_EXTRA_AXIS_RAW = {
  id: "sci_stickers",
  template: {
    addProductsServiceId: "ap_stickers",
    addProductsServiceVersion: 1,
    addProductsExpress: null,
    managed: true,
    priceOnly: true,
    unit: "sheet",
    addProductsUnit: { code: "sheet" },
    readyTime: "next_day",
    stockPhotos: [],
    clientTips: [],
    rowNames: {},
    table: {
      rowHeader: "Sticker",
      rows: [
        { key: "matte_paper", label: "Matte paper", hint: "sticker paper" },
        { key: "glossy_paper", label: "Glossy paper", hint: "sticker paper" },
        { key: "vinyl", label: "Vinyl", hint: "waterproof" },
        { key: "clear", label: "Clear", hint: "see-through" },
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
    groupId: "sci_stickers_template_variants",
    optionKeys: {
      sco_st1: "matte_paper.print_only.a4",
      sco_st2: "matte_paper.kiss_cut.a4",
      sco_st3: "vinyl.die_cut.a4",
      sco_st4: "vinyl.die_cut.a3",
    },
    shopConfirmed: true,
    confirmedAt: "2026-10-05T00:00:00.000Z",
    priceCheck: {
      required: true,
      submittedAt: "2026-10-05T00:00:00.000Z",
      targetBy: "2026-10-05",
      flags: [],
    },
  },
  productionTime: { mode: "days", minDays: 1, maxDays: 1 },
  productionTimeReview: { required: false, reasons: [], message: null },
  reviewStatus: "approved",
  reviewReason: null,
  reviewedAt: "2026-10-05T01:00:00.000Z",
  hasApprovedVersion: true,
  supplierId: "usr_shop_a",
  supplierServiceId: "service_marketing",
  subcategoryCode: "stickers_packaging_labels",
  name: "Stickers & labels",
  description: "Sheets, vinyl, die-cut",
  basePriceMinor: 2500,
  pricingUnit: "per_unit",
  packageQty: null,
  measureUnit: null,
  minimumWidthMilli: null,
  minimumHeightMilli: null,
  minimumLengthMilli: null,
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
  turnaroundHours: 10,
  minimumTurnaroundHours: 10,
  productionDayMinutes: 600,
  turnaroundDays: 1,
  turnaroundMinutes: 600,
  minimumTurnaroundDays: 1,
  minimumTurnaroundMinutes: 600,
  fileFormatMode: "inherit",
  acceptedFormats: [
    { code: "canva_link", displayName: "Canva link", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "google_drive", displayName: "Google Drive", inputKind: "url", extensions: [], mimeTypes: [], active: true },
    { code: "pdf", displayName: "PDF", inputKind: "file", extensions: ["pdf"], mimeTypes: ["application/pdf"], active: true },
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
      id: "sci_stickers_template_variants",
      name: "Option",
      kind: "spec",
      helpText: null,
      required: true,
      selectionMode: "single",
      sortOrder: 0,
      version: 1,
      options: [
        {
          id: "sco_st1",
          label: "A4 / Matte paper / Print only",
          priceModifierMinor: 0,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "matte_paper.print_only.a4", axes: { row: "matte_paper", column: "print_only", extra: "a4" } },
          active: true,
          sortOrder: 0,
        },
        {
          id: "sco_st2",
          label: "A4 / Matte paper / Kiss cut",
          priceModifierMinor: 1000,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "matte_paper.kiss_cut.a4", axes: { row: "matte_paper", column: "kiss_cut", extra: "a4" } },
          active: true,
          sortOrder: 1,
        },
        {
          id: "sco_st3",
          label: "A4 / Vinyl / Die cut",
          priceModifierMinor: 3500,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "vinyl.die_cut.a4", axes: { row: "vinyl", column: "die_cut", extra: "a4" } },
          active: true,
          sortOrder: 2,
        },
        {
          id: "sco_st4",
          label: "A3 / Vinyl / Die cut",
          priceModifierMinor: 8500,
          priceMultiplierBps: null,
          specBinding: { fieldCode: "add_products_box", value: "vinyl.die_cut.a3", axes: { row: "vinyl", column: "die_cut", extra: "a3" } },
          active: true,
          sortOrder: 3,
        },
      ],
    },
  ],
  complete: true,
  blockers: [],
  reviewBlockers: [],
  createdAt: "2026-10-05T00:00:00.000Z",
  updatedAt: "2026-10-05T00:00:00.000Z",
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
  it("renders Document printing with B&W, Light colour, Full colour rows, empty A3 cells as Not offered, shop-price title/caption, sticky row column, and not-sold-yet state", () => {
    const listing = normalizeListing(DOCUMENTS_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={listing} taxonomy={TAXONOMY} />);

    // B1: never claims "On the board" when Express prices are not on the listing yet.
    expect(screen.queryByText("On the board")).not.toBeInTheDocument();
    expect(screen.getAllByText(EXPRESS_TABLE_NOT_SOLD_LABEL).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("In review")).toBeInTheDocument();
    expect(screen.getByText("No minimum")).toBeInTheDocument();
    expect(screen.getByText("PDF, PNG")).toBeInTheDocument();
    expect(screen.getByText("Canva link, Google Drive")).toBeInTheDocument();

    const card = screen.getByTestId("listing-price-table");
    expect(within(card).getByText("Shop prices")).toBeInTheDocument();
    expect(
      within(card).getByText("Shop's price per unit; clients pay this plus GRIDGO's fee."),
    ).toBeInTheDocument();
    expect(within(card).getByText("Page")).toBeInTheDocument();
    expect(within(card).getByText("9 of 12 offered")).toBeInTheDocument();

    const table = within(card).getByRole("table");
    // The table scrolls sideways inside its own pane (the shared ScrollArea).
    expect(table.closest("[data-slot='table-container']")).not.toBeNull();
    expect(table.closest("[data-slot='scroll-area-viewport']")).toHaveStyle({ overflow: "scroll" });
    expect(within(table).getByRole("columnheader", { name: "Per page" })).toHaveClass(
      "sticky",
      "left-0",
    );

    const bwHeader = within(table).getByRole("rowheader", { name: /B&W/ });
    expect(bwHeader).toHaveClass("sticky", "left-0");
    const bwRow = bwHeader.closest("tr")!;
    expect(within(bwRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱3.00 /page",
      "₱3.00 /page",
      "₱4.00 /page",
      "Not offered",
    ]);

    const lightRow = within(table).getByRole("rowheader", { name: "Light colour" }).closest("tr")!;
    expect(within(lightRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱8.00 /page",
      "₱8.00 /page",
      "₱10.00 /page",
      "Not offered",
    ]);

    const fullRow = within(table).getByRole("rowheader", { name: "Full colour" }).closest("tr")!;
    expect(within(fullRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱15.00 /page",
      "₱15.00 /page",
      "₱18.00 /page",
      "Not offered",
    ]);
  });

  it("shows Express and On the board once S3 returns express:true with Express price rows", () => {
    const docsLive = normalizeListing(DOCUMENTS_S3_LIVE_RAW)!;
    const { unmount } = render(
      <SupplierProductFacts shop={SHOP} listing={docsLive} taxonomy={TAXONOMY} />,
    );
    expect(screen.getByText("On the board")).toBeInTheDocument();
    expect(screen.getByText("Express", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByText(EXPRESS_TABLE_NOT_SOLD_LABEL)).not.toBeInTheDocument();
    unmount();

    const plansLive = normalizeListing(PLANS_S3_LIVE_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={plansLive} taxonomy={TAXONOMY} />);
    expect(screen.getByText("On the board")).toBeInTheDocument();
    expect(screen.getByText("Express", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByText(EXPRESS_TABLE_NOT_SOLD_LABEL)).not.toBeInTheDocument();
  });

  it("renders Plans with the paired A0 / 36×42 column, shop-renamed Blueprint row, /sheet prices, and no On the board without S3 Express rows", () => {
    const listing = normalizeListing(PLANS_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={listing} taxonomy={TAXONOMY} />);

    // B1: approved S2 Plans table has no Express price rows yet, so it never shows "On the board".
    expect(screen.queryByText("On the board")).not.toBeInTheDocument();
    expect(screen.getAllByText(EXPRESS_TABLE_NOT_SOLD_LABEL).length).toBeGreaterThanOrEqual(1);

    const table = screen.getByRole("table");
    const a0Header = within(table).getByRole("columnheader", { name: /A0/ });
    expect(a0Header).toHaveTextContent("36×42");
    expect(within(table).getByRole("columnheader", { name: /A2/ })).toHaveTextContent("20×30");
    expect(within(table).getByRole("columnheader", { name: /A1/ })).toHaveTextContent("24×36");

    const wpBwRow = within(table).getByRole("rowheader", { name: /Whiteprint.*B&W lines/ }).closest("tr")!;
    expect(within(wpBwRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱25.00 /sheet",
      "₱35.00 /sheet",
      "₱50.00 /sheet",
      "₱60.00 /sheet",
    ]);

    const blueprintRow = within(table).getByRole("rowheader", { name: /Blueprint.*Blue paper/ }).closest("tr")!;
    expect(within(blueprintRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱30.00 /sheet",
      "Not offered",
      "Not offered",
      "₱75.00 /sheet",
    ]);
  });

  it("renders pack-priced Flyers with per-pack prices, minimum shown once, and Taken down hold status", () => {
    const heldFlyers = normalizeListing({
      ...FLYERS_PACK_RAW,
      active: false,
      suspendReason: "Prices out of date",
      suspendedAt: "2026-12-06T03:00:00.000Z",
    })!;
    render(<SupplierProductFacts shop={SHOP} listing={heldFlyers} taxonomy={TAXONOMY} />);

    expect(screen.getByText("Taken down")).toBeInTheDocument();
    // Polish: minimum shown once (as the fact row, not duplicated as a badge inside the card).
    expect(screen.getAllByText(/200 pieces \(2 packs of 100\)/)).toHaveLength(1);
    expect(screen.getByText("JPEG, PDF")).toBeInTheDocument();
    expect(screen.getByText("Canva link")).toBeInTheDocument();

    const table = screen.getByRole("table");
    const a6Row = within(table).getByRole("rowheader", { name: /A6/ }).closest("tr")!;
    expect(within(a6Row).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "₱350.00 per pack of 100",
      "₱480.00 per pack of 100",
    ]);
    const shortRow = within(table).getByRole("rowheader", { name: /Short/ }).closest("tr")!;
    expect(within(shortRow).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "Not offered",
      "Not offered",
    ]);
  });

  it("renders real ap_stickers extraAxis sub-grids (rowHeader Sticker, A4 and A3 sheets) and shows minimum as 1 sheet", () => {
    const stickers = normalizeListing(STICKERS_EXTRA_AXIS_RAW)!;
    render(<SupplierProductFacts shop={SHOP} listing={stickers} taxonomy={TAXONOMY} />);

    expect(screen.getByText("1 sheet")).toBeInTheDocument();
    expect(screen.getByText("Sheet size: A4")).toBeInTheDocument();
    expect(screen.getByText("Sheet size: A3")).toBeInTheDocument();
    const tables = screen.getAllByRole("table");
    expect(tables).toHaveLength(2);
    expect(within(tables[0]!).getByRole("columnheader", { name: "Sticker" })).toBeInTheDocument();
    expect(within(tables[0]!).getByText("₱25.00 /sheet")).toBeInTheDocument();
    expect(within(tables[0]!).getByText("₱35.00 /sheet")).toBeInTheDocument();
    expect(within(tables[0]!).getByText("₱60.00 /sheet")).toBeInTheDocument();
    expect(within(tables[1]!).getByText("₱110.00 /sheet")).toBeInTheDocument();
    expect(within(tables[0]!).getAllByText("Not offered")).toHaveLength(9);
    expect(within(tables[1]!).getAllByText("Not offered")).toHaveLength(11);
  });

  it("states unplaced active prices under the grid rather than dropping them silently", () => {
    const listing = normalizeListing({
      ...FLYERS_PACK_RAW,
      optionGroups: [
        {
          ...FLYERS_PACK_RAW.optionGroups[0],
          options: [
            FLYERS_PACK_RAW.optionGroups[0]!.options[0]!,
            {
              id: "sco_unplaced_1",
              label: "Unknown row / One side",
              priceModifierMinor: 5000,
              specBinding: { fieldCode: "add_products_box", value: "bad.one_side", axes: { row: "bad", column: "one_side" } },
              active: true,
              sortOrder: 1,
            },
            {
              id: "sco_unplaced_2",
              label: "Unbound option",
              priceModifierMinor: 6000,
              specBinding: null,
              active: true,
              sortOrder: 2,
            },
          ],
        },
      ],
    })!;

    render(<ListingPriceTable listing={listing} />);
    expect(screen.getByText("2 prices could not be placed in the table.")).toBeInTheDocument();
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
  it("shows table summary, pack unit, S2 not-sold-yet chip, S3 Express chip, and older listing unchanged in Supplier products list", async () => {
    api.listStaffCatalogItems.mockResolvedValue({
      items: [
        { shop: SHOP, item: FLYERS_PACK_RAW },
        { shop: SHOP, item: PLANS_RAW },
        { shop: SHOP, item: DOCUMENTS_S3_LIVE_RAW },
        { shop: SHOP, item: OLDER_LISTING_RAW },
      ],
      shops: [SHOP],
      total: 4,
    });

    render(<SupplierProductList />);

    const table = await screen.findByRole("table", { name: "Supplier products" });
    const flyersRow = within(table).getByRole("link", { name: "Flyers" }).closest("tr")!;
    expect(within(flyersRow).getByText("Price table · 4 of 8 offered · Min 200 pieces")).toBeInTheDocument();
    expect(within(flyersRow).getByText("From ₱350.00 per pack of 100")).toBeInTheDocument();
    expect(within(flyersRow).getByText("In review")).toBeInTheDocument();

    // B1: approved S2 Plans row never shows "On the board".
    const plansRow = within(table).getByRole("link", { name: "Plans" }).closest("tr")!;
    expect(within(plansRow).getByText(EXPRESS_TABLE_NOT_SOLD_LABEL)).toBeInTheDocument();
    expect(within(plansRow).queryByText("On the board")).not.toBeInTheDocument();

    // S3 live Documents row shows "On the board" and Express chip.
    const docsS3Row = within(table).getByRole("link", { name: "Document printing" }).closest("tr")!;
    expect(within(docsS3Row).getByText("On the board")).toBeInTheDocument();
    expect(within(docsS3Row).getByText("Express")).toBeInTheDocument();
    expect(within(docsS3Row).queryByText(EXPRESS_TABLE_NOT_SOLD_LABEL)).not.toBeInTheDocument();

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
    expect(screen.queryByText("On the board")).not.toBeInTheDocument();
    expect(screen.getAllByText(EXPRESS_TABLE_NOT_SOLD_LABEL).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("₱3.00 /page")).toHaveLength(2);
    expect(screen.getByText("₱18.00 /page")).toBeInTheDocument();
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
    expect(within(docsTable).getAllByText("₱3.00 /page")).toHaveLength(2);
    expect(within(docsTable).getByText("₱18.00 /page")).toBeInTheDocument();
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

    // Switching to Flyers shows pack prices and minimum once, and Send back works unchanged.
    await user.click(screen.getByRole("button", { name: /Flyers/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Flyers" })).toBeVisible();
    expect(screen.getByText("₱480.00 per pack of 100")).toBeInTheDocument();
    expect(screen.getAllByText(/200 pieces \(2 packs of 100\)/)).toHaveLength(1);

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

  it("never shows On the board for an approved S2 Documents/Plans table in review, and shows On the board + Express once S3 rows exist", async () => {
    const user = userEvent.setup();
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "approved"
        ? { items: [PLANS_RAW, DOCUMENTS_S3_LIVE_RAW], nextCursor: null }
        : { items: [], nextCursor: null },
    );

    render(<ListingReviewsDesk tree="ops" />);
    await user.click(await screen.findByRole("button", { name: "Approved" }));

    // Approved S2 Plans table: no "On the board", shows "Not sold yet: Express prices come later".
    await user.click(await screen.findByRole("button", { name: /Plans/ }));
    const panel = screen.getByRole("region", { name: "Listing under review" });
    expect(within(panel).getByRole("heading", { level: 2, name: "Plans" })).toBeVisible();
    expect(within(panel).queryByText("On the board")).not.toBeInTheDocument();
    expect(within(panel).getAllByText(EXPRESS_TABLE_NOT_SOLD_LABEL).length).toBeGreaterThanOrEqual(1);

    // Approved S3 Documents table: shows "On the board" and "Express" chip, never not-sold-yet.
    await user.click(screen.getByRole("button", { name: /Document printing/ }));
    expect(within(panel).getByRole("heading", { level: 2, name: "Document printing" })).toBeVisible();
    expect(within(panel).getByText("On the board")).toBeInTheDocument();
    expect(within(panel).getByText("Express", { selector: "span" })).toBeInTheDocument();
    expect(within(panel).queryByText(EXPRESS_TABLE_NOT_SOLD_LABEL)).not.toBeInTheDocument();
  });

  it("counts unusual-price flags on older v1 template listings from priced rows only (N1)", async () => {
    const v1WithOrphanFlag = {
      ...OLDER_LISTING_RAW,
      id: "sci_v1_flags",
      name: "V1 flyers",
      basePriceMinor: 500,
      pricingUnit: "per_unit",
      measureUnit: null,
      photos: [],
      optionGroups: [
        {
          id: "grp_v1",
          name: "Options",
          kind: "spec",
          required: true,
          sortOrder: 0,
          options: [{ id: "o1", label: "A4 / Glossy", priceModifierMinor: 0, active: true, sortOrder: 0 }],
        },
      ],
      template: {
        templateId: "tpl_flyers",
        managed: true,
        priceOnly: true,
        shopConfirmed: true,
        unit: "piece",
        optionKeys: { o1: "a4_glossy" },
        priceCheck: {
          required: true,
          submittedAt: "2026-10-01T01:00:00Z",
          targetBy: "2026-10-01",
          flags: [
            {
              optionKey: "removed_option_key",
              code: "outside_usual_range",
              priceMinor: 99900,
              range: { minMinor: 500, maxMinor: 5000 },
            },
          ],
        },
      },
    };
    api.listCatalogReviews.mockImplementation(async (status: string) =>
      status === "pending" ? { items: [v1WithOrphanFlag], nextCursor: null } : { items: [], nextCursor: null },
    );

    render(<ListingReviewsDesk tree="ops" />);
    expect(await screen.findByRole("heading", { level: 3, name: "Price check" })).toBeVisible();
    expect(screen.queryByText(/unusual price/i)).not.toBeInTheDocument();
  });

  it("shows unusual-price flags with the pack unit inside the cell", () => {
    const flyers = normalizeListing(FLYERS_PACK_RAW)!;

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
