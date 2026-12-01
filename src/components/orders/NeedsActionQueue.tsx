"use client";

/**
 * The order queue's first view: the orders Operations can act on, each group
 * labelled and counted, oldest wait first inside the group.
 *
 * Membership is `operationsAction`. A job that is only late is not here.
 * Lateness stays on the late-production desk. The artwork group is the file
 * check, not a second list of the same orders. Finished work opens the
 * existing review.
 *
 * Confirm payment and Assign rider still send the requests the order
 * workspace and the dispatch board send.
 */

import { useEffect, useMemo, useState } from "react";
import { Bike, Eye, Wallet } from "lucide-react";

import {
  OPERATIONS_ACTION_LABEL,
  OPERATIONS_ACTIONS,
  operationsAction,
  ordersForAction,
  pendingInstallment,
  type OperationsAction,
  type QueueContext,
} from "@/app/ops/_lib/pipeline";
import { AssignRiderDialog } from "@/components/orders/AssignRiderDialog";
import { ConfirmPaymentSheet } from "@/components/orders/ConfirmPaymentSheet";
import { FileCheckQueue } from "@/components/orders/FileCheckQueue";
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
import {
  EXPRESS_QR_REVIEW_DEFAULTS,
  expressQrReview,
  expressReviewHours,
  reviewDeskOpen,
  reviewHoursWords,
  reviewTimeLeft,
  type ReviewHours,
} from "@/lib/express-qr-review";
import { formatPhp } from "@/lib/format";
import { getSettings } from "@/lib/api/client";
import type { OperatingHours, Order } from "@/lib/api/types";
import { basketShopCounts } from "@/lib/baskets";
import { pinDispatchBlocker } from "@/lib/delivery-pin";

type Props = {
  orders: Order[];
  hours: OperatingHours | null;
  /** The same context the stage counts and the rail use. */
  context?: QueueContext;
  onRefresh: () => void;
  /** Which tree the row links stay in (Super Admin mounts this queue too). */
  tree?: "ops" | "admin";
};

/**
 * The order's own installment, downpayment or balance, at any stage: the sheet
 * decides either. A pin or change payment is decided on the order.
 */
function ownInstallmentPending(order: Order): boolean {
  return pendingInstallment(order) !== null;
}

