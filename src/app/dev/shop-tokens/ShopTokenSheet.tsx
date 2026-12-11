"use client";

import { Zap } from "lucide-react";

import { ThemeToggle } from "@/components/shell/ThemeToggle";

const LABEL_SPECS = [
  {
    name: "Express",
    sample: "Express",
    shortSample: "Express",
    className: "gg-shop-label gg-shop-label-express",
    hasBolt: true,
    tokens: "--shop-label-express-{bg,fg,border}",
    source: "action-yellow on action-yellow-on (light) / black + outline (dark)",
  },
  {
    name: "Regular",
    sample: "Regular",
    shortSample: "Regular",
    className: "gg-shop-label gg-shop-label-regular",
    hasBolt: false,
    tokens: "--shop-label-regular-{bg,fg,border}",
    source: "text-primary on ticket surface with text-primary outline",
  },
  {
    name: "Big order",
    sample: "Big order",
    shortSample: "Big order",
    className: "gg-shop-label gg-shop-label-big",
    hasBolt: false,
    tokens: "--shop-label-big-{bg,fg,border}",
    source: "primary-foreground on info (white on blue light; black on blue dark)",
  },
  {
    name: "QR",
    sample: "QR · GRIDGO pays you",
    shortSample: "QR",
    className: "gg-shop-label gg-shop-label-qr",
    hasBolt: false,
    tokens: "--shop-label-qr-{bg,fg,border}",
    source: "success tinted surface + high-contrast success ink",
  },
  {
    name: "Cash",
    sample: "Cash on counter",
    shortSample: "Cash",
    className: "gg-shop-label gg-shop-label-cash",
    hasBolt: false,
    tokens: "--shop-label-cash-{bg,fg,border}",
    source: "text-secondary on muted surface-variant (light) / surface-high (dark)",
  },
] as const;

const MONEY_SAMPLES = [
  { label: "Small Express", amount: "₱75.00", code: "GG-24830" },
  { label: "Counter cash", amount: "₱680.00", code: "GG-24822" },
  { label: "Regular batch", amount: "₱1,980.00", code: "GG-24828" },
  { label: "Big order", amount: "₱16,500.00", code: "GG-24790" },
  { label: "High total", amount: "₱42,000.00", code: "GG-24811" },
] as const;

const SURFACE_SWATCHES = [
  {
    name: "Canvas",
    token: "--color-canvas",
    bgVar: "var(--color-canvas)",
    borderVar: "var(--color-outline)",
    note: "Page background",
  },
  {
    name: "Board wrap",
    token: "--shop-board-bg",
    bgVar: "var(--shop-board-bg)",
    borderVar: "var(--shop-board-border)",
    note: "Dot-grid board backdrop",
  },
  {
    name: "Lane surface",
    token: "--shop-lane-bg",
    bgVar: "var(--shop-lane-bg)",
    borderVar: "var(--shop-lane-border)",
    note: "Column container",
  },
  {
    name: "Ticket surface",
    token: "--shop-ticket-bg",
    bgVar: "var(--shop-ticket-bg)",
    borderVar: "var(--shop-ticket-border)",
    note: "Paper ticket card",
  },
] as const;

/**
 * Dev-only reference sheet for shop redesign PR 1 ("Shop tokens and type").
 * Shows the five label pairs, ticket and lane surfaces, and Archivo numeric
 * typography beside Instrument Sans UI copy in both light and dark themes.
 */
