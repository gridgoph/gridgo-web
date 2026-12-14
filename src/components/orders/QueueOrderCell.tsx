import { StatusChip } from "@/components/ui/StatusChip";
import { ShopModeChip } from "@/components/orders/ShopModeChip";
import { SampleTagChip } from "@/components/orders/SampleFirst";
import { TestOrderChip } from "@/components/orders/TestOrders";
import type { Order } from "@/lib/api/types";
import { groupPositionLabel, shopModeLabel, shopModeOf } from "@/lib/baskets";
import { clientLabel } from "@/lib/client-name";
import { orderReference } from "@/lib/order-reference";
import { describeQuantity } from "@/lib/quantity";
import { sampleTagFilterText } from "@/lib/sample-first";

/** The Order column of an Operations queue: title, shop mode, client, id, quantity. */
export function QueueOrderCell({
  order,
  shopCounts,
  fresh,
}: {
  fresh?: boolean;
  order: Order;
  shopCounts: ReadonlyMap<string, number>;
}) {
  const position = groupPositionLabel(order, shopCounts);
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {fresh ? <StatusChip tone="info" icon="circle-dot" label="New" /> : null}
        <p
          className="text-body text-text-primary m-0 min-w-0 truncate"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          {order.title || "Untitled order"}
        </p>
        <ShopModeChip mode={shopModeOf(order, shopCounts)} />
        <SampleTagChip order={order} />
        <TestOrderChip order={order} />
      </div>
      <p className="text-caption text-text-secondary m-0 mt-0.5 truncate">
        {clientLabel(order)}
      </p>
      <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
        {position ? `${position} · ` : ""}
        <OrderReference id={order.id} />
      </p>
      <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
        {describeQuantity(order.quantity, order.unit)}
        {order.material ? ` · ${order.material}` : ""}
        {order.requestFulfillment?.fulfillmentMode === "pickup" ? " · Pick-up" : ""}
      </p>
    </div>
  );
}

/**
 * The order as the client and the shop read it out ("Order E253-1047-8CF3"),
 * with the internal id on hover. The queue filter matches both, so Operations
 * can search by the number a caller quotes.
 */
export function OrderReference({ id }: { id: string }) {
  const reference = orderReference(id) ?? id;
  return (
    <span title={`Internal id ${id}`} data-testid="order-reference">
      Order <span className="tabular-nums">{reference}</span>
    </span>
  );
}

/** Every way a person might type this order: the reference, with or without dashes, and the internal id. */
export function orderSearchText(id: string): string {
  const reference = orderReference(id);
  return reference ? `${reference} ${reference.replace(/-/g, "")} ${id}` : id;
}

/** What the Order column's filter box matches. */
export function queueOrderFilterValue(
  order: Order,
  shopCounts: ReadonlyMap<string, number>,
): string {
  return `${order.title ?? ""} ${orderSearchText(order.id)} ${order.material ?? ""} ${shopModeLabel(shopModeOf(order, shopCounts))} ${order.groupLabel ?? ""} ${clientLabel(order)} ${sampleTagFilterText(order)}`;
}
