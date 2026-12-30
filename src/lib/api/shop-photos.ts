import { apiRequest } from "@/lib/api/client";
import type {
  PendingShopPhoto,
  ShopAlbum,
  ShopPhotoSlot,
  StoredFile,
} from "@/lib/api/types";

type Changes = Partial<Record<ShopPhotoSlot, string | null>>;
const mine = "/me/shop-photos";
const queue = "/ops/shop-photos";

function owner(shopId: string, signal: AbortSignal) {
  return { headers: { "X-GRIDGO-Shop-Id": shopId }, signal, cache: "no-store" as const };
}

export async function shopAlbum(
  shopId: string,
  signal: AbortSignal,
  update?: Changes & { expectedVersion: number },
) {
  const album = await apiRequest<ShopAlbum>(mine, {
    ...owner(shopId, signal),
    ...(update && { method: "PATCH", body: JSON.stringify(update) }),
  });
  if (album.shopId !== shopId || !Array.isArray(album.photos))
    throw new Error("Unexpected shop album");
  return album;
}

export async function uploadShopPhoto(shopId: string, image: File, signal: AbortSignal) {
  const body = new FormData();
  body.append("purpose", "shop_photo");
  body.append("file", image);
  const { file } = await apiRequest<{ file: StoredFile }>("/files", {
    ...owner(shopId, signal),
    method: "POST",
    body,
  });
  if (file.purpose !== "shop_photo" || file.state !== "ready" || !file.fileId)
    throw new Error("Upload not ready");
  return file.fileId;
}

export async function photoQueue(signal: AbortSignal) {
  const { photos } = await apiRequest<{ photos: PendingShopPhoto[] }>(queue, {
    cache: "no-store",
    signal,
  });
  return photos.filter((photo) => photo.status === "pending");
}

export async function reviewShopPhoto(
  photo: PendingShopPhoto,
  signal: AbortSignal,
  decision: { status: "approved" } | { status: "rejected"; reason: string },
) {
  await apiRequest<ShopAlbum>(queue + "/" + encodeURIComponent(photo.fileId), {
    method: "PATCH",
    cache: "no-store",
    signal,
    body: JSON.stringify({ expectedVersion: photo.version, ...decision }),
  });
}
