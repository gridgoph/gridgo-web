import { apiRequest, isApiError } from "@/lib/api/client";
import type { ShopSetup } from "@/lib/api/types";

type Switch = { enabled: boolean };
type Incoming = Pick<ShopSetup, "jobWaiting"> & { turnUnknown?: boolean };

// Home printers have no storefront checklist. Use the selected owner's existing
// inboxes without reading request details, client artwork or an inactive flow.
async function incomingWork(init: RequestInit): Promise<Incoming> {
  const { settings } = await apiRequest<{
    settings: { oneOrderFlow: Switch; newOrderFlow: Switch; knock: Switch };
  }>("/settings", init);
  if (
    ![settings.oneOrderFlow, settings.newOrderFlow, settings.knock].every(
      (flag) => typeof flag?.enabled === "boolean",
    )
  )
    throw Error("Missing inbox settings");

  const [jobs, knocks, one, legacy] = await Promise.all([
    apiRequest<{ jobs: { state: string }[] }>("/jobs", init),
    settings.knock.enabled
      ? apiRequest<{ knocks: unknown[] }>("/me/knocks?limit=1", init)
      : null,
    settings.oneOrderFlow.enabled
      ? apiRequest<{ requests: { actionBy: string; acceptStartsAt: string }[] }>(
          "/supplier/one-order-flow/requests",
          init,
        )
      : null,
    settings.newOrderFlow.enabled
      ? apiRequest<{ requests: unknown[] }>("/supplier/order-flow/requests", init)
      : null,
  ]);
  // Both lists already exclude expired requests. Only the newer list says
  // whose turn it is. Keep prompts behind any active legacy request.
  const replyDue = one?.requests.some(
    (r) => r.actionBy === "supplier" && Date.parse(r.acceptStartsAt) <= Date.now(),
  );
  if (legacy?.requests.length && !replyDue)
    return { jobWaiting: true, turnUnknown: true };
  return {
    jobWaiting:
      !!replyDue ||
      jobs.jobs.some((job) => job.state === "supplier_assigned") ||
      !!knocks?.knocks.length,
  };
}

export async function shopSetup(
  shopId: string,
  signal: AbortSignal,
  snooze = false,
): Promise<ShopSetup | Incoming> {
  const init: RequestInit = {
    headers: { "X-GRIDGO-Shop-Id": shopId },
    cache: "no-store",
    signal,
    ...(snooze && { method: "POST", body: "{}" }),
  };
  try {
    const { setup } = await apiRequest<{ setup: ShopSetup }>(
      snooze ? "/me/shop-setup/snooze" : "/me/shop-setup",
      init,
    );
    if (setup.shopId !== shopId || typeof setup.jobWaiting !== "boolean")
      throw new Error("Unexpected shop setup");
    return setup;
  } catch (error) {
    // A missing preview (not_found) or lost membership must never fall back.
    if (
      !snooze &&
      isApiError(error) &&
      error.status === 404 &&
      error.code === "shop_not_found"
    )
      return incomingWork(init).catch((failure) => {
        // A flow can switch off between settings and its list. That 404 is
        // an inconclusive check, not a withdrawal of the preview.
        if (isApiError(failure) && failure.status === 404)
          throw new Error("Inbox unavailable");
        throw failure;
      });
    throw error;
  }
}
