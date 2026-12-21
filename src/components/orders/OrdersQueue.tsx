"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, Zap } from "lucide-react";

import {
  OPERATIONS_ACTION_LABEL,
  STAGES,
  actionableCount,
  operationsAction,
  ordersInStage,
  stageCounts,
  stageOf,
  waitingOnOperationsCount,
  workHoldLabel,
  workHoldOf,
  type Stage,
} from "@/app/ops/_lib/pipeline";
import { ordersAwaitingClientPayment } from "@/app/ops/_lib/payments";
import { fileCheckReviewSlot, fileCheckWaitSeconds, fileCheckWaitsOnPayment } from "@/lib/file-check";
import { FileCheckQueue, ReviewWait } from "@/components/orders/FileCheckQueue";
import { arrivalsFirst, useOrderArrivals } from "./useOrderArrivals";
import { NeedsActionQueue } from "@/components/orders/NeedsActionQueue";
import { ReceiptScanMark } from "@/components/orders/ReceiptScan";
import {
  QueueOrderCell,
  queueOrderFilterValue,
} from "@/components/orders/QueueOrderCell";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusChip } from "@/components/ui/StatusChip";
import { SkeletonLines } from "@/components/ui/loading";
import { ApiError, listOrders } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useQueueContext } from "@/lib/live/useQueueContext";
import { useLegalInboxReload } from "@/lib/live/useLegalInboxReload";
import { receiptScanMarkValue } from "@/lib/receipt-scan";
import { formatDateTime, formatPhp } from "@/lib/format";
import { basketShopCounts } from "@/lib/baskets";
import { isExpressOrder, ORDER_SPEED_OPTIONS, orderSpeed } from "@/lib/express";
import { isExpressCounterPickup } from "@/lib/express-shop";
import { presentOrderState } from "@/lib/order-state";
import { finishedReviewWaitingCount } from "@/lib/shop-handover";

/**
 * Every order, in one place, filtered by where it has got to.
 *
 * This replaces three destinations that were the same order at different
 * moments: a payments queue, a QA queue, and a matching screen. Matching is
 * gone -- GRIDGO chooses the press -- and the other two are one job.
 *
 * The stage rail carries two numbers per stage and they mean different things:
 * how many orders are sitting there, and how many are waiting on Operations.
 * Only the second one is worth walking across the room for, so only the second
 * one is emphasised.
 *
 * Operations (`/ops/orders`) and Super Admin (`/admin/orders`) mount the same
 * queue; every link stays in the caller's own tree.
 *
 * It opens on Needs action, ahead of the stages: the orders Operations can
 * act on, new arrivals first and then longest wait. The stage tables below
 * are the orders that need nothing from Operations.
 */
