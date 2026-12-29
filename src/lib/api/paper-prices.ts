import { apiRequest } from "./client";
import type { PaperChanges, PaperPrices, PortalRole } from "./types";

export type PaperScope = { role: PortalRole; shopId: string; staff: boolean };

export async function paperPrices(
  { role, shopId, staff }: PaperScope,
  edit?: { version: string; changes: PaperChanges; reason: string },
) {
  const supplier = role === "supplier";
  const path = supplier
    ? "/me/paper-prices"
    : `/ops/shops/${encodeURIComponent(shopId)}/paper-prices`;
  const { paperPrices: result } = await apiRequest<{ paperPrices: PaperPrices }>(path, {
    cache: "no-store",
    headers: supplier ? { "X-GRIDGO-Shop-Id": shopId } : {},
    method: edit ? "PATCH" : "GET",
    body:
      edit &&
      JSON.stringify({
        expectedVersion: edit.version,
        ...(staff ? { services: edit.changes.services } : edit.changes),
        ...(!supplier && { reason: edit.reason.trim() }),
      }),
  });
  if (
    result.shopId !== shopId ||
    !result.version ||
    typeof result.version !== "string" ||
    result.canEdit !== !staff ||
    !result.services ||
    (result.canEdit &&
      (!Array.isArray(result.listings) ||
        !Array.isArray(result.scanners) ||
        !result.sizes))
  ) {
    throw new Error("Unexpected paper settings");
  }
  return result;
}
