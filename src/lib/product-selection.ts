/**
 * Confirmed product selection and accepted Ask terms projected on placed
 * preview product orders (`productionItems[].productSelection` and
 * `productionItems[].agreedTerms`; contract `gridgo-api/docs/PREVIEW_PRODUCTS_API.md`,
 * "Order reads").
 *
 * Pure formatting and defensive parsing over the immutable server snapshot:
 * never recalculates prices, never fetches listing terms, and never exposes
 * internal IDs (`productId`, `version`, `cellId`, `choice.id`).
 */

import type {
  Order,
  OrderProductAgreedTerms,
  OrderProductSelection,
  OrderProductSelectionMode,
  ProductionItem,
} from "@/lib/api/types";
import { describeQuantity } from "@/lib/quantity";

const VALID_MODES = new Set<OrderProductSelectionMode>([
  "each",
  "table",
  "pack",
  "area",
  "length",
  "unit",
  "job",
  "ask",
]);

const MEASURE_UNIT_LABELS: Record<string, string> = {
  foot: "ft",
  feet: "ft",
  ft: "ft",
  metre: "m",
  meter: "m",
  metres: "m",
  meters: "m",
  m: "m",
};

const PLACEMENT_LABELS: Record<string, string> = {
  indoor: "Indoor",
  outdoor: "Outdoor",
};

const COUNT_FORMAT = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 });

export type ParsedProductChoice = {
  group: string;
  name: string;
};

export type ParsedProductSelection = {
  name: string;
  description: string | null;
  mode: OrderProductSelectionMode;
  quantity: number;
  choices: ParsedProductChoice[];
  rush: boolean;
  size: string | null;
  material: string | null;
  packQty: number | null;
  widthMilli: number | null;
  heightMilli: number | null;
  lengthMilli: number | null;
  unit: string | null;
};

export type ParsedAgreedTerms = {
  use: string | null;
  placement: string | null;
  recommendedOptions: string | null;
};

export type ParsedSelectionItem = {
  id: string;
  itemName: string;
  selection: ParsedProductSelection;
  agreedTerms: ParsedAgreedTerms | null;
  /** Client's written size from `structuredSpec.size` (or single-line Ask `order.size` echo). */
  requestedSize: string | null;
};

export type SelectionRowKind =
  | "quantity"
  | "size"
  | "material"
  | "dimension"
  | "choice"
  | "turnaround"
  | "requested_size"
  | "agreed_use"
  | "agreed_placement"
  | "agreed_recommended";

export type SelectionRow = {
  key: string;
  kind: SelectionRowKind;
  label: string;
  value: string;
};

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function positiveInt(value: unknown, min = 1): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min
    ? value
    : null;
}

function normalizedKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Parse a stored `productSelection` snapshot defensively; returns null if absent or invalid. */
export function parseProductSelection(
  raw: OrderProductSelection | unknown,
): ParsedProductSelection | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const name = cleanText(record.name);
  const mode = record.mode;
  const quantity = positiveInt(record.quantity, 1);
  if (
    !name ||
    typeof mode !== "string" ||
    !VALID_MODES.has(mode as OrderProductSelectionMode) ||
    quantity == null
  ) {
    return null;
  }

  const rawChoices = Array.isArray(record.choices) ? record.choices : [];
  const seenChoices = new Set<string>();
  const choices: ParsedProductChoice[] = [];
  for (const entry of rawChoices) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const group = cleanText((entry as Record<string, unknown>).group);
    const choiceName = cleanText((entry as Record<string, unknown>).name);
    if (!group || !choiceName) continue;
    const dedupeKey = `${normalizedKey(group)}::${normalizedKey(choiceName)}`;
    if (seenChoices.has(dedupeKey)) continue;
    seenChoices.add(dedupeKey);
    choices.push({ group, name: choiceName });
  }

  const description = cleanText(record.description);
  return {
    name,
    description:
      description && normalizedKey(description) !== normalizedKey(name)
        ? description
        : null,
    mode: mode as OrderProductSelectionMode,
    quantity,
    choices,
    rush: record.rush === true,
    size: cleanText(record.size),
    material: cleanText(record.material),
    packQty: positiveInt(record.packQty, 2),
    widthMilli: positiveInt(record.widthMilli, 1),
    heightMilli: positiveInt(record.heightMilli, 1),
    lengthMilli: positiveInt(record.lengthMilli, 1),
    unit: cleanText(record.unit),
  };
}

