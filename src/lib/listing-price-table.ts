/**
 * Add products price-table listings (gridgo-supplier#347, server PRs S1/S1b/S2/S3;
 * contract `gridgo-api/docs/PRODUCT_TEMPLATES_API.md`).
 *
 * Pure helpers only: normalize the server's `table`, `unitName`,
 * `minimumOrderPieces`, `acceptedFormats`, Express pricing presence and option
 * `specBinding.axes`, build the row × column price grid, and format unit,
 * price, minimum and accepted file/link lines in plain staff wording. Listings
 * without a table stay untouched.
 */

import { formatPhp } from "@/lib/format";
import type { PriceFlag } from "@/lib/product-templates";

export type OptionAxes = {
  row: string;
  column: string;
  extra?: string;
};

export type AcceptedFormatInfo = {
  code: string;
  displayName: string | null;
  inputKind: "file" | "url" | null;
};

export type PriceTableRow = {
  key: string;
  label: string;
  hint: string | null;
  shopName: string | null;
};

export type PriceTableAxisEntry = {
  key: string;
  label: string;
  hint: string | null;
};

export type PriceTableExtraAxis = {
  key: string;
  label: string;
  values: PriceTableAxisEntry[];
};

export type ListingPriceTable = {
  rowHeader: string;
  rows: PriceTableRow[];
  columns: PriceTableAxisEntry[];
  extraAxis: PriceTableExtraAxis | null;
};

export type AddProductsExpressKind = "documents" | "plans";

/**
 * Shown instead of "On the board" for a Documents or Plans table that has no
 * live Express pricing yet (saved under S2 before Express price rows exist).
 */
export const EXPRESS_TABLE_NOT_SOLD_LABEL = "Not sold yet: Express prices come later";

export type PriceGridCell =
  | {
      offered: true;
      priceMinor: number;
      optionId: string;
      optionKey: string;
      label: string;
      flag: PriceFlag | null;
    }
  | {
      offered: false;
    };

export type PriceGridRow = {
  row: PriceTableRow;
  cells: PriceGridCell[];
};

export type PriceGridSection = {
  extraKey: string | null;
  extraLabel: string | null;
  extraHint: string | null;
  rows: PriceGridRow[];
  pricedCount: number;
  totalCells: number;
};

