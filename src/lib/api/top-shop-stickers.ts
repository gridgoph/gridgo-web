import { apiRequest } from "@/lib/api/client";

/** One door sticker for a Top Shop winner. Scores and coordinates stay off this list. */
export type TopShopSticker = {
  supplierId: string;
  name: string;
  printerType: "home" | "shop" | string;
  month: string;
  status: "pending" | "delivered";
  deliveredAt: string | null;
  deliveredBy: string | null;
};

export type TopShopStickerList = {
  month: string;
  closedAt: string | null;
  stickers: TopShopSticker[];
};

/** Omit `month` to load the month whose badge is valid now. */
export function listTopShopStickers(month?: string): Promise<TopShopStickerList> {
  const query = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<TopShopStickerList>(`/ops/top-shop-stickers${query}`);
}

/** Records delivery. A sticker already marked delivered answers ok and changes nothing. */
export function deliverTopShopSticker(
  month: string,
  supplierId: string,
  reason: string,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(
    `/ops/top-shop-stickers/${encodeURIComponent(month)}/${encodeURIComponent(supplierId)}/deliver`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}
