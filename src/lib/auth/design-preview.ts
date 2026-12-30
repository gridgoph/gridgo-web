"use client";

import { createContext, useContext } from "react";

import type { PortalRole } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";

/** Only RoleGate supplies this, after the fixed workspace projection succeeds. */
export const DesignPreview = createContext<PortalRole | null>(null);

export function useDesignPreview() {
  return useContext(DesignPreview);
}

export function usePreviewShop() {
  const preview = useDesignPreview();
  const { shop, worker } = useShopAccess();
  return preview === "supplier" && !worker && shop?.status === "active" ? shop : null;
}

/** Counter signs additionally require an active owner. */
export function usePreviewOwnerShop() {
  const shop = usePreviewShop();
  return shop?.role === "owner" ? shop.id : null;
}
