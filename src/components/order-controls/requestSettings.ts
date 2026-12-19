import { useCallback, useRef } from "react";
import { getSettings, isApiError } from "@/lib/api/client";
import type { BigOrderRow, PlatformSettings, RequestStatus } from "@/lib/api/types";
import { useDesk } from "./shared";

export const requestLabels: Record<RequestStatus, string> = {
  waiting: "Awaiting quote",
  discussing: "In discussion",
  agreed: "Agreed · awaiting checkout",
  expired: "Expired",
  declined: "Declined or cancelled",
};

export type RequestClosure = "client" | "staff";

/**
 * Who ended a request. The server sends `declined` for both, and only a staff
 * close records a decision and a history entry (gridgo-api `big-orders.js`),
 * so a closed request without either was cancelled by its client. Null while
 * the request is open, and when an older API sends neither field.
 */
export function requestClosure(row: {
  orderId: string | null;
  orderState?: string;
  bigOrder: {
    decision?: BigOrderRow["bigOrder"]["decision"];
    history?: { to: string }[];
  };
}): RequestClosure | null {
  if (row.orderId !== null || row.orderState !== "declined") return null;
  const { decision, history } = row.bigOrder;
  if (decision?.action === "closed" || history?.some((entry) => entry.to === "closed"))
    return "staff";
  return decision === undefined && history === undefined ? null : "client";
}

const closureLabels: Record<RequestClosure, string> = {
  client: "Cancelled by client",
  staff: "Closed by GRIDGO",
};

/** The request's state in words, naming who ended it when the server says so. */
export function requestStatusLabel(
  row: Parameters<typeof requestClosure>[0] & { orderState: RequestStatus },
): string {
  const closure = requestClosure(row);
  return closure ? closureLabels[closure] : requestLabels[row.orderState];
}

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