export type PriceGrid = {
  rowHeader: string;
  columns: PriceTableAxisEntry[];
  extraAxisLabel: string | null;
  sections: PriceGridSection[];
  pricedCount: number;
  totalCells: number;
  /** Active spec options that could not be placed in any cell of the grid. */
  unplacedCount: number;
};

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isPositiveInt(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function readAxisEntry(value: unknown): PriceTableAxisEntry | null {
  if (!isRecord(value)) return null;
  const key = str(value.key);
  const label = str(value.label);
  if (!key || !label) return null;
  return { key, label, hint: str(value.hint) };
}

function readRowEntry(value: unknown): PriceTableRow | null {
  const base = readAxisEntry(value);
  if (!base || !isRecord(value)) return null;
  return { ...base, shopName: str(value.shopName) };
}

/** Read `item.table` from a server catalog item, or null for non-table listings. */
export function readListingPriceTable(value: unknown): ListingPriceTable | null {
  if (!isRecord(value)) return null;
  const rows = Array.isArray(value.rows)
    ? value.rows.map(readRowEntry).filter((entry): entry is PriceTableRow => entry != null)
    : [];
  const columns = Array.isArray(value.columns)
    ? value.columns
        .map(readAxisEntry)
        .filter((entry): entry is PriceTableAxisEntry => entry != null)
    : [];
  if (!rows.length || !columns.length) return null;

  let extraAxis: PriceTableExtraAxis | null = null;
  if (isRecord(value.extraAxis)) {
    const key = str(value.extraAxis.key);
    const label = str(value.extraAxis.label);
    const values = Array.isArray(value.extraAxis.values)
      ? value.extraAxis.values
          .map(readAxisEntry)
          .filter((entry): entry is PriceTableAxisEntry => entry != null)
      : [];
    if (key && label && values.length) {
      extraAxis = { key, label, values };
    }
  }

  return {
    rowHeader: str(value.rowHeader) ?? "",
    rows,
    columns,
    extraAxis,
  };
}

/** Read `option.specBinding.axes` (`{ row, column, extra? }`) when present. */
export function readOptionAxes(specBinding: unknown): {
  axes: OptionAxes | null;
  optionKey: string | null;
} {
  if (!isRecord(specBinding)) return { axes: null, optionKey: null };
  const optionKey = str(specBinding.value);
  if (!isRecord(specBinding.axes)) return { axes: null, optionKey };
  const row = str(specBinding.axes.row);
  const column = str(specBinding.axes.column);
  if (!row || !column) return { axes: null, optionKey };
  const extra = str(specBinding.axes.extra);
  return {
    axes: extra ? { row, column, extra } : { row, column },
    optionKey,
  };
}

/** Read `item.template.addProductsExpress` (`"documents" | "plans"`), or null. */
export function readAddProductsExpress(rawItem: Raw): AddProductsExpressKind | null {
  const template = isRecord(rawItem.template) ? rawItem.template : null;
  const kind = template ? str(template.addProductsExpress) : null;
  return kind === "documents" || kind === "plans" ? kind : null;
}

/**
 * True when a listing is Express-only and cannot appear on the public client
 * catalogue (`gridgo-api/src/supplier-catalog.js` `express_only` blocker):
 * Ask-price listings (`template.expressAskPrice`), Add-products Express
 * tables (`template.addProductsExpress`), or an explicit `expressOnly: true`.
 */
export function readExpressOnlyListing(rawItem: Raw): boolean {
  if (rawItem.expressOnly === true) return true;
  if (readAddProductsExpress(rawItem)) return true;
  const template = isRecord(rawItem.template) ? rawItem.template : null;
  if (!template) return false;
  return Boolean(str(template.expressAskPrice) || template.expressAskPrice === true);
}

/**
 * Mirrors `tableExpressPriced` in `gridgo-api/src/add-products-express.js` (S3):
 * true when an Add products Documents/Plans listing carries at least one
 * positive Express price row in `expressPricing`.
 */
export function readHasExpressPricing(
  rawItem: Raw,
  addProductsExpress: AddProductsExpressKind | null,
): boolean {
  if (!addProductsExpress) return false;
  const pricing = rawItem.expressPricing;
  if (!isRecord(pricing)) return false;
  if (addProductsExpress === "plans") {
    const plans = pricing.plans;
    if (!isRecord(plans)) return false;
    return Object.values(plans).some(
      (sizes) =>
        isRecord(sizes) &&
        Object.values(sizes).some(
          (tiers) => isRecord(tiers) && Object.values(tiers).some(isPositiveInt),
        ),
    );
  }
  return Object.entries(pricing).some(
    ([paper, tiers]) =>
      paper !== "plans" && isRecord(tiers) && Object.values(tiers).some(isPositiveInt),
  );
}

/**
 * True for an Add products Documents/Plans table that the server sells nowhere
 * yet (no live Express flag or no Express price rows). Once the server returns
 * `express: true` with `expressPricing` rows (S3), returns false so the listing
 * shows the existing Express chip and board state like any Express listing.
 */
export function isExpressTableNotSoldYet(listing: {
  addProductsExpress?: AddProductsExpressKind | null;
  express?: boolean | null;
  hasExpressPricing?: boolean;
}): boolean {
  if (!listing.addProductsExpress) return false;
  return listing.express !== true || listing.hasExpressPricing !== true;
}

/**
 * Read `acceptedFormats` keeping displayName and inputKind from the server so
 * staff screens can separate uploaded files from links without guessing.
 */
export function readAcceptedFormats(value: unknown): AcceptedFormatInfo[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: AcceptedFormatInfo[] = [];
  for (const entry of value) {
    let code: string | null = null;
    let displayName: string | null = null;
    let inputKind: "file" | "url" | null = null;
    if (typeof entry === "string") {
      code = str(entry);
    } else if (isRecord(entry)) {
      code = str(entry.code) ?? str(entry.formatCode);
      displayName = str(entry.displayName) ?? str(entry.display_name);
      const rawKind = str(entry.inputKind) ?? str(entry.input_kind);
      inputKind = rawKind === "file" || rawKind === "url" ? rawKind : null;
    }
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, displayName, inputKind });
  }
  return out;
}

/** Link format codes in `gridgo-api/src/reference-data.js` (fallback only when `inputKind` is absent). */
const KNOWN_LINK_CODES = new Set([
  "canva_link",
  "google_drive",
  "dropbox",
  "we_transfer",
  "other_link",
]);

