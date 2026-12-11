"use client";

import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { OrderLabels, OrderLabelsLegend } from "@/components/shop/OrderLabels";
import type { Order } from "@/lib/api/types";

type Sample = {
  /** What the API sent, in words. */
  sent: string;
  order: Partial<Order>;
};

/** Fictional fields only: what each API shape draws. */
const SAMPLES: Sample[] = [
  {
    sent: "Express, client paid by QR",
    order: {
      orderType: "express",
      clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
    },
  },
  {
    sent: "Express, client pays cash at the counter",
    order: { orderType: "express", paymentMethod: "counter_cash" },
  },
  {
    sent: "Express, Staff view (classification cash)",
    order: { orderType: "express", paymentClassification: "cash", paymentMethod: "cash" },
  },
  {
    sent: "Regular, paid by QR",
    order: { clientPayment: { methods: ["in_app_qr"], settlement: "staged" } },
  },
  {
    sent: "Regular, cash on delivery, Staff view (no counter label)",
    order: { paymentClassification: "cash", paymentMethod: "cash" },
  },
  {
    sent: "Regular, voucher covers it all",
    order: { clientPayment: { methods: ["voucher"], settlement: "staged" } },
  },
  {
    sent: "Big order flagged by the API, paid by QR",
    order: {
      bigOrder: { isBigOrder: true, status: "pending_review" },
      paymentClassification: "in_app",
    },
  },
  {
    sent: "Older server: no orderType, no bigOrder, no payment facts",
    order: {},
  },
];

/**
 * Dev-only sheet for shop redesign PR 2 ("OrderLabels"): the legend in both
 * forms and what each API shape draws, in both themes. Not a shop page.
 */
export function ShopLabelsSheet() {
  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 bg-canvas px-4 py-6 text-text-primary md:px-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-4">
        <div className="min-w-0">
          <p className="text-overline m-0 uppercase text-text-muted">
            Shop redesign · PR 2
          </p>
          <h1 className="text-h1 m-0 mt-1 text-text-primary">Order labels</h1>
          <p className="text-body m-0 mt-1 text-text-secondary">
            Every ticket carries two labels: what kind of order it is, and how the shop
            gets paid. A fact the API did not send draws no label.
          </p>
        </div>
        <div className="shrink-0">
          <ThemeToggle />
        </div>
      </header>

      <section aria-labelledby="legend-heading" className="gg-card flex flex-col gap-4">
        <h2 id="legend-heading" className="text-h3 m-0 text-text-primary">
          Legend
        </h2>
        <div className="flex flex-col gap-2">
          <span className="text-caption text-text-muted">
            Board and tickets (long form)
          </span>
          <div className="gg-shop-lane p-3">
            <OrderLabelsLegend />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-caption text-text-muted">Mini tickets (short form)</span>
          <div className="gg-shop-lane p-3">
            <OrderLabelsLegend form="short" />
          </div>
        </div>
      </section>

      <section aria-labelledby="samples-heading" className="gg-card flex flex-col gap-4">
        <h2 id="samples-heading" className="text-h3 m-0 text-text-primary">
          What each order draws
        </h2>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {SAMPLES.map((sample) => (
            <li
              key={sample.sent}
              className="gg-shop-ticket flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between"
            >
              <span className="text-body text-text-primary">{sample.sent}</span>
              <span className="flex flex-wrap items-center gap-3">
                <OrderLabels order={sample.order} />
                <OrderLabels order={sample.order} form="short" />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
