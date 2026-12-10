import { describe, expect, it } from "vitest";

import {
  PRICING_FILTER,
  pricingSortValue,
  readShopExpressPricing,
  unpricedLine,
} from "@/lib/shop-express-pricing";

const documents = { type: "documents", code: "documents", unit: "page" };
const a3 = { type: "documents", code: "a3", unit: "page" };
const plans = { type: "plans", code: "plans", unit: "sheet" };

describe("shop Express pricing (No prices yet)", () => {
  it("reads the row flag and names every unpriced product from its code", () => {
    const pricing = readShopExpressPricing({
      supplierId: "s",
      noPricesYet: true,
      expressPricing: [
        { product: documents, noPricesYet: true },
        { product: a3, noPricesYet: true },
        { product: plans, noPricesYet: false },
        { product: null, noPricesYet: true },
        null,
      ],
    });
    expect(pricing).toEqual({ noPricesYet: true, unpriced: ["Documents", "A3"] });
    expect(unpricedLine(pricing!)).toBe("No price yet: Documents, A3");
  });

  it("is unknown (null) on an API that does not send the flag", () => {
    expect(readShopExpressPricing({ supplierId: "s" })).toBeNull();
    expect(readShopExpressPricing(null)).toBeNull();
    expect(pricingSortValue(null)).toBe("");
  });

  it("filters on the same value it sorts by", () => {
    const none = readShopExpressPricing({ noPricesYet: true })!;
    const some = readShopExpressPricing({ noPricesYet: false, expressPricing: [] })!;
    expect(PRICING_FILTER.map((option) => option.value)).toEqual([
      pricingSortValue(none),
      pricingSortValue(some),
    ]);
    expect(unpricedLine(some)).toBeNull();
  });
});