/** Parse stored `agreedTerms` for accepted Ask orders; returns null when empty or malformed. */
export function parseAgreedTerms(
  raw: OrderProductAgreedTerms | unknown,
): ParsedAgreedTerms | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const use = cleanText(record.use);
  const rawPlacement = cleanText(record.placement);
  const placement = rawPlacement
    ? (PLACEMENT_LABELS[rawPlacement.toLowerCase()] ?? rawPlacement)
    : null;
  const recommendedOptions = cleanText(record.recommendedOptions);
  if (!use && !placement && !recommendedOptions) return null;
  return { use, placement, recommendedOptions };
}

/** Format an integer measured in thousandths (e.g. `2500` → `"2.5"`, `3000` → `"3"`). */
export function formatMilliValue(milli: number): string {
  const whole = Math.floor(milli / 1000);
  const remainder = milli % 1000;
  if (remainder === 0) return String(whole);
  const frac = String(remainder).padStart(3, "0").replace(/0+$/, "");
  return `${whole}.${frac}`;
}

export function formatMeasureUnit(unit: string | null | undefined): string | null {
  const cleaned = cleanText(unit);
  if (!cleaned) return null;
  return MEASURE_UNIT_LABELS[cleaned.toLowerCase()] ?? cleaned;
}

/** Mode-specific unit wording for a confirmed quantity. */
export function selectionQuantityUnit(selection: ParsedProductSelection): string {
  const { quantity, mode, packQty, unit } = selection;
  if (mode === "pack") {
    const noun = quantity === 1 ? "pack" : "packs";
    return packQty != null ? `${noun} of ${packQty}` : noun;
  }
  if (mode === "job") {
    return quantity === 1 ? "job" : "jobs";
  }
  if (mode === "unit") {
    return unit ?? (quantity === 1 ? "unit" : "units");
  }
  if (mode === "ask") {
    if (packQty != null) {
      const noun = quantity === 1 ? "pack" : "packs";
      return `${noun} of ${packQty}`;
    }
    if (unit) return unit;
  }
  return quantity === 1 ? "piece" : "pieces";
}

/** Real ordered quantity worded for the confirmed product mode. */
export function selectionQuantityLabel(selection: ParsedProductSelection): string {
  return `${selection.quantity} ${selectionQuantityUnit(selection)}`;
}

/** Dimensions row from thousandths-based `widthMilli`/`heightMilli` or `lengthMilli`. */
export function selectionDimensionRow(
  selection: ParsedProductSelection,
): SelectionRow | null {
  if (selection.widthMilli != null && selection.heightMilli != null) {
    const unit =
      formatMeasureUnit(selection.unit) ?? (selection.mode === "area" ? "ft" : null);
    const dims = `${formatMilliValue(selection.widthMilli)} × ${formatMilliValue(selection.heightMilli)}`;
    return {
      key: "dimension",
      kind: "dimension",
      label: "Dimensions",
      value: unit ? `${dims} ${unit}` : dims,
    };
  }
  if (selection.lengthMilli != null) {
    const unit = formatMeasureUnit(selection.unit);
    const len = formatMilliValue(selection.lengthMilli);
    return {
      key: "dimension",
      kind: "dimension",
      label: "Length",
      value: unit ? `${len} ${unit}` : len,
    };
  }
  return null;
}

