"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/StatusChip";
import { listBigOrders, listBigOrderLimits } from "@/lib/api/client";
import type { BigOrderRow, BigOrderStatus } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import {
  requestReference,
  requestStatusLabel,
  useRequestSettings,
} from "./requestSettings";
import { Choice, linkStyle, useDesk, type Tree } from "./shared";

export const stages: Record<BigOrderStatus, string> = {
  pending_review: "Pending review",
  in_review: "In review",
  coordinating: "Coordinating",
  ready_for_standard_flow: "Ready for standard flow",
  closed: "Closed",
};

export function BigOrderSummary({ row }: { row: BigOrderRow }) {
  return (
    <div className="flex flex-col gap-1 whitespace-normal">
      {row.bigOrder.triggers.map((t) => (
        <div key={t.serviceId}>
          {t.serviceName}
          <div className="text-caption text-text-secondary tabular-nums">
            {t.orderedQuantity.toLocaleString("en-PH")} {t.limitUnit} · limit{" "}
            {t.limitQuantity.toLocaleString("en-PH")}
          </div>
        </div>
      ))}
    </div>
  );
}

const statuses = { open: "Open", all: "All statuses", ...stages };
const assignments = {
  all: "All assignments",
  me: "Assigned to me",
  unassigned: "Unassigned",
};

export function BigOrders({ tree }: { tree: Tree }) {
  const { include, switchable, setShow, show } = useShowTestOrders();
  const [status, setStatus] = useState<keyof typeof statuses>("open");
  const [assigned, setAssigned] = useState<keyof typeof assignments>("all");
  const [service, setService] = useState("all");
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const settings = useRequestSettings();
  const { enabled } = settings;
  const after = pages.at(-1);
  const { data, reload, fallback, unavailable } = useDesk(
    useCallback(
      () =>
        listBigOrders({
          status,
          q,
          after,
          assignedTo: assigned === "all" ? undefined : assigned,
          serviceId: service === "all" ? undefined : service,
          includeReviewData: include,
        }),
      [status, q, after, assigned, service, include],
    ),
    enabled ? ["orders", "settings", "notifications"] : ["orders", "settings"],
  );
  const limits = useDesk(listBigOrderLimits, ["catalog"]);
  if (unavailable) return fallback;
  if (!settings.loaded && data?.items.some((row) => row.orderId === null))
    return settings.fallback;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body text-text-secondary">
          {enabled
            ? "Review requests before checkout and track orders at or above the product limit."
            : "At or above the product limit at checkout. Review changes only the queue."}
        </p>
        <Link
          className={linkStyle}
          href={
            tree === "ops"
              ? "/ops/big-orders/limits"
              : "/admin/catalogue/big-order-limits"
          }
        >
          Big order limits
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-0 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(input.trim());
            setPages([]);
          }}
        >
          <Input
            aria-label="Order, client or shop"
            placeholder="Order, client or shop"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <Button variant="secondary" type="submit">
            Search
          </Button>
        </form>
        <Choice
          label="Review status"
          value={status}
          options={statuses}
          change={(v) => {
            setStatus(v);
            setPages([]);
          }}
        />
        <Choice
          label="Assignment"
          value={assigned}
          options={assignments}
          change={(v) => {
            setAssigned(v);
            setPages([]);
          }}
        />
        {limits.data && (
          <Choice<string>
            label="Product"
            value={service}
            options={{
              all: "All products",
              ...Object.fromEntries(limits.data.limits.map((p) => [p.serviceId, p.name])),
            }}
            change={(v) => {
              setService(v);
              setPages([]);
            }}
          />
        )}
        {switchable && (
          <ShowTestOrdersSwitch
            checked={show}
            onCheckedChange={(v) => {
              setShow(v);
              setPages([]);
            }}
          />
        )}
      </div>
      {!data ? (
        fallback
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-caption text-text-secondary">
              Whole queue · {data.counts.open} open · {data.counts.pending_review} pending
              review · {data.counts.total} total
            </span>
            <Button
              variant="outline"
              onClick={() => {
                void settings.reload();
                void reload();
              }}
            >
              Refresh
            </Button>
          </div>
          <DataTable<BigOrderRow>
            caption="Big orders"
            data={data.items.filter((row) => row.orderId || (enabled && row.requestId))}
            getRowId={(row) => row.orderId ?? row.requestId}
            pageSize={25}
            columns={[
              {
                id: "order",
                header: enabled ? "Request or order" : "Order",
                primary: true,
                cell: (row) => (
                  <div className="flex flex-col whitespace-normal">
                    <Link
                      className={linkStyle}
                      title={row.requestId}
                      href={`/${tree}/big-orders/${encodeURIComponent(row.orderId ?? row.requestId)}`}
                    >
                      {row.orderId === null
                        ? requestReference(row.requestId)
                        : row.invoiceNumber || row.orderId}
                    </Link>
                    {row.orderId === null && <span>{requestStatusLabel(row)}</span>}
                    <span className="text-caption text-text-secondary">
                      {formatDateTime(row.bigOrder.flaggedAt)}
                    </span>
                  </div>
                ),
              },
              {
                id: "product",
                header: "Product and quantity",
                alwaysVisible: true,
                cell: (row) => <BigOrderSummary row={row} />,
              },
              {
                id: "people",
                header: "Client and shop",
                cell: (row) => (
                  <div className="whitespace-normal">
                    {row.client.name || row.client.id}
                    <div className="text-caption text-text-secondary">
                      {row.supplier?.shopName || row.supplier?.id || "No shop assigned"}
                    </div>
                  </div>
                ),
              },
              {
                id: "status",
                header: "Review",
                cell: ({ bigOrder: b }) => (
                  <StatusChip
                    label={stages[b.status]}
                    icon={b.status === "pending_review" ? "clock" : "circle-dot"}
                    tone={b.status === "pending_review" ? "warning" : "neutral"}
                  />
                ),
              },
              {
                id: "assigned",
                header: "Assigned to",
                cell: ({ bigOrder: b }) => (
                  <span className="whitespace-normal">
                    {b.assignedAdmin?.name || b.assignedAdmin?.id || "Unassigned"}
                  </span>
                ),
              },
            ]}
            rowActions={(row) => (
              <Button
                variant="secondary"
                nativeButton={false}
                render={
                  <Link
                    href={`/${tree}/big-orders/${encodeURIComponent(row.orderId ?? row.requestId)}`}
                  />
                }
              >
                Review
              </Button>
            )}
            empty={
              <EmptyState
                title="No matching big orders"
                body="Try another filter or check again later."
              />
            }
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              disabled={!pages.length}
              onClick={() => setPages(pages.slice(0, -1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={!data.nextCursor}
              onClick={() => {
                if (data.nextCursor) setPages([...pages, data.nextCursor]);
              }}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
