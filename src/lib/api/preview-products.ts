import { ApiError, apiRequest, isApiError, listAcceptedFileFormats } from "./client";
import type { StoredFile, SupplierService } from "./types";
import type { ProductionTimeChoice } from "@/lib/production-time-choice";

export type ProductPhoto = {
  fileId: string;
  downloadUrl?: string;
  thumbUrl?: string;
  mediumUrl?: string;
};
export type PaperDestination = "documents" | "plans" | "scanCopy";
type Category = { code: string; name: string; supplierServiceIds: string[] };
export type ProductType = Category & {
  categoryCode: string;
  examples: string[];
  imageUrl: string | null;
  usable: boolean;
  paperDestination: PaperDestination | null;
  starter?: Required<
    Pick<
      ProductDraft,
      "name" | "description" | "groups" | "pricing" | "productionTime" | "formatCodes"
    >
  >;
};
type ProductService = Pick<SupplierService, "id" | "categoryCode" | "state"> & {
  usable: boolean;
  expressAskPriceOnly: boolean;
  dayMinutes?: number;
};
type ProductOptions = {
  categories: Category[];
  services: ProductService[];
  productTypes: ProductType[];
};
export type Mode = "each" | "table" | "pack" | "area" | "length" | "job" | "unit" | "ask";
type Rate = { priceMinor?: number };
type Tier = { minQty?: number };
type Cell = { id: string; size: string; material: string };
type Pricing<R> = R & {
  mode: Mode;
  tiers?: (Tier & R)[];
  cells?: (Cell & R)[];
  unit?: string;
  packQty?: number;
  minWidthMilli?: number;
  minHeightMilli?: number;
  minLengthMilli?: number;
  printerMaxWidthFeet?: number;
};
export type ProductPricing = Pricing<Rate>;
export type ProductOption = {
  id: string;
  name: string;
  active: boolean;
  extraMinor: number;
};
type Group<O> = { name: string; kind: "spec" | "addon"; options: O[] };
export type ProductGroup = Group<ProductOption>;

type ProductInfo = {
  name: string;
  description: string;
  prep: string;
  custom: boolean;
  categoryCode?: string;
  subcategoryCode?: string;
  formatCodes: string[];
};
export type ProductDraft = ProductInfo & {
  supplierServiceId?: string;
  pricing?: ProductPricing;
  photoFileIds: string[];
  groups: ProductGroup[];
  productionTime?: ProductionTimeChoice;
  rush?: { productionTime: ProductionTimeChoice; feeMinor: number };
};
export type ReviewStatus = "pending" | "needs_revision" | "approved";
export type PriceSummary = {
  mode: Mode;
  rates: { label: string; priceMinor: number; minQty?: number; cellId?: string }[];
  rushFeeMinor: number | null;
};
export type PreviewProduct = {
  paperDestination: PaperDestination | null;
  submitAction: "immediate" | "review" | "incomplete" | "unavailable" | null;
  priceComparison: { approved: PriceSummary | null; draft: PriceSummary | null };
  id: string;
  supplierId: string;
  version: number;
  status: "draft" | ReviewStatus;
  reason: string | null;
  paused: boolean;
  draft: ProductDraft;
  approved: ProductDraft | null;
  approvedVersion: number | null;
  photos: ProductPhoto[];
};
export type ProductSelection = {
  quantity: number;
  optionIds: string[];
  rush?: boolean;
  cellId?: string;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
};
export type ClientRates = {
  pricing: Pricing<{ clientPriceMinor?: number }>;
  groups: Group<{ id: string; name: string; clientExtraMinor: number }>[];
  clientFromPriceMinor: number | null;
  rush?: { clientFeeMinor: number; productionTime?: ProductionTimeChoice };
};
export type CustomerProduct = ProductInfo &
  ClientRates & {
    photos: ProductPhoto[];
    productionTime: ProductionTimeChoice;
  };
type Quote = {
  status: "priced" | "ask";
  extrasMinor?: number;
  clientExtrasMinor?: number;
  priceMinor: number | null;
  clientItemSubtotalMinor: number | null;
  productionTime?: ProductionTimeChoice;
};
export type ProductPreview = {
  item: CustomerProduct;
  quote: Quote;
};
export type PricePreview = {
  item: ClientRates;
  quote?: Quote;
};
export type ReviewDecision =
  | { status: "approved"; photosUnbranded: true; subcategoryCode?: string }
  | { status: "needs_revision"; reason: string };

const owner = "/me/preview-products";
const reviews = "/ops/preview-products";
const path = (row: PreviewProduct) => owner + "/" + encodeURIComponent(row.id);
type One = { item: PreviewProduct };
type Board = { items: PreviewProduct[] };

