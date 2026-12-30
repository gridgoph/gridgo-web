import type {
  PaperChanges,
  PaperListing,
  PaperPrices,
  PaperPricing,
  PaperRates,
  PaperScanner,
  PaperServices,
  PaperSettings,
  PlanPaper,
  PrinterWidth,
  ScannerWidth,
} from "./api/types";
import { formatPhp, minorToPesosInput, pesosToMinor } from "./format";

export const documents = ["a4", "short", "long", "a3"];
const plans = ["a2", "20x30", "a1", "24x36", "30x40", "a0", "36x42"];
const paired: Record<string, string> = { a2: "20x30", a1: "24x36", a0: "36x42" };
const originals: Record<string, number> = {
  a4: 210,
  a3: 297,
  a2: 420,
  "20x30": 508,
  a1: 594,
  "24x36": 610,
  "30x40": 762,
  a0: 841,
  "36x42": 914,
  other: 0,
};

export const sizeName = (size: string) =>
  size.includes("x")
    ? size.replace("x", " × ")
    : /^a\d$/.test(size)
      ? size.toUpperCase()
      : size[0].toUpperCase() + size.slice(1);
export const planSizes = (width: PrinterWidth | null) =>
  width === 24 ? plans.slice(0, 4) : plans;
const scannerPresets: [ScannerWidth, string][] = [
  [297, "A3"],
  [610, "24 in"],
  [914, "36 in"],
];
const isPreset = (width: number): width is ScannerWidth =>
  scannerPresets.some(([mm]) => width === mm);
export function scannerOptions(saved: number | null): [number, string][] {
  return saved && !isPreset(saved)
    ? [[saved, saved + " mm"], ...scannerPresets]
    : scannerPresets;
}
export const scanSizes = (width: number | null) =>
  Object.keys(originals).filter((size) => width && originals[size] <= width);

export type Tier = { label: string; key: string; paper?: PlanPaper };
export const documentTiers: Tier[] = [
  { label: "B&W", key: "bw" },
  { label: "Light colour", key: "light" },
  { label: "Full colour", key: "full" },
];
export const planTiers: Tier[] = [
  { label: "Whiteprint B&W", key: "bw", paper: "whiteprint" },
  { label: "Whiteprint colour", key: "colour", paper: "whiteprint" },
  { label: "Blue ink", key: "blue", paper: "blue_ink" },
  { label: "Blue paper", key: "blue", paper: "blue_paper" },
];

export function priceColumns(item: PaperListing, width: PrinterWidth | null) {
  if (item.productType === "documents")
    return documents.map((size) => ({ size, label: sizeName(size) }));
  // Only editable tables guarantee the standard size pairs.
  const pairedSizes = item.table && item.editable;
  return planSizes(width)
    .filter((size) => !pairedSizes || !Object.values(paired).includes(size))
    .map((size) => ({
      size,
      label:
        pairedSizes && paired[size]
          ? sizeName(size) + " / " + sizeName(paired[size])
          : sizeName(size),
    }));
}

export function rate(pricing: PaperPricing | null, size: string, tier: Tier) {
  const rows = tier.paper
    ? (pricing as { plans?: Partial<Record<PlanPaper, PaperRates>> } | null)?.plans?.[
        tier.paper
      ]
    : (pricing as PaperRates | null);
  return rows?.[size]?.[tier.key] ?? null;
}

