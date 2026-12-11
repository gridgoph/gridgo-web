"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Store } from "lucide-react";

import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { getMyShopStatus } from "@/lib/api/shop-status";
import { useShopAccess } from "@/lib/auth/shop-access";
import type { MyShopStatus } from "@/lib/my-shop-status";
import {
  railShopStatus,
  railStatusExpiresAt,
  SHOP_STATUS_CHANGED,
} from "@/lib/shop-status";

/**
 * The shop box at the top of the supplier rail: shop name with its status
 * line from `GET /me/shop-status` (`railShopStatus`: "Open until …", "Opens …",
 * "Closed for now" for the Owner's manual close, " · Express off"). Owners and Managers open
 * Hours and closed days on click; Staff see the status without a link to an
 * Owner/Manager-only screen. On older servers without `/me/shop-status`, the
 * status line stays empty rather than guessing.
 */
export function ShopStatusPill({ onNavigate }: { onNavigate: () => void }) {
  const { shop, can } = useShopAccess();
  const [myStatus, setMyStatus] = useState<MyShopStatus | null>(null);
  // When the line read at load time stops being true. Worked out once per
  // read: past a split-hours break the current window is gone, so a later
  // clock would find nothing due.
  const [dueAt, setDueAt] = useState<number | null>(null);

  const load = useCallback(() => {
    void getMyShopStatus()
      .then((next) => {
        if (next) {
          setMyStatus(next);
          setDueAt(railStatusExpiresAt(next, new Date()));
        }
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

  // The line names a clock time, so it is worked out again every minute:
  // "Open until 12:00 PM" must not survive past noon on a shop PC left open.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(tick);
  }, []);
  // Past the time the line names, the API's open/closed answer is stale too,
  // so read it again once (per due time) on the first tick after it.
  const reloadedFor = useRef<number | null>(null);
  useEffect(() => {
    if (dueAt == null || now.getTime() < dueAt || reloadedFor.current === dueAt) return;
    reloadedFor.current = dueAt;
    load();
  }, [dueAt, now, load]);

  const status = railShopStatus(myStatus, now);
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
          // Staff get no link; a plain div's aria-label is not read, so the box
          // is a status region (and reachable in the icon rail).
          role={can.editHours ? undefined : "status"}
          tabIndex={can.editHours ? undefined : 0}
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
