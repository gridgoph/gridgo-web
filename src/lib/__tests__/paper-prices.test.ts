import { describe, expect, it } from "vitest";
import type { PaperListing, PaperPrices } from "../api/types";
import {
  documentTiers,
  paperChanges,
  paperDraft,
  printCell,
  printKey,
} from "../paper-prices";

const prices = { a4: { bw: 400, light: 700, full: 900 } };
const base: PaperListing = {
  itemId: "one",
  supplierServiceId: "service",
  name: "Office",
  productType: "documents",
  reviewStatus: "approved",
  editable: true,
  table: false,
  expressPricing: prices,
  approvedExpressPricing: prices,
  conversionPrices: { long: { bw: 300, light: 500, full: 500 } },
};

function edit(listing: PaperListing, size: string, values: Record<string, string>) {
  const saved: PaperPrices = {
    shopId: "shop",
    version: "v1",
    services: { documents: true, plans: false, scanCopy: false },
    canEdit: true,
    twoSided: true,
    trueScale: true,
    needsPrinterWidth: false,
    printerWidthInches: null,
    sizes: { documents: { long: false }, plans: {} },
    listings: [listing],
    scanners: [],
    minimumScanFeeMinor: 0,
  };
  const draft = paperDraft(saved);
  for (const tier of documentTiers) {
    if (tier.key in values)
      draft.inputs[printKey(listing, size, tier)] = values[tier.key];
  }
  return paperChanges(saved, draft);
}

describe("legacy document prices", () => {
  it.each([null, prices])(
    "compares option rates even on paused sizes with matrix %j",
    (expressPricing) => {
      const item = { ...base, expressPricing };
      expect(edit(item, "long", { bw: "3.00", light: "5", full: "5.0" }).changes).toEqual(
        {},
      );
      expect(edit(item, "long", { bw: "3", light: "8" }).changes).toEqual({
        listings: [{ itemId: "one", expressPricing: { long: { light: 800 } } }],
      });
    },
  );
  it("never borrows tiers for a stored row or invents an approved price", () => {
    const item = {
      ...base,
      reviewStatus: "pending",
      expressPricing: { long: { light: 800 } },
    };
    expect(documentTiers.map((tier) => printCell(item, "long", tier).initial)).toEqual([
      null,
      800,
      null,
    ]);
    expect(printCell(item, "long", documentTiers[1]).approved).toBeUndefined();
  });
  it("omits protected rows, unsupported options and whole-listing conflicts even with injected drafts", () => {
    for (const item of [
      { ...base, readOnlySizes: { long: "legacy_option_price_conflict" } },
      { ...base, readOnlyReason: "legacy_conversion_changed" },
    ]) {
      expect(edit(item, "long", { bw: "8" }).changes).toEqual({});
    }
    expect(edit(base, "short", { bw: "9" }).changes).toEqual({});
    expect(
      edit({ ...base, conversionPrices: { long: { bw: 300 } } }, "long", {
        light: "9",
        full: "9",
      }).changes,
    ).toEqual({});
  });
  it("blocks removal of every fallback tier, stored B&W and Full, last Light and pending conversion Light", () => {
    for (const [item, size, keys] of [
      [base, "long", ["bw", "light", "full"]],
      [base, "a4", ["bw", "full"]],
      [{ ...base, expressPricing: { a4: { light: 700 } } }, "a4", ["light"]],
      [
        { ...base, reviewStatus: "pending", approvedExpressPricing: null },
        "a4",
        ["light"],
      ],
    ] as const) {
      for (const key of keys) {
        const result = edit(item, size, { [key]: "" });
        expect(result.changes).toEqual({});
        expect(result.blockedRemovals).toHaveLength(1);
        expect(Object.values(result.errors)[0]).toMatch(/switch/);
      }
    }
  });
  it("allows independent Light removal from a stored multi-tier row and standard table clears", () => {
    expect(edit(base, "a4", { light: "" }).changes.listings?.[0].expressPricing).toEqual({
      a4: { light: null },
    });
    expect(
      edit({ ...base, table: true }, "a4", { full: "" }).changes.listings?.[0]
        .expressPricing,
    ).toEqual({ a4: { full: null } });
  });
});
