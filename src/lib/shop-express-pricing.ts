/**
 * "No prices yet" (issue report B5D1C667, gridgo-api#530). Contract: the
 * `GET /ops/shops/map-visibility` row in the Ask price section of
 * `gridgo-api/docs/EXPRESS_API.md`.
 *
 * Many approved shops have not set Express prices, so clients never get an
 * instant price from them; with Ask price on, they show as "Ask price"
 * instead. The map-visibility list carries, per shop, `noPricesYet` (the
 * API's default product, Documents) and `expressPricing: [{ product,
 * noPricesYet }]` for every Express product. The Shop hours list tags and
 * filters on it. Observe only: nothing here sets or asks for a price.
 *
 * Product names come from the API's product codes, never written here.
 */

import { productLine } from "@/lib/express-price-changes";
import type { StatusIconName, StatusTone } from "@/lib/order-state";

export type ShopExpressPricing = {
  /** The API's row flag: no live price for its default product (Documents). */
  noPricesYet: boolean;
  /** Every Express product this shop has no live price for, by name. */
  unpriced: string[];
};

export const NO_PRICES_YET: { label: string; tone: StatusTone; icon: StatusIconName } = {
  label: "No prices yet",
  tone: "neutral",
  icon: "circle-dashed",
};

/** Filter values: equal to `pricingSortValue(...)`. */
export const PRICING_FILTER = [
  { value: "1", label: "No prices yet" },
  { value: "0", label: "Has prices" },
] as const;

/**
 * "1" for a shop with no prices yet, "0" for one with prices, "" when
 * unknown. A string, because the table's filter counts key on the raw value.
 */
export function pricingSortValue(pricing: ShopExpressPricing | null | undefined): string {
  if (!pricing) return "";
  return pricing.noPricesYet ? "1" : "0";
}

/** A product's name from its code ("Documents", "A3", "Plans"). */
function productName(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const code = typeof raw.code === "string" && raw.code ? raw.code : null;
  if (!code) return null;
  const type = typeof raw.type === "string" && raw.type ? raw.type : code;
  return productLine({ type, code, unit: "", unitCount: Number.NaN });
}

/**
 * One shop's pricing from its map-visibility row, or null when this API does
 * not send it yet (the column then stays out).
 */
export function readShopExpressPricing(row: unknown): ShopExpressPricing | null {
  if (!row || typeof row !== "object") return null;
  const raw = row as Record<string, unknown>;
  if (typeof raw.noPricesYet !== "boolean") return null;
  const products = Array.isArray(raw.expressPricing) ? raw.expressPricing : [];
  const unpriced: string[] = [];
  for (const entry of products) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (item.noPricesYet !== true) continue;
    const name = productName(item.product);
    if (name && !unpriced.includes(name)) unpriced.push(name);
  }
  return { noPricesYet: raw.noPricesYet, unpriced };
}

/** The line under the tag: which products have no price yet. */
export function unpricedLine(pricing: ShopExpressPricing): string | null {
  if (!pricing.unpriced.length) return null;
  return `No price yet: ${pricing.unpriced.join(", ")}`;
}
