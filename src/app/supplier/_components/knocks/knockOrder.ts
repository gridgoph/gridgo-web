import { useEffect, useState } from "react";
import type { Order } from "@/lib/api/types";
import { useShopAccess, type ShopAccess } from "@/lib/auth/shop-access";
import { expressView } from "@/lib/express-shop";
import { normalizeOrder } from "@/lib/payments";

// A single navigation within this shop login and PIN session. Never put
// the accepted job in browser storage or reuse it after the offer expires.
const offers = new WeakMap<ShopAccess, Order>();

export function rememberKnockOrder(access: ShopAccess, order: Order) {
  const remaining = Date.parse(expressView(order)?.acceptBy ?? "") - Date.now();
  if (!(remaining > 0)) return;
  const offer = normalizeOrder(order);
  offers.set(access, offer);
  setTimeout(() => {
    if (offers.get(access) === offer) offers.delete(access);
  }, remaining);
}

export function useKnockOrder(orderId: string) {
  const access = useShopAccess();
  const [offer] = useState(() => {
    const order = offers.get(access);
    if (
      order?.id === orderId &&
      Date.parse(expressView(order)?.acceptBy ?? "") > Date.now()
    )
      return order;
  });
  // Consume on mount, outside render so Strict Mode can replay the initializer.
  useEffect(() => {
    if (offer && offers.get(access) === offer) offers.delete(access);
  }, [access, offer]);
  return offer;
}