export function ShopTokenSheet() {
  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 bg-canvas px-4 py-6 text-text-primary md:px-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-4">
        <div className="min-w-0">
          <p className="text-overline m-0 uppercase text-text-muted">
            Shop redesign · PR 1
          </p>
          <h1 className="text-h1 m-0 mt-1 text-text-primary">
            Shop tokens and type
          </h1>
          <p className="text-body m-0 mt-1 text-text-secondary">
            Label tokens derived from GRIDGO tokens, ticket and lane surfaces, and
            self-hosted Archivo for numbers, codes, and money. Instrument Sans stays
            everywhere else.
          </p>
        </div>
        <div className="shrink-0">
          <ThemeToggle />
        </div>
      </header>

      {/* 1. Labels */}
      <section aria-labelledby="labels-heading" className="gg-card flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="labels-heading" className="text-h3 m-0 text-text-primary">
            Order-type and payment labels
          </h2>
          <span className="text-caption text-text-muted">
            All five pairs pass WCAG AA in light and dark, with zero new hex values.
          </span>
        </div>

        {/* Legend bar preview */}
        <div className="gg-shop-lane flex flex-wrap items-center gap-2 p-3">
          <span className="text-caption mr-1 text-text-muted">Board legend:</span>
          {LABEL_SPECS.map((item) => (
            <span key={item.name} className={item.className}>
              {item.hasBolt ? (
                <Zap size={11} strokeWidth={2.5} aria-hidden className="shrink-0" />
              ) : null}
              <span>{item.sample}</span>
            </span>
          ))}
        </div>

        {/* Token table */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {LABEL_SPECS.map((item) => (
            <div
              key={item.name}
              className="gg-shop-ticket flex flex-col gap-2 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className={item.className}>
                  {item.hasBolt ? (
                    <Zap size={11} strokeWidth={2.5} aria-hidden className="shrink-0" />
                  ) : null}
                  <span>{item.sample}</span>
                </span>
                {item.shortSample !== item.sample ? (
                  <span className={item.className}>{item.shortSample}</span>
                ) : null}
              </div>
              <p className="text-caption m-0 text-text-primary">{item.tokens}</p>
              <p className="text-caption m-0 text-text-muted">{item.source}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Typography */}
      <section
        aria-labelledby="type-heading"
        className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        <div className="gg-card flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="type-heading" className="text-h3 m-0 text-text-primary">
              Archivo numeric utility
            </h2>
            <code className="text-caption rounded bg-surface-variant px-2 py-0.5 text-text-secondary">
              .gg-shop-num
            </code>
          </div>
          <p className="text-body m-0 text-text-secondary">
            Self-hosted variable Archivo (latin + latin-ext, SIL OFL 1.1) with tabular
            numerals, scoped strictly to ticket numbers, codes, countdowns, and peso
            amounts.
          </p>

          <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-field)] border border-outline bg-surface-variant p-3 sm:grid-cols-3">
            <div>
              <span className="text-caption block text-text-muted">Answer clock</span>
              <span className="gg-shop-num text-[24px] leading-tight text-text-primary [font-weight:800]">
                0:45
              </span>
            </div>
            <div>
              <span className="text-caption block text-text-muted">Pickup code</span>
              <span className="gg-shop-num text-[24px] leading-tight tracking-[0.14em] text-text-primary [font-weight:800]">
                4821
              </span>
            </div>
            <div>
              <span className="text-caption block text-text-muted">Quantity</span>
              <span className="gg-shop-num text-[24px] leading-tight text-text-primary [font-weight:800]">
                1,000
              </span>
            </div>
          </div>

          <div className="flex flex-col divide-y divide-outline-subtle rounded-[var(--radius-field)] border border-outline bg-surface px-3">
            {MONEY_SAMPLES.map((row) => (
              <div
                key={row.code}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="min-w-0">
                  <span className="text-body block text-text-primary">{row.label}</span>
                  <span className="gg-shop-num text-[12px] text-text-muted [font-weight:600]">
                    {row.code}
                  </span>
                </div>
                <span className="gg-shop-num text-[16px] text-text-primary [font-weight:800]">
                  {row.amount}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="gg-card flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-h3 m-0 text-text-primary">
              Instrument Sans everywhere else
            </h2>
            <code className="text-caption rounded bg-surface-variant px-2 py-0.5 text-text-secondary">
              --font-sans / --font-bold
            </code>
          </div>
          <p className="text-body m-0 text-text-secondary">
            Headings, body copy, labels, navigation, and actions keep the portal’s
            Instrument Sans family untouched.
          </p>

          <div className="flex flex-col gap-2 rounded-[var(--radius-field)] border border-outline bg-surface p-3">
            <p className="text-h2 m-0 text-text-primary">
              8 things need you today
            </p>
            <p className="text-h3 m-0 text-text-primary">
              Document printing, thesis copies
            </p>
            <p className="text-body m-0 text-text-secondary">
              A4, black and white, both sides, 3 copies bound. Ready tomorrow at 10:00 AM.
            </p>
            <p className="text-caption m-0 text-text-muted">
              Client pick-up at the counter · Check the file and pages before accepting.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SURFACE_SWATCHES.map((swatch) => (
              <div
                key={swatch.name}
                className="flex items-center gap-2.5 rounded-[var(--radius-field)] border border-outline bg-surface p-2.5"
              >
                <span
                  aria-hidden
                  className="h-9 w-9 shrink-0 rounded-[var(--radius-sm)] border"
                  style={{
                    backgroundColor: swatch.bgVar,
                    borderColor: swatch.borderVar,
                  }}
                />
                <div className="min-w-0">
                  <span className="text-caption block truncate text-text-primary">
                    {swatch.name}
                  </span>
                  <span className="text-nav block truncate text-text-muted">
                    {swatch.token}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Ticket and lane surfaces */}
      <section aria-labelledby="surfaces-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="surfaces-heading" className="text-h3 m-0 text-text-primary">
            Ticket and lane surfaces
          </h2>
          <span className="text-caption text-text-muted">
            “Your move” uses an ink left edge plus a word — yellow stays reserved for the
            page’s single primary action.
          </span>
        </div>

        <div className="gg-shop-board p-3 md:p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {/* Lane 1: New */}
            <div className="gg-shop-lane flex flex-col gap-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-body m-0 text-text-primary" style={{ fontFamily: "var(--font-bold)" }}>
                    New
                  </h3>
                  <p className="text-caption m-0 text-text-muted">Accept or answer</p>
                </div>
                <span
                  className="gg-shop-num inline-flex min-w-6 items-center justify-center rounded px-1.5 py-0.5 text-[12px]"
                  style={{
                    backgroundColor: "var(--shop-lane-count-bg)",
                    color: "var(--shop-lane-count-fg)",
                  }}
                >
                  2
                </span>
              </div>

              {/* Ticket 1: Your move (Express + QR) */}
              <article className="gg-shop-ticket gg-shop-ticket-move flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="gg-shop-label gg-shop-label-express">
                      <Zap size={11} strokeWidth={2.5} aria-hidden />
                      <span>Express</span>
                    </span>
                    <span className="gg-shop-label gg-shop-label-qr">
                      QR · GRIDGO pays you
                    </span>
                  </div>
                  <span
                    className="text-nav uppercase text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Your move
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="gg-shop-num text-[22px] leading-none text-text-primary [font-weight:800]">
                      25
                    </span>
                    <span className="text-caption text-text-muted">pages</span>
                  </div>
                  <span className="gg-shop-num text-[12px] text-text-muted [font-weight:600]">
                    GG-24830
                  </span>
                </div>

                <hr
                  className="m-0 border-0 border-t border-dashed"
                  style={{ borderColor: "var(--shop-ticket-rule)" }}
                />

                <div>
                  <p
                    className="text-body m-0 text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Document printing, A4
                  </p>
                  <p className="text-caption m-0 mt-0.5 text-text-muted">
                    Today, in 30 min · Accept in{" "}
                    <span className="gg-shop-num text-text-primary">0:45</span>
                  </p>
                </div>

                <span className="gg-shop-num text-[15px] text-text-primary [font-weight:800]">
                  ₱75.00
                </span>
              </article>

              {/* Ticket 2: Regular + Cash */}
              <article className="gg-shop-ticket flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="gg-shop-label gg-shop-label-regular">Regular</span>
                  <span className="gg-shop-label gg-shop-label-cash">
                    Cash on counter
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="gg-shop-num text-[22px] leading-none text-text-primary [font-weight:800]">
                      500
                    </span>
                    <span className="text-caption text-text-muted">pcs</span>
                  </div>
                  <span className="gg-shop-num text-[12px] text-text-muted [font-weight:600]">
                    GG-24822
                  </span>
                </div>
                <hr
                  className="m-0 border-0 border-t border-dashed"
                  style={{ borderColor: "var(--shop-ticket-rule)" }}
                />
                <div>
                  <p
                    className="text-body m-0 text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Calling cards, 1 box
                  </p>
                  <p className="text-caption m-0 mt-0.5 text-text-muted">
                    Tomorrow, 12:00 PM
                  </p>
                </div>
                <span className="gg-shop-num text-[15px] text-text-primary [font-weight:800]">
                  ₱680.00
                </span>
              </article>
            </div>

            {/* Lane 2: Printing */}
            <div className="gg-shop-lane flex flex-col gap-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-body m-0 text-text-primary" style={{ fontFamily: "var(--font-bold)" }}>
                    Printing
                  </h3>
                  <p className="text-caption m-0 text-text-muted">Make it</p>
                </div>
                <span
                  className="gg-shop-num inline-flex min-w-6 items-center justify-center rounded px-1.5 py-0.5 text-[12px]"
                  style={{
                    backgroundColor: "var(--shop-lane-count-bg)",
                    color: "var(--shop-lane-count-fg)",
                  }}
                >
                  1
                </span>
              </div>

              <article className="gg-shop-ticket gg-shop-ticket-move flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="gg-shop-label gg-shop-label-big">Big order</span>
                    <span className="gg-shop-label gg-shop-label-qr">QR</span>
                  </div>
                  <span
                    className="text-nav uppercase text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Your move
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="gg-shop-num text-[22px] leading-none text-text-primary [font-weight:800]">
                      300
                    </span>
                    <span className="text-caption text-text-muted">sets</span>
                  </div>
                  <span className="gg-shop-num text-[12px] text-text-muted [font-weight:600]">
                    GG-24790
                  </span>
                </div>
                <hr
                  className="m-0 border-0 border-t border-dashed"
                  style={{ borderColor: "var(--shop-ticket-rule)" }}
                />
                <div>
                  <p
                    className="text-body m-0 text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Event lanyards with ID
                  </p>
                  <p className="text-caption m-0 mt-0.5 text-text-muted">
                    Wed, 3:00 PM
                  </p>
                </div>
                <span className="gg-shop-num text-[15px] text-text-primary [font-weight:800]">
                  ₱16,500.00
                </span>
              </article>
            </div>

            {/* Lane 3: Ready */}
            <div className="gg-shop-lane flex flex-col gap-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-body m-0 text-text-primary" style={{ fontFamily: "var(--font-bold)" }}>
                    Ready
                  </h3>
                  <p className="text-caption m-0 text-text-muted">Counter handover</p>
                </div>
                <span
                  className="gg-shop-num inline-flex min-w-6 items-center justify-center rounded px-1.5 py-0.5 text-[12px]"
                  style={{
                    backgroundColor: "var(--shop-lane-count-bg)",
                    color: "var(--shop-lane-count-fg)",
                  }}
                >
                  1
                </span>
              </div>

              <article className="gg-shop-ticket flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="gg-shop-label gg-shop-label-regular">Regular</span>
                  <span className="gg-shop-label gg-shop-label-qr">
                    QR · GRIDGO pays you
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="gg-shop-num text-[22px] leading-none text-text-primary [font-weight:800]">
                      1,000
                    </span>
                    <span className="text-caption text-text-muted">pcs</span>
                  </div>
                  <span className="gg-shop-num text-[12px] text-text-muted [font-weight:600]">
                    GG-24828
                  </span>
                </div>
                <hr
                  className="m-0 border-0 border-t border-dashed"
                  style={{ borderColor: "var(--shop-ticket-rule)" }}
                />
                <div>
                  <p
                    className="text-body m-0 text-text-primary"
                    style={{ fontFamily: "var(--font-bold)" }}
                  >
                    Flyers, A5
                  </p>
                  <p className="text-caption m-0 mt-0.5 text-text-muted">
                    Today, 2:00 PM
                  </p>
                </div>
                <span className="gg-shop-num text-[15px] text-text-primary [font-weight:800]">
                  ₱1,980.00
                </span>
              </article>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
