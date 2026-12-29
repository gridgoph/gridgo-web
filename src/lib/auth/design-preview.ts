"use client";

import { createContext, useContext } from "react";

import type { PortalRole } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";

/** Only RoleGate supplies this, after the fixed workspace projection succeeds. */
export const DesignPreview = createContext<PortalRole | null>(null);

export function useDesignPreview() {
  return useContext(DesignPreview);
}

/** The ordinary portal permits legacy owners without a shop projection.
 * Counter signs need a confirmed active owner and an explicit shop. */
export function usePreviewOwnerShop() {
  const preview = useDesignPreview();
  const { shop, worker } = useShopAccess();
  return preview === "supplier" &&
    !worker &&
    shop?.role === "owner" &&
    shop.status === "active"
    ? shop.id
    : null;
}