export const productMissing = "product_not_found";
// A deleted product and a closed preview answer with the same 404. Read the
// list the caller may see: its own refusal still ends the preview, and a list
// without the product means only that product is gone.
async function record<T>(
  id: string,
  request: Promise<T>,
  list: () => Promise<PreviewProduct[]>,
) {
  try {
    return await request;
  } catch (e) {
    if (!isApiError(e) || e.status !== 404 || e.code !== "not_found") throw e;
    const rows = await list();
    if (rows.some((r) => r.id === id)) throw new Error("Product not confirmed");
    throw new ApiError(404, { error: productMissing });
  }
}

// Bind every shop-specific read, write and upload to the shop that opened the page.
// A chain (batch creation or save + submit) also ends when its gate unmounts.
export function productApi(shopId: string, signal: AbortSignal) {
  const options = {
    signal,
    headers: { "X-GRIDGO-Shop-Id": shopId },
    cache: "no-store",
  } as const;
  function owned(row: PreviewProduct) {
    signal.throwIfAborted();
    if (row.supplierId !== shopId) throw new Error("Unexpected shop");
    return row;
  }
  async function write(url: string, body: object, method = "POST") {
    signal.throwIfAborted();
    return owned(
      (await apiRequest<One>(url, { ...options, method, body: JSON.stringify(body) }))
        .item,
    );
  }
  async function list() {
    return (await apiRequest<Board>(owner, options)).items.map(owned);
  }
  const change = (row: PreviewProduct, action: string, body: object, method?: string) =>
    record(
      row.id,
      write(path(row) + action, { expectedVersion: row.version, ...body }, method),
      list,
    );
  return {
    signal,
    list,
    async read(row: PreviewProduct) {
      return owned(
        (await record(row.id, apiRequest<One>(path(row), options), list)).item,
      );
    },
    async choices() {
      const [picker, formats] = await Promise.all([
        apiRequest<ProductOptions>(owner + "/options", options),
        listAcceptedFileFormats(),
      ]);
      return { ...picker, formats };
    },
    async upload(file: File) {
      const body = new FormData();
      body.append("purpose", "catalog_item_photo");
      body.append("file", file);
      const { file: photo } = await apiRequest<{ file: StoredFile }>("/files", {
        ...options,
        method: "POST",
        body,
      });
      signal.throwIfAborted();
      if (
        !photo.fileId ||
        photo.state !== "ready" ||
        photo.ownerId !== shopId ||
        photo.purpose !== "catalog_item_photo"
      )
        throw new Error("Photo unavailable");
      return photo.fileId;
    },
    prices: (
      draft: ProductDraft,
      selection: ProductSelection | undefined,
      request: AbortSignal,
    ) => {
      const { pricing, subcategoryCode, groups, rush } = draft;
      return apiRequest<PricePreview>(owner + "/price-preview", {
        ...options,
        signal: AbortSignal.any([signal, request]),
        method: "POST",
        body: JSON.stringify({
          draft: {
            pricing,
            subcategoryCode,
            groups,
            rush: rush?.feeMinor ? { feeMinor: rush.feeMinor } : undefined,
          },
          selection,
        }),
      });
    },
    preview: (draft: ProductDraft, selection: ProductSelection, request: AbortSignal) =>
      apiRequest<ProductPreview>(owner + "/preview", {
        ...options,
        signal: AbortSignal.any([signal, request]),
        method: "POST",
        body: JSON.stringify({ draft, selection }),
      }),
    create: (draft: ProductDraft) => write(owner, { draft }),
    save: (row: PreviewProduct, draft: ProductDraft) => change(row, "", { draft }, "PUT"),
    submit: (row: PreviewProduct) => change(row, "/submit", {}),
    copy: (row: PreviewProduct, name: string) =>
      change(row, "/copy", { name: name.trim() }),
    visibility: (row: PreviewProduct) =>
      change(row, "/visibility", { paused: !row.paused }),
    remove: (row: PreviewProduct) =>
      record(
        row.id,
        apiRequest<{ ok: true }>(path(row), {
          ...options,
          method: "DELETE",
          body: JSON.stringify({ expectedVersion: row.version }),
        }),
        list,
      ),
  };
}
export type ProductApi = ReturnType<typeof productApi>;
export type Choices = Awaited<ReturnType<ProductApi["choices"]>>;

export async function productReviews(status: ReviewStatus, signal: AbortSignal) {
  return (
    await apiRequest<Board>(reviews + "?status=" + status, { signal, cache: "no-store" })
  ).items;
}
export async function decideProduct(
  row: PreviewProduct,
  decision: ReviewDecision,
  signal: AbortSignal,
) {
  const request = apiRequest<One>(
    reviews + "/" + encodeURIComponent(row.id) + "/decision",
    {
      method: "POST",
      signal,
      body: JSON.stringify({ ...decision, expectedVersion: row.version }),
    },
  );
  return (await record(row.id, request, () => productReviews("pending", signal))).item;
}
