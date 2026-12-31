"use client";
import { notFound } from "next/navigation";
import { Products } from "@/components/preview-products/Products";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";
import { useShopAccess } from "@/lib/auth/shop-access";

export default function ProductsPage() {
  const shopId = usePreviewOwnerShop();
  const { accountId, shop } = useShopAccess();
  if (!shopId) return notFound();
  const scope = JSON.stringify([accountId, shopId]);
  return <Products key={scope} scope={scope} shopId={shopId} name={shop?.name} />;
}
