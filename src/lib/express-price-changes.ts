/**
 * Express price changes (issue report 14BC3220, gridgo-api#529). Contract:
 * "Chat, notifications, and staff read" in `gridgo-api/docs/EXPRESS_API.md`.
 *
 * On an Express job the shop can discuss the price in chat and send one
 * higher price; the client agrees, disagrees or lets the clock run out. A
 * shop can also lower the price, which applies at once with no client answer
 * (gridgo-api#570): each lower price is its own `result: "lowered"` row,
 * `source: "shop_lowered"`, whose listed price is the one it replaced. An Ask
 * price request (gridgo-api#530) has no listed price (`null`): the shop had
 * none and set one, submitted one for review, or said Not now. This
 * page only reads the outcome: `GET /ops/express/price-changes`, newest
 * first, in pages (`limit` ≤ 100, `nextOffset`). The API has no search or
 * filter, so the page reads every page (up to `PRICE_CHANGES_MAX_ROWS`) and
 * searches, filters and sorts what it read. No limits, warnings or pauses:
 * GRIDGO observes.
 */

import type { StatusIconName, StatusTone } from "@/lib/order-state";

export type PriceChangeResult =
  | "agreed"
  | "disagreed"
  | "timed_out"
  | "lowered"
  | "declined"
  | "pending_review";

export type PriceChangeReason =
  | "heavy_ink_or_photos"
  | "special_paper"
  | "file_needs_fixing"
  | "other";

export type ExpressProduct = {
  type: string;
  code: string;
  unit: string;
  unitCount: number;
  requiresManualSelection?: boolean;
};

export type ExpressPriceChange = {
  at: string;
  orderId: string;
  orderNumber: string;
  supplierId: string;
  shopName: string;
  source: string;
  product: ExpressProduct | null;
  /** Null on an Ask price request: the shop had no price listed. */
  listedPrintingMinor: number | null;
  /** Null when no price card went to the client, including a submission for review. */
  newPrintingMinor: number | null;
  reason: string | null;
  note: string | null;
  result: PriceChangeResult;
  chat: { path: string; messageId: string | null } | null;
};

export type PriceChangesPage = {
  priceChanges: ExpressPriceChange[];
  nextOffset: number | null;
};

/** Rows per read: the most the API allows. */
export const PRICE_CHANGES_PAGE_SIZE = 100;

/** The most rows the page reads; beyond it the page says it shows the newest only. */
export const PRICE_CHANGES_MAX_ROWS = 2000;

const RESULTS: Record<PriceChangeResult, { label: string; tone: StatusTone; icon: StatusIconName }> = {
  agreed: { label: "Agreed", tone: "success", icon: "circle-check" },
  disagreed: { label: "Disagreed", tone: "neutral", icon: "circle-x" },
  timed_out: { label: "Timed out", tone: "neutral", icon: "clock" },
  // Applied at once: the client was not asked.
  lowered: { label: "Shop lowered", tone: "info", icon: "trending-down" },
  // Ask price only: the shop chose Not now instead of setting a price.
  declined: { label: "Shop declined", tone: "neutral", icon: "ban" },
  pending_review: { label: "Awaiting review", tone: "neutral", icon: "clock" },
};

export const RESULT_ORDER: PriceChangeResult[] = [
  "agreed",
  "disagreed",
  "timed_out",
  "lowered",
  "declined",
  "pending_review",
];

export function resultChip(result: PriceChangeResult) {
  return RESULTS[result];
}

/** The shop's reason, in the words of its Send agreed price sheet. */
const REASONS: Record<PriceChangeReason, string> = {
  heavy_ink_or_photos: "Heavy ink or photos",
  special_paper: "Special paper",
  file_needs_fixing: "File needs fixing",
  other: "Other",
};

export function reasonLabel(reason: string | null): string | null {
  if (!reason) return null;
  return (REASONS as Record<string, string>)[reason] ?? sentence(reason.replace(/_/g, " "));
}

/**
 * How far the shop's price moved from the listed one (negative when it was
 * lowered), or null when none was sent or nothing was listed (Ask price).
 */
export function increaseMinor(row: ExpressPriceChange): number | null {
  if (row.newPrintingMinor == null || row.listedPrintingMinor == null) return null;
  return row.newPrintingMinor - row.listedPrintingMinor;
}

/** An Ask price request: the shop had no listed price for the product. */
export function isAskPrice(row: ExpressPriceChange): boolean {
  return row.listedPrintingMinor == null;
}

