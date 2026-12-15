import { getSettings } from "@/lib/api/client";
import type { RequestStatus } from "@/lib/api/types";
import { useDesk } from "./shared";

export const requestLabels: Record<RequestStatus, string> = {
  waiting: "Awaiting quote",
  discussing: "In discussion",
  agreed: "Agreed · awaiting checkout",
  expired: "Expired",
  declined: "Declined",
};

export function requestReference(id: string) {
  return "Request · " + id.slice(-8);
}

// The original checkout queue and product controls also work on older servers.
export function useRequestSettings() {
  const { data } = useDesk(getSettings, ["settings"]);
  return {
    enabled: data?.newOrderFlow?.enabled === true && data.bigOrders?.enabled === true,
    officePickup: data?.hubPickupEnabled === true,
  };
}
