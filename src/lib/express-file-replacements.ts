/**
 * Express "File replaced" log (issue report EFF9504F, gridgo-api#532).
 * Contract: "Dashboard" under the file replacement section of
 * `gridgo-api/docs/EXPRESS_API.md`.
 *
 * A client can replace the file on an Express order until the shop starts
 * printing (at most twice). This page only reads the log:
 * `GET /ops/express/file-replacements`, newest first, in pages (`limit` ≤ 100,
 * `nextOffset`). Each row is one replacement sent to a shop: when, which
 * order and product, the old and new pages or sheets, the top-up the client
 * paid, and the shop's answer. The API has no search or filter, so the page
 * reads every page (up to `FILE_REPLACEMENTS_MAX_ROWS`) and searches, filters
 * and sorts what it read. Observe only: no action is offered here.
 */

import { productLine, type ExpressProduct } from "@/lib/express-price-changes";
import type { StatusIconName, StatusTone } from "@/lib/order-state";

export type FileReplacement = {
  id: string;
  orderId: string;
  orderNumber: string;
  lineItemId: string | null;
  /** Send time (confirmation time for a top-up), or the confirmed no-price decision. */
  at: string;
  product: ExpressProduct | null;
  oldUnitCount: number | null;
  newUnitCount: number | null;
  /** The verified top-up, kept even after a refund. 0 when nothing was paid. */
  differencePaidMinor: number;
  shopAnswer: string;
  answeredAt: string | null;
  answerBy: string | null;
  /** An unpaid re-send goes to the shop as a new order; its answer is that order's. */
  successorOrderId: string | null;
  /** A paid refusal: the client is owed a refund. */
  refundRequired: boolean;
};

export type FileReplacementsPage = {
  fileReplacements: FileReplacement[];
  nextOffset: number | null;
};

/** Rows per read: the most the API allows. */
export const FILE_REPLACEMENTS_PAGE_SIZE = 100;

/** The most rows the page reads; beyond it the page says it shows the newest only. */
export const FILE_REPLACEMENTS_MAX_ROWS = 2000;

type Chip = { label: string; tone: StatusTone; icon: StatusIconName };

/**
 * The shop's answer in plain words. `pending` and `resent` wait on the shop;
 * a successor order's own acceptance status (`expired`) reads as no answer.
 */
const ANSWERS: Record<string, Chip> = {
  accepted: { label: "Accepted", tone: "success", icon: "circle-check" },
  declined: { label: "Declined", tone: "neutral", icon: "circle-x" },
  timed_out: { label: "No answer", tone: "neutral", icon: "clock" },
  expired: { label: "No answer", tone: "neutral", icon: "clock" },
  pending: { label: "Waiting for shop", tone: "info", icon: "clock" },
  resent: { label: "Waiting for shop", tone: "info", icon: "clock" },
  no_shop_price: { label: "No shop price", tone: "neutral", icon: "ban" },
};

/** Answer filter options, in the order a reader scans them. */
export const ANSWER_ORDER = ["accepted", "declined", "timed_out", "no_shop_price", "pending"] as const;

/** One value per chip label, so the Answer filter has no duplicate options. */
export function answerKey(answer: string): string {
  if (answer === "expired") return "timed_out";
  if (answer === "resent") return "pending";
  return answer;
}

export function answerChip(answer: string): Chip {
  return (
    ANSWERS[answer] ?? {
      label: sentence(answer.replace(/_/g, " ")),
      tone: "neutral",
      icon: "circle-help",
    }
  );
}

/** "12 pages", in the product's own unit; null when the count is unknown. */
export function unitCountLine(product: ExpressProduct | null, count: number | null): string | null {
  if (count == null) return null;
  const unit = product?.unit;
  if (!unit) return String(count);
  return `${count} ${count === 1 ? unit : `${unit}s`}`;
}

/** The product's name only (no quantity): the row shows old and new counts itself. */
export function productName(product: ExpressProduct | null): string | null {
  if (!product) return null;
  return productLine({ ...product, unit: "", unitCount: Number.NaN });
}

export function orderHref(tree: "ops" | "admin", orderId: string): string {
  return `/${tree}/orders/${encodeURIComponent(orderId)}`;
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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

/** One row from the API, or null when it lacks what the log shows. */
export function readFileReplacement(value: unknown): FileReplacement | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = str(raw.id);
  const orderId = str(raw.orderId);
  const at = str(raw.at);
  if (!id || !orderId || !at) return null;
  return {
    id,
    orderId,
    orderNumber: str(raw.orderNumber) ?? orderId,
    lineItemId: str(raw.lineItemId),
    at,
    product: readProduct(raw.product),
    oldUnitCount: int(raw.oldUnitCount),
    newUnitCount: int(raw.newUnitCount),
    differencePaidMinor: int(raw.differencePaidMinor) ?? 0,
    shopAnswer: str(raw.shopAnswer) ?? "pending",
    answeredAt: str(raw.answeredAt),
    answerBy: str(raw.answerBy),
    successorOrderId: str(raw.successorOrderId),
    refundRequired: raw.refundRequired === true,
  };
}

export function readFileReplacementsPage(body: unknown): FileReplacementsPage {
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const list = Array.isArray(raw.fileReplacements) ? raw.fileReplacements : [];
  return {
    fileReplacements: list
      .map(readFileReplacement)
      .filter((row): row is FileReplacement => row !== null),
    nextOffset: int(raw.nextOffset),
  };
}

/** Appends a later page, dropping a row already shown (the list can shift while paging). */
export function mergeFileReplacements(
  shown: FileReplacement[],
  next: FileReplacement[],
): FileReplacement[] {
  const seen = new Set(shown.map((row) => row.id));
  return [...shown, ...next.filter((row) => !seen.has(row.id))];
}

/**
 * Reads every page, newest first, so search, filters and sorting cover the
 * whole log. Stops at `maxRows` and says so (`complete: false`).
 */
export async function readAllFileReplacements(
  fetchPage: (offset: number, limit: number) => Promise<unknown>,
  maxRows = FILE_REPLACEMENTS_MAX_ROWS,
): Promise<{ rows: FileReplacement[]; complete: boolean }> {
  let rows: FileReplacement[] = [];
  let offset: number | null = 0;
  while (offset != null && offset < maxRows) {
    const page = readFileReplacementsPage(
      await fetchPage(offset, Math.min(FILE_REPLACEMENTS_PAGE_SIZE, maxRows - offset)),
    );
    rows = mergeFileReplacements(rows, page.fileReplacements);
    // A next offset that does not move forward would loop: stop there.
    offset = page.nextOffset != null && page.nextOffset > offset ? page.nextOffset : null;
  }
  return { rows, complete: offset == null };
}