/** Default labels from `gridgo-api/src/reference-data.js` (fallback only when `displayName` is absent). */
const FALLBACK_FORMAT_NAMES: Record<string, string> = {
  pdf: "PDF",
  docx: "Word document",
  png: "PNG",
  jpeg: "JPEG",
  webp: "WebP",
  psd: "Adobe Photoshop",
  canva_link: "Canva link",
  google_drive: "Google Drive",
  dropbox: "Dropbox",
  we_transfer: "WeTransfer",
  other_link: "Other link",
  "3mf": "3MF",
  stl: "STL",
};

export type FormatLookupEntry = {
  displayName: string;
  inputKind: "file" | "url";
};

/**
 * Split a listing's accepted formats into files and links for staff display.
 * Uses the server's `displayName` and `inputKind` first; falls back to the
 * format reference map or known codes when older fixtures omit them.
 */
export function splitAcceptedFormats(
  listing: {
    acceptedFormats?: readonly AcceptedFormatInfo[];
    formatCodes: readonly string[];
  },
  lookup?: ReadonlyMap<string, FormatLookupEntry>,
  formatName?: (code: string) => string,
): { files: string[]; links: string[] } {
  const entries: AcceptedFormatInfo[] =
    listing.acceptedFormats && listing.acceptedFormats.length
      ? [...listing.acceptedFormats]
      : listing.formatCodes.map((code) => ({ code, displayName: null, inputKind: null }));

  const files: string[] = [];
  const links: string[] = [];
  for (const entry of entries) {
    const ref = lookup?.get(entry.code);
    const kind =
      entry.inputKind ??
      ref?.inputKind ??
      (KNOWN_LINK_CODES.has(entry.code) ? "url" : "file");
    const name =
      entry.displayName ??
      ref?.displayName ??
      (formatName ? formatName(entry.code) : null) ??
      FALLBACK_FORMAT_NAMES[entry.code] ??
      entry.code.replace(/_/g, " ");
    if (kind === "url") links.push(name);
    else files.push(name);
  }
  return { files, links };
}

/** True when a listing carries an Add products price table. */
export function hasPriceTable(listing: { table?: ListingPriceTable | null }): boolean {
  return listing.table != null;
}

function capitalizeFirst(value: string): string {
  return value ? value[0]!.toUpperCase() + value.slice(1) : value;
}

type UnitFields = {
  unitName?: string | null;
  pricingUnit: string;
  packageQty: number | null;
};

/** Unit suffix attached to each cell price: `"/page"`, `"/sheet"`, `"per pack of 100"`. */
export function cellUnitSuffix(listing: UnitFields): string {
  const noun = listing.unitName?.trim();
  if (!noun) {
    if (listing.pricingUnit === "per_package" && listing.packageQty != null) {
      return `per pack of ${listing.packageQty}`;
    }
    if (listing.pricingUnit === "per_page") return "/page";
    return "/piece";
  }
  if (listing.pricingUnit === "per_package" && listing.packageQty != null) {
    return noun.toLowerCase() === "dozen" && listing.packageQty === 12
      ? "per dozen"
      : `per ${noun} of ${listing.packageQty}`;
  }
  return `/${noun}`;
}

/** Full cell label using `formatPhp` consistently: `"₱3.00 /page"`, `"₱480.00 per pack of 100"`. */
export function formatCellPrice(minor: number, listing: UnitFields): string {
  return `${formatPhp(minor)} ${cellUnitSuffix(listing)}`;
}

/** Standalone unit name for staff facts and badges: `"Page"`, `"Pack of 100"`, `"Box of 100"`. */
export function unitDisplayName(listing: UnitFields): string {
  const noun = listing.unitName?.trim();
  if (!noun) {
    if (listing.pricingUnit === "per_package") {
      return listing.packageQty ? `Pack of ${listing.packageQty}` : "Pack";
    }
    if (listing.pricingUnit === "per_page") return "Page";
    return "Piece";
  }
  const lower = noun.toLowerCase();
  if (listing.pricingUnit === "per_package" && listing.packageQty != null) {
    if (lower === "dozen" && listing.packageQty === 12) return "Dozen (12)";
    const title =
      lower === "pack" ? "Pack" : lower === "box" ? "Box" : capitalizeFirst(noun);
    return `${title} of ${listing.packageQty}`;
  }
  switch (lower) {
    case "page":
      return "Page";
    case "sheet":
      return "Sheet";
    case "pc":
      return "Piece";
    case "set":
      return "Set";
    case "shirt":
      return "Shirt";
    default:
      return capitalizeFirst(noun);
  }
}

