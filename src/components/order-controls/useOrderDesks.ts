"use client";

import { useCallback, useEffect, useState } from "react";
import { getSettings, listHeldPayments } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { useShowTestOrders } from "@/components/orders/TestOrders";

export const ORDER_SWITCH_CHANGE = "gridgo-order-switch-change";

export function useOrderDesks(role: Role) {
  const { include } = useShowTestOrders();
  const [visible, setVisible] = useState({ bigOrders: false, heldPayments: false });
  const load = useSerializedLoad(
    useCallback(async () => {
      if (role !== "ops_admin" && role !== "super_admin") return;
      try {
        const settings = await getSettings();
        let heldPayments = settings.heldPayments?.enabled === true;
        // Rollback leaves existing governed orders on the desk. Only probe a
        // server which advertises the feature, and never retain payment data.
        if (settings.heldPayments?.enabled === false) {
          heldPayments = await listHeldPayments({
            limit: 1,
            offset: 0,
            includeReviewData: include,
          }).then(
            () => true,
            () => false,
          );
        }
        setVisible({ bigOrders: settings.bigOrders?.enabled === true, heldPayments });
      } catch {
        // Keep known links on a transient settings failure.
      }
    }, [role, include]),
  );
  useEffect(() => {
    void load();
    window.addEventListener(ORDER_SWITCH_CHANGE, load);
    return () => window.removeEventListener(ORDER_SWITCH_CHANGE, load);
  }, [load]);
  useLiveReload("settings", load);
  return visible;
}
