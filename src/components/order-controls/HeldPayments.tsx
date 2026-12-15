"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { listHeldPayments } from "@/lib/api/client";
import type { HeldPaymentRow } from "@/lib/api/types";
import { useTestOperations } from "@/lib/auth/test-operations";
import { formatDateTime, formatPhp } from "@/lib/format";
import { presentRefundStatus, refundKindLabel } from "@/lib/refunds";
import { PaymentStatus, paymentStates } from "./PaymentStatus";
import { Choice, linkStyle, useDesk, type Tree } from "./shared";

const limit = 25;
const filters = {
  all: "All payments",
  ...Object.fromEntries(
    Object.entries(paymentStates).map(([key, value]) => [key, value.label]),
  ),
};
type Filter = "all" | HeldPaymentRow["status"];

export function HeldPayments({ tree }: { tree: Tree }) {
  const test = useTestOperations();
  const { include, switchable, setShow, show } = useShowTestOrders();
  const [status, setStatus] = useState<Filter>("all");
  const [offset, setOffset] = useState(0);
  const { data, reload, fallback, unavailable } = useDesk(
    useCallback(
      () =>
        listHeldPayments({
          status: status === "all" ? undefined : status,
          limit,
          offset,
          includeReviewData: include,
        }),
      [status, offset, include],
    ),
    ["orders", "claims", "payouts", "settings"],
  );
  if (unavailable) return fallback;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-text-secondary max-w-prose">
        Release closes the client’s reporting window. Shop payouts still need separate
        checks. An open dispute pauses both. Never send a prepared transfer after a
        report. Reconcile any earlier payment using its original transfer time.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Choice<Filter>
          label="Payment status"
          options={filters as Record<Filter, string>}
          value={status}
          change={(v) => {
            setStatus(v);
            setOffset(0);
          }}
        />
        {switchable && (
          <ShowTestOrdersSwitch
            checked={show}
            onCheckedChange={(on) => {
              setShow(on);
              setOffset(0);
            }}
          />
        )}
        <Button variant="secondary" onClick={() => void reload()}>
          Refresh
        </Button>
        {!test && (
          <Link className={linkStyle} href={`/${tree}/shop-money?view=transfers`}>
            Check daily transfers
          </Link>
        )}
      </div>
      {!data ? (
        fallback
      ) : (
        <>
          <DataTable<HeldPaymentRow>
            caption="Held payments and releases"
            data={data.items}
            getRowId={(row) => row.orderId}
            pageSize={limit}
            columns={[
              {
                id: "order",
                header: "Order",
                primary: true,
                cell: (row) => (
                  <div className="flex flex-col">
                    <Link
                      className={linkStyle}
                      href={`/${tree}/orders/${encodeURIComponent(row.orderId)}`}
                    >
                      {row.orderId}
                    </Link>
                    <span className="text-caption text-text-muted whitespace-normal">
                      {formatDateTime(row.createdAt)}
                    </span>
                  </div>
                ),
              },
              {
                id: "amount",
                header: "Confirmed online",
                cell: (row) => (
                  <div className="flex flex-col">
                    {formatPhp(row.confirmedInstallmentsMinor)}
                    {!test &&
                      !row.simulated &&
                      row.supplierId &&
                      (row.status === "disputed" || row.status === "refund_pending") && (
                        <Link
                          className={linkStyle}
                          href={`/${tree}/shop-money?view=transfers&shop=${encodeURIComponent(row.supplierId)}`}
                        >
                          Check shop transfers
                        </Link>
                      )}
                  </div>
                ),
              },
              {
                id: "payment",
                header: "Payment and release",
                alwaysVisible: true,
                cell: (row) => <PaymentStatus payment={row} />,
              },
              {
                id: "refunds",
                header: "Refunds",
                cell: (row) =>
                  row.refunds.length
                    ? row.refunds.map((refund) => {
                        // A completed no-cash remedy can be paid in the ledger without a transfer.
                        const outcome =
                          refund.status === "paid" && !refund.paidAt
                            ? "Completed"
                            : presentRefundStatus(refund.status).label;
                        const title = `${refundKindLabel(refund.kind)} · ${outcome}`;
                        return (
                          <div
                            key={refund.id}
                            className="flex flex-col whitespace-normal"
                          >
                            {test || row.simulated ? (
                              title
                            ) : (
                              <Link
                                className={linkStyle}
                                href={`/${tree}/refunds/${encodeURIComponent(refund.id)}`}
                              >
                                {title}
                              </Link>
                            )}
                            <span className="text-caption text-text-secondary">
                              {refund.approvedMinor != null &&
                                `Approved ${formatPhp(refund.approvedMinor)} · `}
                              {refund.paidAt ? "Paid" : "Updated"}{" "}
                              {formatDateTime(refund.paidAt ?? refund.updatedAt)}
                            </span>
                          </div>
                        );
                      })
                    : "—",
              },
              {
                id: "disputes",
                header: "Disputes",
                cell: (row) =>
                  row.disputes.length
                    ? row.disputes.map((issue) => (
                        <div key={issue.id} className="flex flex-col whitespace-normal">
                          <Link
                            className={linkStyle}
                            href={`/${tree}/orders/${encodeURIComponent(row.orderId)}#problem`}
                          >
                            {issue.status === "resolved"
                              ? "Resolved"
                              : issue.status === "dismissed"
                                ? "Dismissed"
                                : "Review problem"}{" "}
                            · {issue.id}
                          </Link>
                          <span className="text-caption text-text-secondary">
                            Reported {formatDateTime(issue.createdAt)}
                            {issue.resolvedAt &&
                              ` · Closed ${formatDateTime(issue.resolvedAt)}`}
                          </span>
                        </div>
                      ))
                    : "—",
              },
            ]}
            empty={
              <EmptyState
                title="No matching payments"
                body="Choose another status or refresh when a payment is confirmed."
              />
            }
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="text-caption text-text-secondary">
              {data.items.length ? `${offset + 1}–${offset + data.items.length} of ` : ""}
              {data.total} payments
            </span>
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset(offset - limit)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={offset + limit >= data.total}
              onClick={() => setOffset(offset + limit)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
