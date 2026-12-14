"use client";

import { useMemo, useState } from "react";
import { Bike, Eye, Wallet } from "lucide-react";

import {
  OPERATIONS_ACTION_LABEL,
  OPERATIONS_ACTIONS,
  operationsAction,
  confirmPaymentWaitAt,
  pendingInstallment,
  type OperationsAction,
  type QueueContext,
} from "@/app/ops/_lib/pipeline";
import { AssignRiderDialog } from "@/components/orders/AssignRiderDialog";
import { ConfirmPaymentSheet } from "@/components/orders/ConfirmPaymentSheet";
import { ArtworkCell, ReviewWait, useFileCheckDecisions } from "./FileCheckQueue";
import { OperatingHoursStrip } from "./OperatingHoursStrip";
import { arrivalsFirst, type OrderArrivals } from "./useOrderArrivals";
import { fileCheckReviewSlot, fileCheckWaitSeconds, formatWait } from "@/lib/file-check";
import { submissionWaitSeconds } from "@/lib/shop-handover";
import {
  QueueOrderCell,
  queueOrderFilterValue,
} from "@/components/orders/QueueOrderCell";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { isExpressOrder } from "@/lib/express";
import { formatPhp } from "@/lib/format";
import type { OperatingHours, Order } from "@/lib/api/types";
import { basketShopCounts } from "@/lib/baskets";

type Props = {
  orders: Order[];
  arrivals: OrderArrivals;
  hours: OperatingHours | null;
  /** The same context the stage counts and the rail use. */
  context: QueueContext;
  onRefresh: () => void;
  /** Which tree the row links stay in (Super Admin mounts this queue too). */
  tree?: "ops" | "admin";
};

type ActionRow = {
  order: Order;
  action: OperationsAction;
  seconds: number | null;
};

/** Compare the time waiting for this action, not the age of the order. */
function waitSeconds(
  order: Order,
  action: OperationsAction,
  now: number,
  hours: Props["hours"],
) {
  if (action === "check_artwork") return fileCheckWaitSeconds(order, now, hours);
  if (action === "review_finished") return submissionWaitSeconds(order, now);
  const since = Date.parse(
    action === "confirm_payment" ? confirmPaymentWaitAt(order) : order.updatedAt,
  );
  return Number.isFinite(since) ? Math.max(0, Math.floor((now - since) / 1000)) : null;
}

