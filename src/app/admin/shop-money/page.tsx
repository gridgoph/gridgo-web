"use client";

import { Suspense } from "react";

import { ShopMoneyDesk } from "@/components/shop-money/ShopMoneyDesk";

/** Daily payouts: shop balances, the shop run and Pay GRIDGO (gridgo-api#416), and rider payouts (gridgo-api#509). */
export default function ShopMoneyPage() {
  return (
    <Suspense>
      <ShopMoneyDesk base="/admin" superAdmin={true} />
    </Suspense>
  );
}
