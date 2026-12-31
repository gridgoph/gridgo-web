import { describe, expect, it } from "vitest";

import {
  buildCapacitySnapshot,
  committedLoad,
} from "@/app/supplier/_lib/capacity";
import type { Order, ProductionItem, SupplierService } from "@/lib/api/types";
import {
  allLinesHaveProductSelection,
  formatMilliValue,
  orderCapacityUnitCount,
  orderDisplayQuantity,
  orderSelectionItems,
  orderSelectionQuantity,
  orderSelectionSummary,
  orderSelectionTicketQuantity,
  parseAgreedTerms,
  parseProductSelection,
  parseSelectionItem,
  selectionDetailRows,
  selectionQuantityLabel,
} from "@/lib/product-selection";
import { quantityFacts, specComparison } from "@/lib/qa-grade";
import { ticketQuantity } from "@/lib/shop-board-ticket";
import { whatToMake } from "@/lib/ticket-drawer";

function line(overrides: Partial<ProductionItem> = {}): ProductionItem {
  return {
    id: "line-1",
    itemName: "Shirts",
    quantity: 1,
    pricingUnit: "whole_job",
    packageQty: null,
    measurement: null,
    ...overrides,
  };
}

function labels(rows: ReturnType<typeof selectionDetailRows>) {
  expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  return rows.map(({ label, value }) => ({ label, value }));
}

