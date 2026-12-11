"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Store } from "lucide-react";

import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { getMyShopStatus } from "@/lib/api/shop-status";
import { useShopAccess } from "@/lib/auth/shop-access";
import type { MyShopStatus } from "@/lib/my-shop-status";
import { railShopStatus, SHOP_STATUS_CHANGED } from "@/lib/shop-status";

/**
 * The shop box at the top of the supplier rail: shop name with "Open until …"
 * or "Closed for now" from `GET /me/shop-status`. Owners and Managers open
 * Hours and closed days on click; Staff see the status without a link to an
 * Owner/Manager-only screen. On older servers without `/me/shop-status`, the
 * status line stays empty rather than guessing.
 */
export function ShopStatusPill({ onNavigate }: { onNavigate: () => void }) {
  const { shop, can } = useShopAccess();
  const [myStatus, setMyStatus] = useState<MyShopStatus | null>(null);

  const load = useCallback(() => {
    void getMyShopStatus()
      .then((next) => {
        if (next) setMyStatus(next);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    window.addEventListener(SHOP_STATUS_CHANGED, onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(SHOP_STATUS_CHANGED, onFocus);
    };
  }, [load]);

  const status = railShopStatus(myStatus);
  const name = myStatus?.shopName?.trim() || shop?.name?.trim() || "Your shop";
  const label = status.line ? `${name}, ${status.line}` : name;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          size="lg"
          data-slot="shop-status-box"
          className="bg-sidebar-accent hover:bg-overlay-hover h-auto rounded-md px-3 py-2.5 group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
          tooltip={status.line ? `${name} · ${status.line}` : name}
          render={can.editHours ? <Link href="/supplier/shop-hours" /> : <div />}
          onClick={can.editHours ? onNavigate : undefined}
          aria-label={label}
        >
          <Store
            strokeWidth={1.75}
            className="hidden group-data-[collapsible=icon]:block"
            aria-hidden
          />
          <span className="grid min-w-0 flex-1 gap-0.5 text-left leading-tight group-data-[collapsible=icon]:hidden">
            <span
              className="text-body text-sidebar-foreground truncate"
              style={{ fontFamily: "var(--font-bold)" }}
            >
              {name}
            </span>
            {status.line ? (
              <span className="text-caption text-text-secondary truncate">
                {status.line}
              </span>
            ) : null}
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