function pluralizeUnitWord(noun: string, count: number): string {
  const lower = noun.toLowerCase();
  if (lower === "pc" || lower === "piece") return count === 1 ? "piece" : "pieces";
  if (count === 1) return noun;
  if (/(?:s|x|z|ch|sh)$/i.test(noun)) return `${noun}es`;
  if (/[^aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
  return `${noun}s`;
}

function packCountText(packs: number, noun: string, packageQty: number): string {
  const lower = noun.toLowerCase();
  const count = packs.toLocaleString("en-PH");
  if (lower === "dozen" && packageQty === 12) return `${count} dozen`;
  if (lower === "pack") return `${count} ${packs === 1 ? "pack" : "packs"} of ${packageQty}`;
  if (lower === "box") return `${count} ${packs === 1 ? "box" : "boxes"} of ${packageQty}`;
  return packs === 1 ? `1 ${noun} of ${packageQty}` : `${count} × ${noun} of ${packageQty}`;
}

/**
 * Minimum order for a table listing:
 * - package units: pieces with the pack count (`"200 pieces (2 packs of 100)"`);
 * - non-pack units: the listing's own unit (`"1 sheet"`, `"5 rolls"`, `"12 shirts"`, `"150 pieces"`);
 * - none: `"No minimum"`.
 */
export function minimumOrderLine(listing: {
  minimumOrderPieces?: number | null;
  minimumOrderQuantity: number | null;
  pricingUnit: string;
  packageQty: number | null;
  unitName?: string | null;
}): string {
  const pieces = listing.minimumOrderPieces;
  if (pieces == null || pieces <= 0) return "No minimum";
  const count = pieces.toLocaleString("en-PH");
  if (
    listing.pricingUnit === "per_package" &&
    listing.packageQty != null &&
    listing.minimumOrderQuantity != null &&
    listing.minimumOrderQuantity > 0
  ) {
    const piecesText = pieces === 1 ? "1 piece" : `${count} pieces`;
    const noun = listing.unitName?.trim() || "pack";
    return `${piecesText} (${packCountText(listing.minimumOrderQuantity, noun, listing.packageQty)})`;
  }
  const noun = listing.unitName?.trim();
  const unitWord = noun ? pluralizeUnitWord(noun, pieces) : pieces === 1 ? "piece" : "pieces";
  return `${count} ${unitWord}`;
}

/** Primary and secondary text for a row header, honouring the shop's own row name. */
export function rowHeaderText(row: PriceTableRow): { primary: string; secondary: string | null } {
  if (row.shopName) {
    if (row.shopName.toLowerCase() === row.label.toLowerCase()) {
      return { primary: row.shopName, secondary: row.hint };
    }
    const detail = row.hint ? `${row.label} · ${row.hint}` : row.label;
    return { primary: row.shopName, secondary: detail };
  }
  return { primary: row.label, secondary: row.hint };
}

type GridListingInput = {
  basePriceMinor: number;
  table?: ListingPriceTable | null;
  groups: ReadonlyArray<{
    kind: string;
    options: ReadonlyArray<{
      id: string;
      label: string;
      priceModifierMinor: number;
      active: boolean;
      axes?: OptionAxes | null;
      optionKey?: string | null;
    }>;
  }>;
};

function cellMapKey(row: string, column: string, extra?: string | null): string {
  return extra ? `${row}\0${column}\0${extra}` : `${row}\0${column}`;
}

/**
 * Build the rows × columns grid (one section per extraAxis value when present)
 * from the listing's `table` and active spec options bound via `specBinding.axes`.
 * Any box with no matching option becomes `{ offered: false }`. Any active spec
 * option that cannot be placed in the grid is counted in `unplacedCount` rather
 * than dropped silently.
 */
export function buildPriceGrid(
  listing: GridListingInput,
  flags: readonly PriceFlag[] = [],
): PriceGrid | null {
  const table = listing.table;
  if (!table) return null;

  const flagByKey = new Map(flags.map((flag) => [flag.optionKey, flag]));
  const rowKeys = new Set(table.rows.map((row) => row.key));
  const colKeys = new Set(table.columns.map((col) => col.key));
  const hasExtraAxis = table.extraAxis != null;
  const extraKeys = new Set((table.extraAxis?.values ?? []).map((entry) => entry.key));

  const offered = new Map<
    string,
    { priceMinor: number; optionId: string; optionKey: string; label: string; flag: PriceFlag | null }
  >();
  let unplacedCount = 0;

  for (const group of listing.groups) {
    if (group.kind !== "spec") continue;
    for (const option of group.options) {
      if (!option.active) continue;
      let axes = option.axes ?? null;
      if (!axes && option.optionKey) {
        const parts = option.optionKey.split(".");
        if (
          parts.length === 2 &&
          !hasExtraAxis &&
          rowKeys.has(parts[0]!) &&
          colKeys.has(parts[1]!)
        ) {
          axes = { row: parts[0]!, column: parts[1]! };
        } else if (
          parts.length === 3 &&
          hasExtraAxis &&
          rowKeys.has(parts[0]!) &&
          colKeys.has(parts[1]!) &&
          extraKeys.has(parts[2]!)
        ) {
          axes = { row: parts[0]!, column: parts[1]!, extra: parts[2]! };
        }
      }
      const validExtra = hasExtraAxis
        ? Boolean(axes?.extra && extraKeys.has(axes.extra))
        : !axes?.extra;
      if (!axes || !rowKeys.has(axes.row) || !colKeys.has(axes.column) || !validExtra) {
        unplacedCount += 1;
        continue;
      }
      const key = cellMapKey(axes.row, axes.column, axes.extra);
      if (offered.has(key)) {
        unplacedCount += 1;
        continue;
      }
      const optionKey =
        option.optionKey ??
        (axes.extra ? `${axes.row}.${axes.column}.${axes.extra}` : `${axes.row}.${axes.column}`);
      offered.set(key, {
        priceMinor: listing.basePriceMinor + option.priceModifierMinor,
        optionId: option.id,
        optionKey,
        label: option.label,
        flag: flagByKey.get(optionKey) ?? null,
      });
    }
  }

  const slices: Array<{ key: string | null; label: string | null; hint: string | null }> =
    table.extraAxis
      ? table.extraAxis.values.map((entry) => ({
          key: entry.key,
          label: entry.label,
          hint: entry.hint,
        }))
      : [{ key: null, label: null, hint: null }];

  let totalPriced = 0;
  let totalCells = 0;

  const sections: PriceGridSection[] = slices.map((slice) => {
    let sectionPriced = 0;
    const sectionTotal = table.rows.length * table.columns.length;
    const rows: PriceGridRow[] = table.rows.map((row) => ({
      row,
      cells: table.columns.map((column): PriceGridCell => {
        const hit = offered.get(cellMapKey(row.key, column.key, slice.key));
        if (!hit) return { offered: false };
        sectionPriced += 1;
        return { offered: true, ...hit };
      }),
    }));
    totalPriced += sectionPriced;
    totalCells += sectionTotal;
    return {
      extraKey: slice.key,
      extraLabel: slice.label,
      extraHint: slice.hint,
      rows,
      pricedCount: sectionPriced,
      totalCells: sectionTotal,
    };
  });

  return {
    rowHeader: table.rowHeader,
    columns: table.columns,
    extraAxisLabel: table.extraAxis?.label ?? null,
    sections,
    pricedCount: totalPriced,
    totalCells,
    unplacedCount,
  };
}

/** Concise one-line summary for list rows: `"Price table · 9 of 12 offered"`. */
export function priceTableSummary(
  listing: GridListingInput & {
    minimumOrderPieces?: number | null;
    pricingUnit: string;
    packageQty: number | null;
    unitName?: string | null;
  },
): string | null {
  const grid = buildPriceGrid(listing);
  if (!grid) return null;
  const parts = [`Price table · ${grid.pricedCount} of ${grid.totalCells} offered`];
  if (listing.minimumOrderPieces != null && listing.minimumOrderPieces > 0) {
    const count = listing.minimumOrderPieces.toLocaleString("en-PH");
    const isPack = listing.pricingUnit === "per_package" && listing.packageQty != null;
    const noun = !isPack ? listing.unitName?.trim() : null;
    const word = noun
      ? pluralizeUnitWord(noun, listing.minimumOrderPieces)
      : listing.minimumOrderPieces === 1
        ? "piece"
        : "pieces";
    parts.push(`Min ${count} ${word}`);
  }
  return parts.join(" · ");
}