// An explicit row replaces option pricing for that entire size. Never fill
// individual holes in it, or use a different revision as the draft baseline.
export function printCell(item: PaperListing, size: string, tier: Tier) {
  const legacy = item.productType === "documents" && !item.table;
  const stored = legacy ? (item.expressPricing as PaperRates | null)?.[size] : undefined;
  const fallback = legacy && !stored ? item.conversionPrices?.[size] : undefined;
  const initial = fallback
    ? (fallback[tier.key] ?? null)
    : rate(item.expressPricing, size, tier);
  const approvedRow = (item.approvedExpressPricing as PaperRates | null)?.[size];
  const protectedSize = !!item.readOnlySizes?.[size];
  const editable =
    item.editable &&
    !item.readOnlyReason &&
    !protectedSize &&
    (!legacy || !!stored || initial != null);
  // Pending conversions carry a private server token. Without a previous
  // matrix row we cannot prove Light is removable either.
  const canClear =
    !legacy ||
    (tier.key === "light" &&
      (stored?.bw != null || stored?.full != null) &&
      (item.reviewStatus === "approved" || !!approvedRow));
  return {
    initial,
    editable,
    canClear,
    // No approved matrix does not mean a legacy option costs nothing.
    approved:
      legacy && !approvedRow ? undefined : rate(item.approvedExpressPricing, size, tier),
  };
}

export type BlockedRemoval = {
  itemId: string;
  field: string;
  size: string;
  tier: string;
  price: number;
};

export const priceText = (minor: number | null | undefined) =>
  minor == null ? "" : minorToPesosInput(minor).replace(/\.00$/, "");

export type PaperDraft = {
  services: PaperServices;
  sizes: PaperSettings["sizes"];
  printerWidthInches: PrinterWidth | null;
  twoSided: boolean;
  trueScale: boolean;
  scanners: PaperScanner[];
  // Keep incomplete input as text. Only changed leaves become integer centavos.
  inputs: Record<string, string>;
};

export function paperDraft(saved: PaperPrices): PaperDraft {
  return {
    services: saved.services,
    sizes: saved.canEdit ? saved.sizes : { plans: {}, documents: {} },
    printerWidthInches: saved.canEdit ? saved.printerWidthInches : null,
    twoSided: saved.canEdit && saved.twoSided,
    trueScale: saved.canEdit && saved.trueScale,
    scanners: saved.canEdit ? saved.scanners : [],
    inputs: {},
  };
}

export const printKey = (item: PaperListing, size: string, tier: Tier) =>
  JSON.stringify([item.itemId, size, tier.paper, tier.key]);
export const feeKey = (scanner: PaperScanner, size: string) =>
  JSON.stringify([scanner.supplierServiceId, size]);

function switches<T extends Record<string, boolean>>(before: T, after: T) {
  const diff = Object.entries(after).filter(([key, value]) => before[key] !== value);
  return diff.length ? Object.fromEntries(diff) : undefined;
}

function amount(text: string) {
  if (!text.trim()) return null;
  // Commas in a short input are ambiguous (5,5 could mean 5.5 or 55).
  if (text.includes(",")) return NaN;
  return pesosToMinor(text) ?? NaN;
}

