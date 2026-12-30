"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import type { ShopRequest } from "@/lib/api/client";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useDesignPreview, usePreviewShop } from "@/lib/auth/design-preview";

/** Remount editors before rendering another account's data, including a
 * membership change at the same shop. Keep released request shapes intact. */
export function useSetupScope(ownerOnly = false) {
  const { accountId, shop, worker } = useShopAccess();
  const preview = useDesignPreview();
  const active = usePreviewShop();
  const key = JSON.stringify([
    accountId,
    shop?.id,
    shop?.status,
    shop?.role,
    worker?.pinStaffId,
    preview,
  ]);
  const allowed =
    active && (active.role === "owner" || (!ownerOnly && active.role === "manager"));
  return { key, shopId: active?.id, blocked: !!preview && !allowed };
}

/** Each keyed editor owns its requests, including token acquisition and
 * multipart transfers. A late callback keeps the original, aborted signal. */
export function useSetupRequests(shopId?: string, identity?: string) {
  const current = useRef<ShopRequest | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    current.current = shopId ? { shopId, signal: controller.signal } : null;
    return () => controller.abort();
  }, [shopId, identity]);
  return useCallback((): [] | [ShopRequest] => {
    if (!shopId) return [];
    return [current.current!];
  }, [shopId]);
}
