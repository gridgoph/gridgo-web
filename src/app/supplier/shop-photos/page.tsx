"use client";

import { notFound } from "next/navigation";
import { OwnerPhotos } from "@/components/shop-photos/OwnerPhotos";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";
import { useShopAccess } from "@/lib/auth/shop-access";

export default function ShopPhotosPage() {
  const shopId = usePreviewOwnerShop();
  const { accountId, shop } = useShopAccess();
  if (!shopId || !shop) return notFound();
  return (
    <OwnerPhotos
      key={JSON.stringify([accountId, shopId])}
      shopId={shopId}
      name={shop.name}
    />
  );
}
