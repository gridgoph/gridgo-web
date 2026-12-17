import { useCallback, useRef } from "react";
import { getSettings, isApiError } from "@/lib/api/client";
import type { PlatformSettings, RequestStatus } from "@/lib/api/types";
import { useDesk } from "./shared";

export const requestLabels: Record<RequestStatus, string> = {
  waiting: "Awaiting quote",
  discussing: "In discussion",
  agreed: "Agreed · awaiting checkout",
  expired: "Expired",
  declined: "Declined or cancelled",
};

export function largeOrderRequestsOpen(
  settings:
    | Pick<PlatformSettings, "bigOrders" | "newOrderFlow" | "oneOrderFlow">
    | null
    | undefined,
): boolean {
  return (
    settings?.bigOrders?.enabled === true &&
    (settings.newOrderFlow?.enabled === true || settings.oneOrderFlow?.enabled === true)
  );
}

export function requestReference(id: string) {
  return "Request · " + id.slice(-8);
}

// Cache only the last successful switches for this mounted view. A temporary
// settings outage must not discard a draft, but a real rollback takes effect.
export function useReadRequestSettings() {
  const last = useRef<{ enabled: boolean; officePickup: boolean } | null>(null);
  const generation = useRef(0);
  return useCallback(async () => {
    const turn = ++generation.current;
    try {
      const settings = await getSettings();
      const flags = {
        enabled: largeOrderRequestsOpen(settings),
        officePickup: settings.hubPickupEnabled === true,
      };
      if (turn === generation.current) last.current = flags;
      return flags;
    } catch (error) {
      if (
        last.current &&
        (!isApiError(error) || error.kind === "server" || error.kind === "unknown")
      )
        return last.current;
      if (turn === generation.current) last.current = null;
      throw error;
    }
  }, []);
}

export function useRequestSettings() {
  const read = useReadRequestSettings();
  const { data, fallback, reload } = useDesk(read, ["settings"]);
  return { enabled: data?.enabled === true, loaded: !!data, fallback, reload };
}
