/**
 * Confirmed product selection and accepted Ask terms on placed preview product
 * orders (`productionItems[].productSelection` and `agreedTerms`).
 *
 * Shown on the shop job view (`OrderMeta`) and Operations/Super Admin order
 * workspace (`OrderWorkspace`). Renders nothing when no line carries a valid
 * `productSelection`, keeping legacy and non-preview orders unchanged.
 */

"use client";

import type { Order } from "@/lib/api/types";
import { orderSelectionItems, selectionDetailRows } from "@/lib/product-selection";
import { cn } from "@/lib/utils";

export function ProductSelectionRecord({
  order,
  className,
}: {
  order: Pick<Order, "productionItems"> & Partial<Pick<Order, "size">>;
  className?: string;
}) {
  const items = orderSelectionItems(order);
  if (!items.length) return null;
  return (
    <div
      className={cn("flex flex-col gap-3", className)}
      data-testid="product-selection-record"
    >
      {items.map((item) => {
        const rows = selectionDetailRows(item);
        return (
          <section
            key={item.id}
            aria-label={`Product details · ${item.selection.name}`}
            className="flex flex-col gap-2 rounded-card border border-outline p-3"
          >
            <span
              className="text-body text-text-primary break-words"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {item.selection.name}
            </span>
            <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
              {rows.map((row) => (
                <div key={row.key} className="contents">
                  <dt className="text-caption text-text-muted">{row.label}</dt>
                  <dd className="text-body text-text-primary m-0 break-words">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
            {item.selection.description ? (
              <p className="text-caption text-text-muted m-0 border-t border-outline-subtle pt-2 break-words">
                Listing description: {item.selection.description}
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