export function NeedsActionQueue({
  orders,
  arrivals: { fresh, opened, announcement },
  hours,
  context,
  onRefresh,
  tree = "ops",
}: Props) {
  const orderHref = (id: string) => `/${tree}/orders/${encodeURIComponent(id)}`;
  const [paying, setPaying] = useState<Order | null>(null);
  const [dispatching, setDispatching] = useState<Order | null>(null);
  const shopCounts = useMemo(() => basketShopCounts(orders), [orders]);
  const now = context.nowMs ?? Date.now();
  const fileCheck = useFileCheckDecisions(now, hours, onRefresh, opened, orderHref);
  const { rows, present } = useMemo(() => {
    const work: ActionRow[] = [];
    const present = new Set<OperationsAction>();
    for (const order of orders) {
      const action = operationsAction(order, context);
      if (!action) continue;
      present.add(action);
      work.push({ order, action, seconds: waitSeconds(order, action, now, hours) });
    }
    // Older servers may omit the file wait. Show those after known waits.
    work.sort(
      (a, b) =>
        (b.seconds ?? -1) - (a.seconds ?? -1) ||
        (a.order.updatedAt || "").localeCompare(b.order.updatedAt || "") ||
        a.order.id.localeCompare(b.order.id),
    );
    return { rows: arrivalsFirst(work, fresh, (row) => row.order.id), present };
  }, [orders, context, now, hours, fresh]);

  const emptyLine = nothingWaitingLine(
    OPERATIONS_ACTIONS.filter((action) => !present.has(action)),
  );

  const columns = useMemo<DataTableColumn<ActionRow>[]>(
    () => [
      {
        id: "order",
        header: "Order",
        primary: true,
        alwaysVisible: true,
        filterValue: ({ order }) => queueOrderFilterValue(order, shopCounts),
        cell: ({ order, action }) => (
          <div className="flex min-w-0 flex-col items-start gap-1">
            {isExpressOrder(order) ? (
              <span className="md:hidden">
                <ExpressChip />
              </span>
            ) : null}
            <QueueOrderCell
              order={order}
              shopCounts={shopCounts}
              fresh={fresh.has(order.id)}
            />
            {action === "check_artwork" ? (
              <>
                {order.requestFulfillment?.fulfillmentMode === "pickup"
                  ? "Pick-up"
                  : null}
                <ArtworkCell order={order} />
              </>
            ) : null}
          </div>
        ),
      },
      {
        id: "waiting",
        header: "Waiting on",
        filterValue: ({ action }) => OPERATIONS_ACTION_LABEL[action],
        cell: ({ order, action, seconds }) => (
          <div className="flex flex-col items-start gap-1">
            <span
              className="text-body text-text-primary"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {OPERATIONS_ACTION_LABEL[action]}
            </span>
            {action === "check_artwork" ? (
              <ReviewWait
                seconds={seconds}
                slot={fileCheckReviewSlot(order, now, hours)}
                requestedAt={order.fileCheck?.requestedAt ?? null}
                now={now}
              />
            ) : seconds !== null ? (
              <span className="text-caption text-text-secondary tabular-nums">
                {formatWait(seconds)}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "speed",
        header: "Speed",
        hideOnMobile: true,
        cell: ({ order }) =>
          isExpressOrder(order) ? (
            <ExpressChip />
          ) : (
            <span className="text-body text-text-muted whitespace-nowrap">Standard</span>
          ),
      },
      {
        id: "value",
        header: "Value",
        hideOnMobile: true,
        cell: ({ order }) => (
          <span className="text-body text-text-secondary tabular-nums whitespace-nowrap">
            {order.totalMinor != null ? formatPhp(order.totalMinor) : "—"}
          </span>
        ),
      },
    ],
    [shopCounts, fresh, now, hours],
  );

  return (
    <section aria-label="Needs action" className="flex flex-col gap-3">
      <span className="sr-only" role="status">
        {announcement}
      </span>
      {fileCheck.done ? (
        <p className="text-body text-success m-0" role="status">
          {fileCheck.done}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3 text-text-primary m-0">Needs action ({rows.length})</h2>
        {rows.length ? (
          <p className="text-body text-text-secondary m-0 hidden sm:block sm:ml-auto">
            New arrivals first, then oldest waiting.
          </p>
        ) : null}
        <Button variant="secondary" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      {rows.length ? (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={({ order }) => order.id}
          caption="Needs action"
          filterPlaceholder="Filter orders…"
          itemLabel="orders"
          rowActionsDensity="labeled"
          rowActions={({ order, action }) =>
            action === "check_artwork" ? (
              fileCheck.actions(order)
            ) : (
              <>
                {action === "confirm_payment" && pendingInstallment(order) ? (
                  <DataTableRowAction
                    label="Confirm payment"
                    icon={Wallet}
                    onClick={() => {
                      opened(order.id);
                      setPaying(order);
                    }}
                  />
                ) : null}
                {action === "assign_rider" ? (
                  <DataTableRowAction
                    label="Assign rider"
                    icon={Bike}
                    onClick={() => {
                      opened(order.id);
                      setDispatching(order);
                    }}
                  />
                ) : null}
                <DataTableRowAction
                  label={action === "review_finished" ? "Review" : "Open"}
                  icon={Eye}
                  onClick={() => opened(order.id)}
                  href={
                    action === "review_finished"
                      ? `/${tree}/finished-work?order=${encodeURIComponent(order.id)}`
                      : orderHref(order.id)
                  }
                />
              </>
            )
          }
        />
      ) : null}
      {hours && present.has("check_artwork") ? (
        <OperatingHoursStrip hours={hours} now={now} />
      ) : null}

      {emptyLine ? (
        <p className="text-body text-text-muted m-0" data-testid="needs-action-empty">
          {emptyLine}
        </p>
      ) : null}

      {fileCheck.dialogs}
      <ConfirmPaymentSheet
        order={paying}
        onClose={() => setPaying(null)}
        onDecided={onRefresh}
        tree={tree}
      />
      <AssignRiderDialog
        order={dispatching}
        onClose={() => setDispatching(null)}
        onAssigned={onRefresh}
      />
    </section>
  );
}

/** What an empty group means, as the words of one closing line. */
const NOTHING_TO: Record<OperationsAction, string> = {
  confirm_payment: "confirm",
  check_artwork: "check",
  review_finished: "review",
  assign_rider: "dispatch",
};

/**
 * One line for every empty group, at the bottom: "Nothing to confirm or
 * review." With every group empty it says so plainly.
 */
export function nothingWaitingLine(empty: readonly OperationsAction[]): string | null {
  if (empty.length === 0) return null;
  if (empty.length === OPERATIONS_ACTIONS.length) return "Nothing needs you right now.";
  const verbs = empty.map((action) => NOTHING_TO[action]);
  const list =
    verbs.length === 1
      ? verbs[0]
      : `${verbs.slice(0, -1).join(", ")} or ${verbs[verbs.length - 1]}`;
  return `Nothing to ${list}.`;
}