/** Ordered, deduplicated detail rows for a confirmed product selection line. */
export function selectionDetailRows(item: ParsedSelectionItem): SelectionRow[] {
  const { selection, agreedTerms, requestedSize } = item;
  const rows: SelectionRow[] = [
    {
      key: "quantity",
      kind: "quantity",
      label: "Quantity",
      value: selectionQuantityLabel(selection),
    },
  ];
  const builtInLabels = new Set<string>(["quantity"]);

  if (selection.size) {
    rows.push({ key: "size", kind: "size", label: "Size", value: selection.size });
    builtInLabels.add("size");
  }
  if (selection.material) {
    rows.push({
      key: "material",
      kind: "material",
      label: "Material",
      value: selection.material,
    });
    builtInLabels.add("material");
  }

  const dimension = selectionDimensionRow(selection);
  if (dimension) {
    rows.push(dimension);
    builtInLabels.add(normalizedKey(dimension.label));
  }

  // Group choices by group label while preserving order and avoiding duplicates
  // against top-level `size` or `material` rows already emitted above.
  const grouped = new Map<string, { label: string; values: string[] }>();
  for (const choice of selection.choices) {
    const groupKey = normalizedKey(choice.group);
    const valueKey = normalizedKey(choice.name);
    if (
      groupKey === "size" &&
      selection.size &&
      normalizedKey(selection.size) === valueKey
    ) {
      continue;
    }
    if (
      groupKey === "material" &&
      selection.material &&
      normalizedKey(selection.material) === valueKey
    ) {
      continue;
    }
    const existing = grouped.get(groupKey);
    if (existing) {
      if (!existing.values.some((v) => normalizedKey(v) === valueKey)) {
        existing.values.push(choice.name);
      }
    } else {
      grouped.set(groupKey, { label: choice.group, values: [choice.name] });
    }
  }
  const choiceLabelKeys = new Set<string>();
  let choiceIndex = 0;
  for (const [groupKey, { label, values }] of grouped.entries()) {
    const collidesWithBuiltIn =
      builtInLabels.has(groupKey) || (selection.rush && groupKey === "turnaround");
    const displayLabel = collidesWithBuiltIn ? `${label} (option)` : label;
    choiceLabelKeys.add(normalizedKey(displayLabel));
    rows.push({
      key: `choice:${choiceIndex}:${groupKey}`,
      kind: "choice",
      label: displayLabel,
      value: values.join(", "),
    });
    choiceIndex += 1;
  }

  // Ask lines store the client's written size in `structuredSpec.size` (and
  // echo it on `order.size`), separate from any `Size` choice group. Show it as
  // "Requested size" whenever it is not already represented identically.
  if (requestedSize) {
    const reqKey = normalizedKey(requestedSize);
    const matchesTopSize =
      selection.size != null && normalizedKey(selection.size) === reqKey;
    const sizeChoices = grouped.get("size")?.values ?? [];
    const matchesSizeChoice = sizeChoices.some((v) => normalizedKey(v) === reqKey);
    if (!matchesTopSize && !matchesSizeChoice) {
      rows.push({
        key: "requested_size",
        kind: "requested_size",
        label: choiceLabelKeys.has("requested size")
          ? "Ask requested size"
          : "Requested size",
        value: requestedSize,
      });
    }
  }

  if (selection.rush) {
    rows.push({
      key: "turnaround",
      kind: "turnaround",
      label: "Turnaround",
      value: "Rush",
    });
  }

  if (agreedTerms) {
    if (agreedTerms.use) {
      rows.push({
        key: "agreed:use",
        kind: "agreed_use",
        label: choiceLabelKeys.has("use") ? "Ask use" : "Use",
        value: agreedTerms.use,
      });
    }
    if (agreedTerms.placement) {
      rows.push({
        key: "agreed:placement",
        kind: "agreed_placement",
        label: choiceLabelKeys.has("placement") ? "Ask placement" : "Placement",
        value: agreedTerms.placement,
      });
    }
    if (agreedTerms.recommendedOptions) {
      rows.push({
        key: "agreed:recommended",
        kind: "agreed_recommended",
        label: choiceLabelKeys.has("recommended options")
          ? "Ask recommended options"
          : "Recommended options",
        value: agreedTerms.recommendedOptions,
      });
    }
  }

  return rows;
}

/** Parse one production line into a `ParsedSelectionItem` when it carries a valid `productSelection`. */
export function parseSelectionItem(
  line: ProductionItem | null | undefined,
  order?: Pick<Order, "productionItems"> & Partial<Pick<Order, "size">>,
): ParsedSelectionItem | null {
  if (!line) return null;
  const selection = parseProductSelection(line.productSelection);
  if (!selection) return null;
  const specSize = cleanText(line.structuredSpec?.size);
  const singleLineOrder =
    !Array.isArray(order?.productionItems) || order.productionItems.length <= 1;
  const orderSize =
    !specSize && singleLineOrder && selection.mode === "ask"
      ? cleanText(order?.size)
      : null;
  return {
    id: line.id,
    itemName: cleanText(line.itemName) ?? selection.name,
    selection,
    agreedTerms: parseAgreedTerms(line.agreedTerms),
    requestedSize: specSize ?? orderSize,
  };
}

/** Extract all production lines that carry a valid confirmed `productSelection`. */
export function orderSelectionItems(
  order: Pick<Order, "productionItems"> & Partial<Pick<Order, "size">>,
): ParsedSelectionItem[] {
  const lines = Array.isArray(order.productionItems) ? order.productionItems : [];
  const items: ParsedSelectionItem[] = [];
  for (const line of lines) {
    const parsed = parseSelectionItem(line, order);
    if (parsed) items.push(parsed);
  }
  return items;
}