/**
 * The product as the API names it ("Documents", "A3", "Plans"), with its
 * billable quantity in its own unit. No product name is written here: the
 * code is shown in sentence case, and a short code with a digit in capitals.
 */
export function productLine(product: ExpressProduct | null): string | null {
  if (!product?.code) return null;
  const name = /\d/.test(product.code) && product.code.length <= 3
    ? product.code.toUpperCase()
    : sentence(product.code.replace(/_/g, " "));
  if (!product.unit || !Number.isFinite(product.unitCount)) return name;
  const unit = product.unitCount === 1 ? product.unit : `${product.unit}s`;
  return `${name}, ${product.unitCount} ${unit}`;
}

/** The order's chat in the reader's own tree (the desk opens on `?order=`). */
export function chatHref(tree: "ops" | "admin", row: ExpressPriceChange): string {
  return `/${tree}/order-chats?order=${encodeURIComponent(row.orderId)}`;
}

export function orderHref(tree: "ops" | "admin", row: ExpressPriceChange): string {
  return `/${tree}/orders/${encodeURIComponent(row.orderId)}`;
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isResult(value: unknown): value is PriceChangeResult {
  return (
    value === "agreed" ||
    value === "disagreed" ||
    value === "timed_out" ||
    value === "lowered" ||
    value === "declined" ||
    value === "pending_review"
  );
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function int(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function readProduct(value: unknown): ExpressProduct | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const code = str(raw.code);
  if (!code) return null;
  return {
    type: str(raw.type) ?? code,
    code,
    unit: str(raw.unit) ?? "",
    unitCount: int(raw.unitCount) ?? Number.NaN,
    requiresManualSelection: raw.requiresManualSelection === true,
  };
}

/** One row from the API, or null when it lacks what the list shows. */
export function readPriceChange(value: unknown): ExpressPriceChange | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const at = str(raw.at);
  const orderId = str(raw.orderId);
  const listed = int(raw.listedPrintingMinor);
  // Only an Ask price request may arrive without a listed price.
  if (!at || !orderId || !isResult(raw.result)) return null;
  if (listed == null && (raw.listedPrintingMinor !== null || raw.source !== "ask_price")) return null;
  const chat = raw.chat && typeof raw.chat === "object" ? (raw.chat as Record<string, unknown>) : null;
  return {
    at,
    orderId,
    orderNumber: str(raw.orderNumber) ?? orderId,
    supplierId: str(raw.supplierId) ?? "",
    shopName: str(raw.shopName) ?? "Print shop",
    source: str(raw.source) ?? "discussion",
    product: readProduct(raw.product),
    listedPrintingMinor: listed,
    newPrintingMinor: int(raw.newPrintingMinor),
    reason: str(raw.reason),
    note: str(raw.note),
    result: raw.result,
    chat: chat && str(chat.path) ? { path: str(chat.path)!, messageId: str(chat.messageId) } : null,
  };
}

export function readPriceChangesPage(body: unknown): PriceChangesPage {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const list = Array.isArray(raw.priceChanges) ? raw.priceChanges : [];
  return {
    priceChanges: list.map(readPriceChange).filter((row): row is ExpressPriceChange => row !== null),
    nextOffset: int(raw.nextOffset),
  };
}

/** Appends a later page, dropping a row already shown (the list can shift while paging). */
export function mergePriceChanges(
  shown: ExpressPriceChange[],
  next: ExpressPriceChange[],
): ExpressPriceChange[] {
  const seen = new Set(shown.map((row) => `${row.orderId}|${row.at}`));
  return [...shown, ...next.filter((row) => !seen.has(`${row.orderId}|${row.at}`))];
}

/**
 * Reads every page, newest first, so search, filters and sorting cover the
 * whole list. Stops at `maxRows` and says so (`complete: false`).
 */
export async function readAllPriceChanges(
  fetchPage: (offset: number, limit: number) => Promise<unknown>,
  maxRows = PRICE_CHANGES_MAX_ROWS,
): Promise<{ rows: ExpressPriceChange[]; complete: boolean }> {
  let rows: ExpressPriceChange[] = [];
  let offset: number | null = 0;
  while (offset != null && offset < maxRows) {
    const page = readPriceChangesPage(
      await fetchPage(offset, Math.min(PRICE_CHANGES_PAGE_SIZE, maxRows - offset)),
    );
    rows = mergePriceChanges(rows, page.priceChanges);
    // A next offset that does not move forward would loop: stop there.
    offset = page.nextOffset != null && page.nextOffset > offset ? page.nextOffset : null;
  }
  return { rows, complete: offset == null };
}