export function NeedsActionQueue({
  orders,
  hours,
  context,
  onRefresh,
  tree = "ops",
}: Props) {
  const orderHref = (id: string) => `/${tree}/orders/${encodeURIComponent(id)}`;
  const [paying, setPaying] = useState<Order | null>(null);
  const [dispatching, setDispatching] = useState<Order | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [reviewHours, setReviewHours] = useState<ReviewHours>(EXPRESS_QR_REVIEW_DEFAULTS);
  const shopCounts = useMemo(() => basketShopCounts(orders), [orders]);
  const queueContext = useMemo<QueueContext>(
    () => context ?? { hours },
    [context, hours],
  );
  const groups = useMemo(
    () =>
      Object.fromEntries(
        OPERATIONS_ACTIONS.map((action) => [
          action,
          ordersForAction(orders, action, queueContext),
        ]),
      ) as Record<OperationsAction, Order[]>,
    [orders, queueContext],
  );

  const qrWaiting = groups.confirm_express_qr.length;
  useEffect(() => {
    if (!qrWaiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, [qrWaiting]);
  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((settings) => {
        if (!cancelled) setReviewHours(expressReviewHours(settings));
      })
      .catch(() => {
        // The published hours still describe the desk when settings cannot be read.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const columns = useMemo<DataTableColumn<Order>[]>(
    () => [
      {
        id: "order",
        header: "Order",
        primary: true,
        filterValue: (order) => queueOrderFilterValue(order, shopCounts),
        cell: (order) => <QueueOrderCell order={order} shopCounts={shopCounts} />,
      },
      {
        id: "waiting",
        header: "Waiting on",
        filterValue: (order) => {
          const action = operationsAction(order, queueContext);
          return action ? OPERATIONS_ACTION_LABEL[action] : "";
        },
        cell: (order) => {
          const action = operationsAction(order, queueContext);
          return (
            <span
              className="text-body text-text-primary whitespace-nowrap"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {action ? OPERATIONS_ACTION_LABEL[action] : "—"}
            </span>
          );
        },
      },
      {
        id: "speed",
        header: "Speed",
        hideOnMobile: true,
        cell: (order) =>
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
        cell: (order) => (
          <span className="text-body text-text-secondary tabular-nums whitespace-nowrap">
            {order.totalMinor != null ? formatPhp(order.totalMinor) : "—"}
          </span>
        ),
      },
    ],
    [shopCounts, queueContext],
  );

  const qrColumns = useMemo<DataTableColumn<Order>[]>(
    () => [
      columns[0],
      {
        id: "time",
        header: "Time left",
        alwaysVisible: true,
        sortValue: (order) => expressQrReview(order)?.dueAt ?? "",
        cell: (order) => {
          const review = expressQrReview(order);
          if (!review) return "—";
          const left = reviewTimeLeft(review.dueAt, now);
          return (
            <span
              className={
                left.overdue
                  ? "text-body text-error whitespace-nowrap"
                  : "text-body text-text-primary whitespace-nowrap"
              }
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {left.label}
            </span>
          );
        },
      },
      ...columns.slice(1),
    ],
    [columns, now],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-body text-text-secondary m-0">
          Oldest first in each group.
        </p>
        <Button variant="secondary" onClick={onRefresh}>
          Refresh
        </Button>
      </div>

      {OPERATIONS_ACTIONS.map((action) => {
        const label = OPERATIONS_ACTION_LABEL[action];
        const rows = groups[action];
        return (
          <section key={action} aria-label={label} className="flex flex-col gap-3">
            <h2 className="text-h3 text-text-primary m-0">
              {label}{" "}
              <span className="tabular-nums">{rows.length}</span>
            </h2>
            {action === "confirm_express_qr" && rows.length > 0 ? (
              <p className="text-body text-text-secondary m-0">
                {reviewDeskOpen(now, reviewHours)
                  ? `Receipts over the limit. Confirm each one before its time runs out. This desk runs ${reviewHoursWords(reviewHours)}.`
                  : `Review hours are ${reviewHoursWords(reviewHours)}. These receipts are still waiting.`}
              </p>
            ) : null}
            {action === "check_artwork" ? (
              rows.length > 0 ? (
                <FileCheckQueue
                  orders={rows}
                  onChanged={onRefresh}
                  hours={hours}
                  orderHref={orderHref}
                />
              ) : null
            ) : rows.length > 0 ? (
              <DataTable
                columns={action === "confirm_express_qr" ? qrColumns : columns}
                data={rows}
                getRowId={(order) => order.id}
                caption={label}
                filterPlaceholder="Filter orders…"
                itemLabel="orders"
                rowActionsDensity="labeled"
                rowActions={(order) => (
                  <>
                    {(action === "confirm_payment" || action === "confirm_express_qr") &&
                    ownInstallmentPending(order) ? (
                      <DataTableRowAction
                        label="Confirm payment"
                        icon={Wallet}
                        onClick={() => setPaying(order)}
                      />
                    ) : null}
                    {action === "assign_rider" ? (
                      <DataTableRowAction
                        label="Assign rider"
                        icon={Bike}
                        disabled={pinDispatchBlocker(order) !== null}
                        onClick={() => setDispatching(order)}
                      />
                    ) : null}
                    <DataTableRowAction
                      label={action === "review_finished" ? "Review" : "Open"}
                      icon={Eye}
                      href={
                        action === "review_finished"
                          ? `/${tree}/finished-work?order=${order.id}`
                          : `/${tree}/orders/${order.id}`
                      }
                    />
                  </>
                )}
              />
            ) : null}
          </section>
        );
      })}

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
    </div>
  );
}