/** True when the order has lines and every line carries a confirmed `productSelection`. */
export function allLinesHaveProductSelection(
  order: Pick<Order, "productionItems">,
): boolean {
  const lines = Array.isArray(order.productionItems) ? order.productionItems : [];
  return lines.length > 0 && orderSelectionItems(order).length === lines.length;
}

/** True when a single production line carries a valid `productSelection`. */
export function lineHasProductSelection(line: ProductionItem | null | undefined): boolean {
  return parseProductSelection(line?.productSelection) !== null;
}

/** Real ordered quantity summary when all lines carry `productSelection`. */
export function orderSelectionQuantity(
  order: Pick<Order, "productionItems">,
): string | null {
  if (!allLinesHaveProductSelection(order)) return null;
  const items = orderSelectionItems(order);
  if (items.length === 1) return selectionQuantityLabel(items[0].selection);
  return items
    .map((item) => `${item.selection.name}: ${selectionQuantityLabel(item.selection)}`)
    .join(" · ");
}

/** Order quantity wording: confirmed product selection when present, else catalog unit. */
export function orderDisplayQuantity(
  order: Pick<Order, "quantity" | "unit" | "productionItems">,
): string {
  return orderSelectionQuantity(order) ?? describeQuantity(order.quantity, order.unit);
}

/** Ticket-card quantity `{ count, unit }` for shop board, table and Today views. */
export function orderSelectionTicketQuantity(
  order: Pick<Order, "productionItems">,
): { count: string; unit: string } | null {
  if (!allLinesHaveProductSelection(order)) return null;
  const items = orderSelectionItems(order);
  if (items.length === 1) {
    const { selection } = items[0];
    return {
      count: COUNT_FORMAT.format(selection.quantity),
      unit: selectionQuantityUnit(selection),
    };
  }
  const first = items[0].selection;
  const sameUnit = items.every(
    ({ selection }) =>
      selection.mode === first.mode &&
      selection.packQty === first.packQty &&
      normalizedKey(selection.unit ?? "") === normalizedKey(first.unit ?? ""),
  );
  if (sameUnit) {
    const total = items.reduce((sum, { selection }) => sum + selection.quantity, 0);
    return {
      count: COUNT_FORMAT.format(total),
      unit: selectionQuantityUnit({ ...first, quantity: total }),
    };
  }
  return {
    count: COUNT_FORMAT.format(items.length),
    unit: "lines",
  };
}

/**
 * Confirmed physical piece count for one preview product selection line:
 * `quantity * packQty` when `packQty >= 2`, else `quantity` (never multiplied
 * by area, length, or pages).
 */
export function selectionPhysicalCount(selection: ParsedProductSelection): number {
  return selection.packQty != null
    ? selection.quantity * selection.packQty
    : selection.quantity;
}

/**
 * Confirmed physical unit count for an order in shop capacity calculations.
 * Preserves `order.quantity || 0` for ordinary orders without `productSelection`
 * and sums line-by-line counts (including `quantity * packQty`) when any line
 * carries a confirmed `productSelection`.
 */
export function orderCapacityUnitCount(
  order: Pick<Order, "quantity" | "productionItems">,
): number {
  const lines = Array.isArray(order.productionItems) ? order.productionItems : [];
  const hasSelection = lines.some(
    (line) => parseProductSelection(line?.productSelection) !== null,
  );
  if (!hasSelection) return order.quantity || 0;
  return lines.reduce((sum, line) => {
    const selection = parseProductSelection(line?.productSelection);
    if (selection) return sum + selectionPhysicalCount(selection);
    const qty =
      typeof line?.quantity === "number" &&
      Number.isFinite(line.quantity) &&
      line.quantity > 0
        ? line.quantity
        : 0;
    return sum + qty;
  }, 0);
}

/** Compact one-line summary for collapsed headers and shop drawer "What to make". */
export function orderSelectionSummary(
  order: Pick<Order, "productionItems"> & Partial<Pick<Order, "size">>,
): string | null {
  const items = orderSelectionItems(order);
  if (!items.length) return null;
  return items
    .map((item) => {
      const rows = selectionDetailRows(item);
      const parts = [
        item.selection.name,
        ...rows
          .filter((row) => row.kind !== "agreed_recommended")
          .map((row) =>
            row.kind === "requested_size" ? `Size: ${row.value}` : row.value,
          ),
      ];
      return parts.join(" · ");
    })
    .join(" / ");
}