export function paperChanges(saved: PaperPrices, draft: PaperDraft) {
  const changes: PaperChanges = {};
  const blockedRemovals: BlockedRemoval[] = [];
  const errors: Record<string, string> = {};
  const { inputs, printerWidthInches } = draft;
  const services = switches(saved.services, draft.services);
  if (services) changes.services = services;
  if (!saved.canEdit) return { changes, errors, blockedRemovals };
  if (printerWidthInches && saved.printerWidthInches !== printerWidthInches)
    changes.printerWidthInches = printerWidthInches;
  for (const key of ["twoSided", "trueScale"] as const) {
    if (draft[key] !== saved[key]) changes[key] = draft[key];
  }
  for (const product of ["documents", "plans"] as const) {
    const sizes = switches(saved.sizes[product], draft.sizes[product]);
    if (!sizes) continue;
    if (product === "plans") {
      for (const size of Object.keys(sizes)) {
        if (!planSizes(printerWidthInches).includes(size)) {
          errors["size:" + size] =
            sizeName(size) + " has an unsaved change. Restore the wider setting to save or undo it first.";
          delete sizes[size];
        }
      }
    }
    if (Object.keys(sizes).length) (changes.sizes ??= {})[product] = sizes;
  }

  for (const item of saved.listings) {
    if (!item.editable || item.readOnlyReason) continue;
    const isPlan = item.productType === "plans";
    const docRates: PaperRates = {};
    const planRates: Partial<Record<PlanPaper, PaperRates>> = {};
    let remaining = false;
    let edited = false;
    // Check even hidden sizes. Never send a hidden price edit or drop it silently.
    for (const { size, label } of priceColumns(item, null)) {
      for (const tier of isPlan ? planTiers : documentTiers) {
        const key = printKey(item, size, tier);
        const { initial: old, editable, canClear } = printCell(item, size, tier);
        if (!editable) {
          if (old !== null) remaining = true;
          continue;
        }
        const value = key in inputs ? amount(inputs[key]) : old;
        if (value !== null) remaining = true;
        if (value === old) continue;
        const field = item.name + " · " + label + " " + tier.label;
        if (value === null && old !== null && !canClear) {
          remaining = true;
          errors[key] =
            field +
            " must keep a price. Use the " +
            label +
            " switch to pause this size.";
          blockedRemovals.push({
            itemId: item.itemId,
            field: key,
            size,
            tier: tier.label,
            price: old,
          });
        } else if (isPlan && !planSizes(printerWidthInches).includes(size)) {
          errors[key] =
            field +
            " has an unsaved price. Restore the wider setting to save or undo it first.";
        } else if (
          value !== null &&
          (!Number.isSafeInteger(value) || value <= 0 || value % 100 !== 0)
        ) {
          errors[key] = field + " needs a positive whole peso amount.";
        } else {
          const rows = tier.paper ? (planRates[tier.paper] ??= {}) : docRates;
          (rows[size] ??= {})[tier.key] = value;
          edited = true;
        }
      }
    }
    if (edited && !remaining)
      errors[item.itemId] =
        "Keep one price for " + item.name + ". Pause sizes with the switches.";
    if (edited)
      (changes.listings ??= []).push({
        itemId: item.itemId,
        expressPricing: isPlan ? { plans: planRates } : docRates,
      });
  }

  draft.scanners.forEach((line, index) => {
    const old = saved.scanners[index];
    const patch: NonNullable<PaperChanges["scanners"]>[number] = {
      supplierServiceId: line.supplierServiceId,
    };
    if (line.enabled !== old.enabled) patch.enabled = line.enabled;
    if (line.maxScanWidthMm && line.maxScanWidthMm !== old.maxScanWidthMm) {
      if (isPreset(line.maxScanWidthMm)) patch.maxScanWidthMm = line.maxScanWidthMm;
      else errors[line.supplierServiceId] = "Choose a supported scanner width.";
    }
    for (const size of Object.keys(originals)) {
      const key = feeKey(line, size);
      if (!(key in inputs)) continue;
      const value = amount(inputs[key]);
      if (value === (old.scanFeesMinor[size] ?? null)) continue;
      if (!scanSizes(line.maxScanWidthMm).includes(size)) {
        errors[key] =
          "Restore the wider scanner setting to save or undo the " +
          sizeName(size) +
          " fee first.";
      } else if (
        value !== null &&
        (!Number.isSafeInteger(value) ||
          value < saved.minimumScanFeeMinor ||
          value > 100_000_000)
      ) {
        errors[key] =
          "Enter a " +
          sizeName(size) +
          " fee from " +
          formatPhp(saved.minimumScanFeeMinor) +
          " to ₱1,000,000.00.";
      } else {
        (patch.scanFeesMinor ??= {})[size] = value;
      }
    }
    if (Object.keys(patch).length > 1) {
      if (!line.maxScanWidthMm)
        errors[line.supplierServiceId] =
          "Choose a scanner width for line " + (index + 1) + ".";
      (changes.scanners ??= []).push(patch);
    }
  });
  return { changes, errors, blockedRemovals };
}