export function OrdersQueue({ tree }: { tree: "ops" | "admin" }) {
  const base = `/${tree}`;
  const router = useRouter();
  const params = useSearchParams();
  // A stage the queue does not know (an old or mistyped link) opens Needs action.
  const raw = params.get("stage");
  const requested = VIEWS.some((view) => view.id === raw) ? (raw as View) : null;

  const { accountId } = useShopAccess();
  const [snapshot, setSnapshot] = useState<{ orders: Order[]; includesTests: boolean } | null>(null);
  const orders = snapshot?.orders ?? null;
  // GRIDGO's hours (the file check's strip, and when dispatch opens), the
  // API's dispatch offers, and the minute clock the rail shares. A failed
  // read only drops what it would have added.
  const context = useQueueContext();
  const hours = context.hours ?? null;

  const arrivals = useOrderArrivals(orders, {
    accountId,
    includeReviewData: snapshot?.includesTests,
    dispatchable: context.dispatchable,
  });
  const { fresh, opened } = arrivals;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [stage, setStage] = useState<View>(requested ?? NEEDS_ACTION);
  const testOrders = useShowTestOrders();
  const includeReviewData = testOrders.include;

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const orders = await listOrders({ includeReviewData });
        setSnapshot({ orders, includesTests: includeReviewData });
      } catch (err) {
        setSnapshot(null);
        setError(
          err instanceof ApiError
            ? `Could not load orders (${err.code}).`
            : "Could not reach the API. Check it is running, then retry.",
        );
      } finally {
        setLoading(false);
      }
    }, [includeReviewData]),
  );

  useLiveReload("orders", load);
  useLegalInboxReload("supplier_invoice_scanned", load);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => stageCounts(orders ?? []), [orders]);
  const waiting = useMemo(
    () =>
      Object.fromEntries(
        STAGES.map((entry) => [entry.id, actionableCount(orders ?? [], entry.id, context)]),
      ) as Record<Stage, number>,
    [orders, context],
  );
  const needsActionTotal = useMemo(
    () => waitingOnOperationsCount(orders ?? [], context),
    [orders, context],
  );
  const rows = useMemo(() => {
    if (stage === NEEDS_ACTION) return [];
    const inStage = ordersInStage(orders ?? [], stage);
    // Longest wait first: the order that has been sitting there most is the one
    // somebody is wondering about.
    inStage.sort((a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || ""));
    return arrivalsFirst(inStage, fresh, (order) => order.id);
  }, [orders, stage, fresh]);

  // Not counted anywhere: nothing to confirm yet, but they must stay findable.
  const awaitingClient = useMemo(
    () => (stage === "payment" ? ordersAwaitingClientPayment(orders ?? []) : []),
    [orders, stage],
  );

  const finishedWaiting = useMemo(
    () => finishedReviewWaitingCount(orders ?? []),
    [orders],
  );

  // Counted across every order, not the stage on screen: a basket's groups
  // move through the stages independently.
  const shopCounts = useMemo(() => basketShopCounts(orders ?? []), [orders]);

  const columns = useMemo<DataTableColumn<Order>[]>(
    () => [
      {
        id: "order",
        header: "Order",
        primary: true,
        sortValue: (order) => order.title ?? "",
        filterValue: (order) => queueOrderFilterValue(order, shopCounts),
        cell: (order) => (
          <QueueOrderCell order={order} shopCounts={shopCounts} fresh={fresh.has(order.id)} />
        ),
      },
      {
        id: "status",
        header: "Status",
        sortValue: (order) => presentOrderState(order.state, order).label,
        filterValue: (order) => presentOrderState(order.state, order).label,
        cell: (order) => {
          const status = presentOrderState(order.state, order);
          return (
            <StatusChip tone={status.tone} label={status.label} icon={status.icon} />
          );
        },
      },
      {
        // Express orders were promised for the client's deadline, which can be
        // today. The tag is the reason to look; Standard stays quiet.
        id: "speed",
        header: "Speed",
        sortValue: orderSpeed,
        cell: (order) =>
          isExpressOrder(order) ? (
            <ExpressChip />
          ) : (
            <span className="text-body text-text-muted whitespace-nowrap">Standard</span>
          ),
      },
      {
        id: "waiting",
        header: "Waiting on",
        sortValue: (order) => (operationsAction(order, context) ? 0 : 1),
        cell: (order) => {
          const action = operationsAction(order, context);
          if (!action && fileCheckWaitsOnPayment(order)) {
            const now = context.nowMs ?? Date.now();
            return (
              <div className="flex flex-col items-start gap-1">
                Client payment
                <ReviewWait
                  seconds={fileCheckWaitSeconds(order, now, context.hours)}
                  slot={fileCheckReviewSlot(order, now, context.hours)}
                  requestedAt={order.fileCheck?.requestedAt ?? null}
                  now={now}
                />
              </div>
            );
          }
          const hold = action ? null : workHoldOf(order, context);
          const counterPickupReady =
            isExpressCounterPickup(order) && order.state === "ready_for_dispatch";
          return (
            <span
              className="text-body whitespace-nowrap"
              style={{
                color: action ? "var(--color-text-primary)" : "var(--color-text-muted)",
                fontFamily: action ? "var(--font-medium)" : undefined,
              }}
            >
              {action
                ? OPERATIONS_ACTION_LABEL[action]
                : hold
                  ? hold === "not_offered" && counterPickupReady
                    ? "Client at counter"
                    : workHoldLabel(hold, context)
                  : waitingOn(order)}
            </span>
          );
        },
      },
      {
        // The shop's receipt scan, sent before it calls a rider. Blank until a
        // shop has the job; the order's Receipt scan row has the scans.
        id: "receipt-scan",
        header: "Receipt scan",
        sortValue: receiptScanMarkValue,
        filterValue: receiptScanMarkValue,
        cell: (order) => <ReceiptScanMark order={order} />,
      },
      {
        id: "value",
        header: "Value",
        sortValue: (order) => order.totalMinor ?? -1,
        cell: (order) => (
          <span className="text-body text-text-secondary tabular-nums whitespace-nowrap">
            {order.totalMinor != null ? formatPhp(order.totalMinor) : "—"}
          </span>
        ),
      },
      {
        id: "since",
        header: "Last moved",
        sortValue: (order) => order.updatedAt ?? "",
        cell: (order) => (
          <span className="text-body text-text-secondary whitespace-nowrap">
            {formatDateTime(order.updatedAt)}
          </span>
        ),
      },
    ],
    [shopCounts, context, fresh],
  );

  if (loading && !orders) return <SkeletonLines lines={6} />;
  if (error) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  const active = STAGES.find((entry) => entry.id === stage);

  return (
    <div className="flex flex-col gap-4">
      {/*
        The stage rail. Horizontal because the stages are a sequence and reading
        them left to right is reading the order's own journey; a vertical list
        would say these are alternatives, which they are not.
      */}
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Order stages" className="flex flex-wrap gap-2">
          {VIEWS.map((entry) => {
            const selected = entry.id === stage;
            const needsYou = entry.id === NEEDS_ACTION ? 0 : waiting[entry.id];
            const total = entry.id === NEEDS_ACTION ? needsActionTotal : counts[entry.id];
            const name = stageTabName(entry.label, total, needsYou);
            return (
              <button
                key={entry.id}
                type="button"
                aria-pressed={selected}
                aria-label={name}
                title={name}
                onClick={() => {
                  setStage(entry.id);
                  router.replace(`${base}/orders?stage=${entry.id}`, { scroll: false });
                }}
                className="gg-chip min-h-11 flex items-center gap-2 px-3"
                // The monochrome structural fill (`--primary`). `--color-accent`
                // is remapped to shadcn's light hover wash, which left the
                // selected stage's white label unreadable.
                style={{
                  background: selected ? "var(--primary)" : "var(--color-surface)",
                  color: selected
                    ? "var(--primary-foreground)"
                    : "var(--color-text-secondary)",
                  borderColor: selected ? "var(--primary)" : "var(--color-outline)",
                }}
              >
                <span className="text-body">{entry.label}</span>
                <span
                  className="text-caption tabular-nums"
                  style={{ opacity: selected ? 0.75 : 0.6 }}
                >
                  {total}
                </span>
                {needsYou > 0 ? (
                  // One number per tab: the stage's count. A yellow dot (the
                  // rail's "waiting on Operations" colour) says some of them
                  // are yours; the words are in the tab's name and tooltip.
                  <span
                    aria-hidden
                    data-testid="stage-needs-you"
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      background: "var(--color-action-yellow)",
                      boxShadow: "0 0 0 1px var(--color-action-yellow-on)",
                    }}
                  />
                ) : null}
              </button>
            );
          })}
        </nav>
        {testOrders.switchable ? (
          <div className="ml-auto">
            <ShowTestOrdersSwitch
              checked={testOrders.show}
              onCheckedChange={testOrders.setShow}
            />
          </div>
        ) : null}
      </div>

      {stage === NEEDS_ACTION ? (
        <>
          <NeedsActionQueue
            arrivals={arrivals}
            orders={orders ?? []}
            hours={hours}
            context={context}
            onRefresh={() => void load()}
            tree={tree}
          />
          {STAGES.map((entry) => {
            const resting = (orders ?? [])
              .filter(
                (order) =>
                  stageOf(order) === entry.id && operationsAction(order, context) === null,
              )
              .sort((a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || ""));
            if (resting.length === 0) return null;
            const label = entry.id === "payment" ? "Payment first" : entry.label;
            return (
              <section key={entry.id} className="flex flex-col gap-3" aria-label={label}>
                <h2 className="text-h3 text-text-primary m-0">
                  {label} ({resting.length})
                </h2>
                <p className="text-body text-text-secondary m-0">
                  {entry.id === "payment" ? "No payment to confirm yet." : entry.hint}
                </p>
                <DataTable
                  columns={columns}
                  data={resting}
                  getRowId={(order) => order.id}
                  caption={`Orders at ${entry.label}`}
                  filterPlaceholder="Filter orders…"
                  facets={SPEED_FACETS}
                  rowActions={(order) => (
                    <DataTableRowAction
                      label="Open"
                      icon={Eye}
                      href={`${base}/orders/${order.id}`}
                    />
                  )}
                />
              </section>
            );
          })}
        </>
      ) : stage === "qa" ? (
        // Pass or Send back from the row. Orders still in payment review
        // show their wait beneath it.
        <FileCheckQueue
          arrivals={arrivals}
          orders={orders ?? []}
          onChanged={load}
          hours={hours}
          orderHref={(id) => `${base}/orders/${encodeURIComponent(id)}`}
        />
      ) : (
        <>
          {stage === "production" && finishedWaiting > 0 ? (
            // The finished-work review has its own desk; say so where those
            // orders sit, so "Nothing for you to do" never hides them.
            <p className="text-body text-text-primary m-0 rounded-card border border-outline bg-surface-variant p-3">
              {finishedWaiting === 1
                ? "1 job's finished work is waiting for your review."
                : `${finishedWaiting} jobs' finished work is waiting for your review.`}{" "}
              <Link href={`${base}/finished-work`} className="underline underline-offset-2">
                Open Finished work
              </Link>
            </p>
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-body text-text-secondary m-0">{active?.hint}</p>
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              title={`Nothing at ${active?.label.toLowerCase()}`}
              body="Orders arrive here as they reach this step. Try another step, or refresh."
              action={
                <Button variant="secondary" onClick={() => void load()}>
                  Refresh
                </Button>
              }
            />
          ) : (
            <DataTable
              columns={columns}
              data={rows}
              getRowId={(order) => order.id}
              caption={`Orders at ${active?.label}`}
              filterPlaceholder="Filter orders…"
              facets={SPEED_FACETS}
              rowActions={(order) => (
                <DataTableRowAction
                  label="Open"
                  icon={Eye}
                  onClick={() => opened(order.id)}
                  href={`${base}/orders/${order.id}`}
                />
              )}
            />
          )}

          {awaitingClient.length > 0 ? (
            <section className="flex flex-col gap-3" aria-labelledby="awaiting-client-heading">
              <div className="flex flex-col gap-1">
                <h2 id="awaiting-client-heading" className="text-h3 text-text-primary m-0">
                  Waiting for the client to pay ({awaitingClient.length})
                </h2>
                <p className="text-body text-text-secondary m-0 max-w-prose">
                  Nothing to confirm yet, so these are not counted under Payment. A
                  receipt you reject is listed here again when the rejection puts the
                  order back to waiting for payment.
                </p>
              </div>
              <DataTable
                columns={columns}
                data={awaitingClient}
                getRowId={(order) => order.id}
                caption="Orders waiting for the client to pay"
                filterPlaceholder="Filter orders…"
                facets={SPEED_FACETS}
                rowActions={(order) => (
                  <DataTableRowAction
                    label="Open"
                    icon={Eye}
                    href={`${base}/orders/${order.id}`}
                  />
                )}
              />
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

/** A stage tab's spoken name: the stage, its count, and how many wait on Operations. */
export function stageTabName(label: string, total: number, needsYou: number): string {
  const orders = `${total} ${total === 1 ? "order" : "orders"}`;
  return needsYou > 0 ? `${label}: ${orders}, ${needsYou} need you` : `${label}: ${orders}`;
}

/** The queue's first view, ahead of the stages. */
const NEEDS_ACTION = "action";
type View = Stage | typeof NEEDS_ACTION;
const VIEWS: readonly { id: View; label: string }[] = [
  { id: NEEDS_ACTION, label: "Needs action" },
  ...STAGES,
];

const SPEED_FACETS: DataTableFacet[] = [
  {
    columnId: "speed",
    title: "Speed",
    options: ORDER_SPEED_OPTIONS.map((option) =>
      option.value === "Express" ? { ...option, icon: Zap } : option,
    ),
  },
];

/** Whose move it is, when it is not Operations'. */
function waitingOn(
  order: Pick<Order, "state"> & Partial<Pick<Order, "orderType" | "fulfillmentMode">>,
): string {
  switch (order.state) {
    case "client_correction":
    case "awaiting_initial_payment":
    case "awaiting_downpayment":
      return "Client";
    case "supplier_assigned":
    case "payment_authorized":
    case "production":
    case "supplier_self_qc":
      return "Shop";
    case "ready_for_dispatch":
      return isExpressCounterPickup(order) ? "Client at counter" : "Assign rider";
    case "rider_assigned":
    case "picked_up":
    case "out_for_delivery":
      return "Rider";
    case "issue_window_open":
      return "The clock";
    case "approved_for_matching":
      return "No shop yet";
    default:
      return "—";
  }
}
