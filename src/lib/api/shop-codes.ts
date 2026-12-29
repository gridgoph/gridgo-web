import { apiRequest, requestBlob } from "@/lib/api/client";
import type { ShopCode, ShopCodeChanges, StaffShopCode } from "@/lib/api/types";

const staffPath = "/ops/shop-codes";

export async function listShopCodes() {
  const { shopCodes } = await apiRequest<{ shopCodes: StaffShopCode[] }>(staffPath, {
    cache: "no-store",
  });
  if (!Array.isArray(shopCodes)) throw new Error("Missing shop codes");
  return shopCodes;
}

export async function changeShopCode(
  current: StaffShopCode,
  changes: ShopCodeChanges,
  reason: string,
) {
  const { shopCode } = await apiRequest<{ shopCode: StaffShopCode }>(
    `${staffPath}/${encodeURIComponent(current.code)}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        ...changes,
        expectedVersion: current.version,
        reason: reason.trim(),
      }),
    },
  );
  return shopCode;
}

const ownerPath = "/me/shop-code";

function ownerHeaders(shopId: string) {
  return { "X-GRIDGO-Shop-Id": shopId };
}

export async function ownerShopCode(shopId: string, action: "read" | "request") {
  const request = action === "request";
  const { shopCode } = await apiRequest<{ shopCode: ShopCode }>(
    request ? ownerPath + "/sign" : ownerPath,
    {
      method: request ? "POST" : "GET",
      headers: ownerHeaders(shopId),
      cache: "no-store",
    },
  );
  if (
    shopCode.shopId !== shopId ||
    !/^[A-Z]{2}-[0-9]{4}$/.test(shopCode.code) ||
    shopCode.url !== `https://gridgo.talasora.com/s/${shopCode.code}`
  ) {
    throw new Error("Unexpected shop code");
  }
  return shopCode;
}

export type SignFile =
  | { scope: "owner"; shopId: string; code: string; format: "pdf" | "svg" }
  | { scope: "all" }
  | { scope: "staff"; code: string; format: "pdf" | "svg" };

export function getSignFile(file: SignFile, signal: AbortSignal) {
  if (file.scope === "owner") {
    return requestBlob(`${ownerPath}/sign.${file.format}`, {
      signal,
      cache: "no-store",
      headers: ownerHeaders(file.shopId),
    });
  }
  const path =
    file.scope === "all"
      ? `${staffPath}/signs.pdf`
      : `${staffPath}/${encodeURIComponent(file.code)}/sign.${file.format}`;
  return requestBlob(path, { signal, cache: "no-store" });
}