describe("product-selection parsing and formatting", () => {
  it("formats thousandths without floating-point noise", () => {
    expect(formatMilliValue(3000)).toBe("3");
    expect(formatMilliValue(2500)).toBe("2.5");
    expect(formatMilliValue(1250)).toBe("1.25");
    expect(formatMilliValue(1005)).toBe("1.005");
  });

  it("extracts confirmed shirt choices, real quantity, and rush without exposing IDs", () => {
    const parsed = parseProductSelection({
      productId: "prod_secret_123",
      version: 7,
      cellId: "cell_hidden",
      name: "Shirts",
      description: "Cotton tee",
      mode: "each",
      quantity: 3,
      choices: [
        { id: "size_2xl", group: "Size", name: "2XL" },
        { id: "color_white", group: "Color", name: "White" },
        { id: "print_back", group: "Finishing", name: "Back print" },
        { id: "print_back_dup", group: "finishing", name: "back print" },
      ],
      rush: true,
    });
    expect(parsed).not.toBeNull();
    const rows = selectionDetailRows({
      id: "line-1",
      itemName: "Shirts",
      selection: parsed!,
      agreedTerms: null,
      requestedSize: null,
    });
    expect(labels(rows)).toEqual([
      { label: "Quantity", value: "3 pieces" },
      { label: "Size", value: "2XL" },
      { label: "Color", value: "White" },
      { label: "Finishing", value: "Back print" },
      { label: "Turnaround", value: "Rush" },
    ]);
    const serialized = JSON.stringify(rows);
    expect(serialized).not.toContain("prod_secret_123");
    expect(serialized).not.toContain("cell_hidden");
    expect(serialized).not.toContain("size_2xl");
  });

  it("formats all pricing modes: pack, area, length, table, unit, job, and ask with agreedTerms", () => {
    const pack = parseProductSelection({
      productId: "prod_pack",
      version: 1,
      name: "Stickers",
      mode: "pack",
      quantity: 2,
      packQty: 100,
      choices: [],
    })!;
    expect(selectionQuantityLabel(pack)).toBe("2 packs of 100");

    const area = parseProductSelection({
      productId: "prod_area",
      version: 1,
      name: "Banner",
      mode: "area",
      quantity: 1,
      widthMilli: 2500,
      heightMilli: 4000,
      unit: "foot",
      choices: [],
    })!;
    expect(labels(selectionDetailRows({ id: "a", itemName: "Banner", selection: area, agreedTerms: null, requestedSize: null }))).toEqual([
      { label: "Quantity", value: "1 piece" },
      { label: "Dimensions", value: "2.5 × 4 ft" },
    ]);

    const length = parseProductSelection({
      productId: "prod_len",
      version: 1,
      name: "Vinyl roll",
      mode: "length",
      quantity: 2,
      lengthMilli: 1750,
      unit: "metre",
      choices: [],
    })!;
    expect(labels(selectionDetailRows({ id: "l", itemName: "Vinyl roll", selection: length, agreedTerms: null, requestedSize: null }))).toEqual([
      { label: "Quantity", value: "2 pieces" },
      { label: "Length", value: "1.75 m" },
    ]);

    const table = parseProductSelection({
      productId: "prod_tbl",
      version: 1,
      name: "Posters",
      mode: "table",
      quantity: 10,
      size: "A3",
      material: "Matte 250gsm",
      choices: [
        { group: "Size", name: "A3" },
        { group: "Material", name: "Matte 250gsm" },
        { group: "Lamination", name: "Matte" },
      ],
    })!;
    expect(labels(selectionDetailRows({ id: "t", itemName: "Posters", selection: table, agreedTerms: null, requestedSize: "A3" }))).toEqual([
      { label: "Quantity", value: "10 pieces" },
      { label: "Size", value: "A3" },
      { label: "Material", value: "Matte 250gsm" },
      { label: "Lamination", value: "Matte" },
    ]);

    const unit = parseProductSelection({
      productId: "prod_u",
      version: 1,
      name: "Lanyards",
      mode: "unit",
      quantity: 5,
      unit: "bundles",
      choices: [],
    })!;
    expect(selectionQuantityLabel(unit)).toBe("5 bundles");

    const job = parseProductSelection({
      productId: "prod_j",
      version: 1,
      name: "Booth setup",
      mode: "job",
      quantity: 1,
      choices: [],
    })!;
    expect(selectionQuantityLabel(job)).toBe("1 job");

    const ask = parseProductSelection({
      productId: "prod_ask",
      version: 2,
      name: "Event banner",
      mode: "ask",
      quantity: 4,
      choices: [{ group: "Finish", name: "Grommets" }],
    })!;
    const terms = parseAgreedTerms({
      use: "Team event",
      placement: "outdoor",
      recommendedOptions: "Use tarpaulin with grommets",
    });
    expect(labels(selectionDetailRows({ id: "k", itemName: "Event banner", selection: ask, agreedTerms: terms, requestedSize: "24x36 in" }))).toEqual([
      { label: "Quantity", value: "4 pieces" },
      { label: "Finish", value: "Grommets" },
      { label: "Requested size", value: "24x36 in" },
      { label: "Use", value: "Team event" },
      { label: "Placement", value: "Outdoor" },
      { label: "Recommended options", value: "Use tarpaulin with grommets" },
    ]);
  });

  it("handles Ask written structuredSpec.size alongside different, matching, and missing Size choices", () => {
    const askSelection = {
      productId: "prod_ask_shirt",
      version: 1,
      name: "Event shirts",
      mode: "ask" as const,
      quantity: 12,
      choices: [{ id: "sz_2xl", group: "Size", name: "2XL" }],
    };

    // Different written size alongside Size choice: both appear with distinct labels.
    const different = parseSelectionItem(
      line({
        structuredSpec: { size: "24x36 in print area" },
        productSelection: askSelection,
        agreedTerms: { use: "Team event", placement: "outdoor" },
      }),
    )!;
    expect(labels(selectionDetailRows(different))).toEqual([
      { label: "Quantity", value: "12 pieces" },
      { label: "Size", value: "2XL" },
      { label: "Requested size", value: "24x36 in print area" },
      { label: "Use", value: "Team event" },
      { label: "Placement", value: "Outdoor" },
    ]);

    // Matching written size: never duplicated.
    const matching = parseSelectionItem(
      line({
        structuredSpec: { size: "2XL" },
        productSelection: askSelection,
      }),
    )!;
    expect(labels(selectionDetailRows(matching))).toEqual([
      { label: "Quantity", value: "12 pieces" },
      { label: "Size", value: "2XL" },
    ]);

    // Missing structuredSpec.size: falls back to single-line Ask order.size echo if present, else omitted.
    const echoed = parseSelectionItem(
      line({ productSelection: { ...askSelection, choices: [] } }),
      { size: "18x24 in", productionItems: [line({ productSelection: askSelection })] },
    )!;
    expect(labels(selectionDetailRows(echoed))).toEqual([
      { label: "Quantity", value: "12 pieces" },
      { label: "Requested size", value: "18x24 in" },
    ]);

    const missing = parseSelectionItem(
      line({ productSelection: { ...askSelection, choices: [] } }),
      { size: "", productionItems: [line({ productSelection: askSelection })] },
    )!;
    expect(labels(selectionDetailRows(missing))).toEqual([
      { label: "Quantity", value: "12 pieces" },
    ]);
  });

  it("preserves custom option groups colliding with Quantity or Ask agreed terms with unique keys", () => {
    const item = parseSelectionItem(
      line({
        productSelection: {
          productId: "prod_collide",
          version: 1,
          name: "Shirts",
          description: "Cotton, front print",
          mode: "ask",
          quantity: 12,
          choices: [
            { group: "Placement", name: "Back print" },
            { group: "Quantity", name: "Bulk bundle" },
          ],
        },
        agreedTerms: {
          use: "Team event",
          placement: "outdoor",
        },
      }),
    )!;
    const rows = selectionDetailRows(item);
    expect(labels(rows)).toEqual([
      { label: "Quantity", value: "12 pieces" },
      { label: "Placement", value: "Back print" },
      { label: "Quantity (option)", value: "Bulk bundle" },
      { label: "Use", value: "Team event" },
      { label: "Ask placement", value: "Outdoor" },
    ]);
    expect(rows.find((r) => r.label === "Quantity (option)")?.kind).toBe("choice");
  });

  it("counts confirmed physical quantities (including packQty) for shop capacity without multiplying area or breaking ordinary orders", () => {
    const previewShirts = {
      id: "ord-shirts",
      state: "production",
      quantity: 1,
      productionItems: [
        line({
          productSelection: {
            productId: "prod_s",
            version: 1,
            name: "Shirts",
            mode: "each",
            quantity: 25,
            choices: [],
          },
        }),
      ],
    } as unknown as Order;

    const previewPack = {
      id: "ord-pack",
      state: "payment_authorized",
      quantity: 1,
      productionItems: [
        line({
          productSelection: {
            productId: "prod_p",
            version: 1,
            name: "Stickers",
            mode: "pack",
            quantity: 2,
            packQty: 100,
            choices: [],
          },
        }),
      ],
    } as unknown as Order;

    const previewAreaAndOrdinary = {
      id: "ord-mixed",
      state: "supplier_self_qc",
      quantity: 1,
      productionItems: [
        line({
          id: "l1",
          productSelection: {
            productId: "prod_a",
            version: 1,
            name: "Banner",
            mode: "area",
            quantity: 3,
            widthMilli: 2500,
            heightMilli: 4000,
            unit: "foot",
            choices: [],
          },
        }),
        line({
          id: "l2",
          itemName: "Flyers",
          quantity: 5,
          pricingUnit: "per_unit",
        }),
      ],
    } as unknown as Order;

    const ordinary = {
      id: "ord-plain",
      state: "production",
      quantity: 10,
      productionItems: [],
    } as unknown as Order;

    expect(orderCapacityUnitCount(previewShirts)).toBe(25);
    expect(orderCapacityUnitCount(previewPack)).toBe(200);
    expect(orderCapacityUnitCount(previewAreaAndOrdinary)).toBe(8);
    expect(orderCapacityUnitCount(ordinary)).toBe(10);

    const load = committedLoad([previewShirts, previewPack, previewAreaAndOrdinary, ordinary]);
    expect(load.unitCount).toBe(243);

    const service = {
      id: "svc-1",
      state: "live",
      capacityDaily: 300,
      capacityWeekly: 1000,
    } as unknown as SupplierService;
    const snap = buildCapacitySnapshot([service], [previewShirts, previewPack, previewAreaAndOrdinary, ordinary]);
    expect(snap.remainingDaily).toBe(57);
    expect(snap.remainingWeekly).toBe(757);
  });

  it("ignores omitted or malformed productSelection and agreedTerms without throwing", () => {
    expect(parseProductSelection(null)).toBeNull();
    expect(parseProductSelection(undefined)).toBeNull();
    expect(parseProductSelection("not-an-object")).toBeNull();
    expect(parseProductSelection([])).toBeNull();
    expect(parseProductSelection({ name: "  ", mode: "each", quantity: 1, choices: [] })).toBeNull();
    expect(parseProductSelection({ name: "Shirts", mode: "invalid", quantity: 1, choices: [] })).toBeNull();
    expect(parseProductSelection({ name: "Shirts", mode: "each", quantity: 0, choices: [] })).toBeNull();
    expect(parseProductSelection({ name: "Shirts", mode: "each", quantity: 1.5, choices: [] })).toBeNull();

    const partial = parseProductSelection({
      name: "Shirts",
      description: "Shirts",
      mode: "each",
      quantity: 2,
      choices: [
        null,
        { group: "Size", name: "" },
        { group: "Color", name: "White" },
      ],
      packQty: 1,
      widthMilli: -5,
      heightMilli: 1000,
      lengthMilli: 0,
      rush: "yes",
    });
    expect(partial).toEqual({
      name: "Shirts",
      description: null,
      mode: "each",
      quantity: 2,
      choices: [{ group: "Color", name: "White" }],
      rush: false,
      size: null,
      material: null,
      packQty: null,
      widthMilli: null,
      heightMilli: 1000,
      lengthMilli: null,
      unit: null,
    });

    expect(parseAgreedTerms(null)).toBeNull();
    expect(parseAgreedTerms({ use: "  ", placement: 42, recommendedOptions: "" })).toBeNull();
  });

  it("projects selection specs and real quantity into QA comparison without duplicating choices", () => {
    const previewOrder = {
      id: "ord-1",
      title: "Shirts",
      quantity: 1,
      unit: "whole_job",
      size: "",
      material: "",
      finish: null,
      subtotalMinor: 90000,
      totalMinor: 90000,
      productionItems: [
        line({
          options: [
            { groupName: "Size", label: "2XL" },
            { groupName: "Binding", label: "Back print" },
          ],
          productSelection: {
            productId: "prod_1",
            version: 1,
            name: "Shirts",
            description: "Cotton, front print",
            mode: "each",
            quantity: 2,
            choices: [
              { id: "c1", group: "Size", name: "2XL" },
              { id: "c2", group: "Color", name: "White" },
              { id: "c3", group: "Finishing", name: "Back print" },
            ],
            rush: true,
          },
          agreedTerms: {
            use: "Team event",
            placement: "outdoor",
            recommendedOptions: "Heavyweight cotton",
          },
        }),
      ],
    } as unknown as Order;

    expect(allLinesHaveProductSelection(previewOrder)).toBe(true);
    expect(orderSelectionItems(previewOrder)).toHaveLength(1);
    expect(orderSelectionQuantity(previewOrder)).toBe("2 pieces");
    expect(orderSelectionSummary(previewOrder)).toContain("Shirts · 2 pieces · 2XL · White · Back print · Rush");

    const comparison = specComparison(previewOrder, []);
    const byItem = Object.fromEntries(comparison.rows.map((r) => [r.item, r.ordered]));
    expect(byItem.Size).toBe("2XL");
    expect(byItem.Product).toBe("Shirts");
    // Listing description must never appear as a QA Ordered requirement.
    expect(JSON.stringify(comparison.rows)).not.toContain("Cotton, front print");
    expect(byItem.Color).toBe("White");
    expect(byItem.Finishing).toBe("Back print");
    expect(byItem.Turnaround).toBe("Rush");
    expect(byItem.Use).toBe("Team event");
    expect(byItem.Placement).toBe("Outdoor");
    expect(byItem["Recommended options"]).toBe("Heavyweight cotton");
    // No duplicate Size row, no misleading empty Paper/Finish/Binding rows.
    expect(comparison.rows.filter((r) => r.item === "Size")).toHaveLength(1);
    expect(byItem.Paper).toBeUndefined();
    expect(byItem.Binding).toBeUndefined();

    const qty = quantityFacts(previewOrder);
    expect(qty.quantity).toBe("2 pieces");
    expect(qty.unitPriceLabel).toBe("Job price");
    expect(qty.unitPrice).toBe("₱900.00");
    expect(qty.total).toBe("₱900.00");
    expect(orderDisplayQuantity(previewOrder)).toBe("2 pieces");
    expect(orderSelectionTicketQuantity(previewOrder)).toEqual({
      count: "2",
      unit: "pieces",
    });
    expect(ticketQuantity(previewOrder)).toEqual({
      count: "2",
      unit: "pieces",
    });
    expect(whatToMake(previewOrder)).toContain("Shirts · 2 pieces · 2XL · White · Back print · Rush");
  });

  it("avoids duplicate QA row keys when Ask written size differs from Size choice or choice groups match built-in rows", () => {
    const askOrder = {
      id: "ord-ask-dup",
      title: "Custom banner",
      quantity: 1,
      unit: "whole_job",
      size: "24x36 in",
      material: "",
      finish: null,
      subtotalMinor: 150000,
      totalMinor: 150000,
      productionItems: [
        line({
          itemName: "Custom banner",
          structuredSpec: { size: "24x36 in" },
          productSelection: {
            productId: "prod_banner",
            version: 1,
            name: "Custom banner",
            mode: "ask",
            quantity: 12,
            choices: [
              { group: "Size", name: "2XL" },
              { group: "Orientation", name: "Landscape" },
              { group: "Pages", name: "Double-sided" },
            ],
          },
          agreedTerms: {
            use: "Storefront promo",
            placement: "outdoor",
          },
        }),
      ],
    } as unknown as Order;

    const comparison = specComparison(askOrder, []);
    const keys = comparison.rows.map((r) => r.item);
    expect(new Set(keys).size).toBe(keys.length);
    const byItem = Object.fromEntries(comparison.rows.map((r) => [r.item, r.ordered]));
    expect(byItem.Size).toContain("24x36 in");
    expect(byItem["Size choice"]).toBe("2XL");
    expect(byItem["Orientation (selected)"]).toBe("Landscape");
    expect(byItem["Pages (selected)"]).toBe("Double-sided");
    expect(byItem["Requested size"]).toBeUndefined();
    expect(whatToMake(askOrder)).toContain("12 pieces");
    expect(whatToMake(askOrder)).toContain("Size: 24x36 in");
    expect(whatToMake(askOrder)).toContain("2XL");
  });

  it("keeps legacy non-preview orders unchanged in QA comparison and quantity facts", () => {
    const legacyOrder = {
      id: "ord-legacy",
      title: "Flyers",
      quantity: 4,
      unit: "pack100",
      size: "A5",
      material: "Art paper 150gsm",
      finish: "Matte",
      subtotalMinor: 40000,
      totalMinor: 45000,
      productionItems: [
        line({
          itemName: "Flyers",
          quantity: 4,
          pricingUnit: "per_package",
          packageQty: 100,
          options: [{ groupName: "Binding", label: "Saddle stitch" }],
        }),
      ],
    } as unknown as Order;

    expect(allLinesHaveProductSelection(legacyOrder)).toBe(false);
    expect(orderSelectionQuantity(legacyOrder)).toBeNull();
    expect(orderSelectionSummary(legacyOrder)).toBeNull();
    const comparison = specComparison(legacyOrder, []);
    const byItem = Object.fromEntries(comparison.rows.map((r) => [r.item, r.ordered]));
    expect(byItem.Paper).toBe("Art paper 150gsm");
    expect(byItem.Finish).toBe("Matte");
    expect(byItem.Binding).toBe("Saddle stitch");
    expect(quantityFacts(legacyOrder).quantity).toBe("4 packs of 100");
    expect(quantityFacts(legacyOrder).unitPriceLabel).toBe("Unit price");
  });
});
