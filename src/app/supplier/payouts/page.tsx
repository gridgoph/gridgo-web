"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

import {
  addShopEarnings,
  buildPayoutRows,
  formatMoneyOrUnavailable,
  matchesLedgerFilter,
  releaseLines,
  releaseMonths,
  settlementContrast,
  shopEarnings,
  unreleasedMinor,
  type LedgerFilter,
} from "@/app/supplier/_lib/payouts";
import { EvidenceStrip } from "@/components/orders/EvidencePreview";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { OrderTypeLabel, PaymentLabel } from "@/components/shop/OrderLabels";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonCards } from "@/components/ui/loading";
import { StatusChip } from "@/components/ui/StatusChip";
import { ApiError, listIssues, listJobs } from "@/lib/api/client";
import type { Issue, Order } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { formatDateTime, formatPhp } from "@/lib/format";
import { moneyLists, stageCells } from "@/lib/money-page";
import { orderReference } from "@/lib/order-reference";
import { orderTypeOf, paymentOf } from "@/lib/shop-labels";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";
import { VerifyNoticeCard } from "@/components/shop-verification/VerifyNoticeCard";
import { WaitingPayoutList } from "@/components/shop-verification/WaitingPayoutList";
import { useShopVerification } from "@/components/shop-verification/useShopVerification";
import { missingPapers, moneyVerifyBanner } from "@/lib/shop-verification";
import { ShopMoneyOverview } from "@/components/supplier-money/ShopMoneyOverview";
import { useShopMoney } from "@/components/supplier-money/useShopMoney";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { MoneyPeriod } from "@/lib/supplier-money";

type LoadState = {
  jobs: Order[];
  issues: Issue[];
};

export default function SupplierPayoutsPage() {
  const [data, setData] = useState<LoadState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issuesNote, setIssuesNote] = useState<string | null>(null);
  const [filter, setFilter] = useState<LedgerFilter>("unsettled");
  // Daily balances with GRIDGO (gridgo-api#416). Null until GRIDGO offers the
  // route, so Money then reads exactly as it did before.
  const [period, setPeriod] = useState<MoneyPeriod>("week");
  const money = useShopMoney(period);
  // While the shop is not verified (gridgo-api#411): the cap banner and what waits on it.
  const { state: verification } = useShopVerification();
  const verifyRead = verification.kind === "ready" ? verification.read : null;
  const verifyBanner = verifyRead
    ? moneyVerifyBanner(verifyRead.verification, missingPapers(verifyRead.files))
    : null;

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      setIssuesNote(null);
      try {
        const jobs = await listJobs();
        let issues: Issue[] = [];
        try {
          issues = await listIssues();
        } catch (err) {
          // Claims are Operations-only; issues can fail on their own.
          if (err instanceof ApiError) {
            setIssuesNote(
              "The reason behind a hold could not be loaded. Each job still shows whether it is held.",
            );
          }
        }
        setData({ jobs, issues });
      } catch (err) {
        setData(null);
        if (err instanceof ApiError) {
          setError(
            err.status === 403
              ? "Payout history is only available to supplier accounts."
              : "Could not load payouts. Retry when the API responds.",
          );
        } else {
          setError(
            "Network error loading payouts. Confirm the demo API is running, then retry.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload(["payouts", "jobs"], load);

  useEffect(() => {
    void load();
  }, [load]);

  const drawer = useTicketDrawer();
  const openJob = (orderId: string) =>
    drawer.openTicket(orderId, { onChange: () => void load() });

  // With the Owner's money read, jobs paid at the daily cash-out have their
  // own lists above; the staged list keeps every other job (D4-A). Without
  // it (Staff, or an API without the route) the list is as it always was.
  const dailyIds = useMemo(
    () => (data && money.read ? moneyLists(data.jobs, money.read.jobs).dailyIds : null),
    [data, money.read],
  );
  const rows = useMemo(
    () =>
      data
        ? buildPayoutRows(data.jobs, data.issues).filter(
            (row) => !dailyIds?.has(row.order.id),
          )
        : [],
    [data, dailyIds],
  );
  const earnings = useMemo(() => rows.map((row) => shopEarnings(row.order)), [rows]);
  const total = useMemo(() => addShopEarnings(earnings), [earnings]);
  const visible = rows.filter((row, index) =>
    matchesLedgerFilter(earnings[index]!, filter),
  );
  const lines = useMemo(() => (data ? releaseLines(data.jobs) : []), [data]);
  const months = useMemo(() => releaseMonths(lines).slice(0, 6), [lines]);
  const recent = lines.slice(0, 20);
  const outstanding = unreleasedMinor(total);

  const pending = loading && !data;

  if (!pending && (error || !data)) {
    return (
      <ErrorState
        body={error ?? "Could not load payouts."}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  const heldCount = rows.filter((r) => r.order.payoutHold).length;

  const staged = (
    <section
      className={money.read ? "gg-card flex flex-col gap-3" : "flex flex-col gap-3"}
      aria-labelledby="staged-heading"
      data-testid="staged-payouts"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-prose flex-col gap-1">
          {money.read ? (
            <h2
              id="staged-heading"
              className="text-body-lg text-text-primary m-0"
              style={{ fontFamily: "var(--font-bold)" }}
              data-testid="staged-heading"
            >
              Jobs paid in parts
            </h2>
          ) : (
            <h2 id="staged-heading" className="sr-only">
              Jobs paid in parts
            </h2>
          )}
          {money.read ? (
            <p className="text-caption text-text-muted m-0">
              GRIDGO holds the client&rsquo;s payment and releases each part of your price
              by hand, with a receipt. Each job shows its own parts.
            </p>
          ) : (
            <p className="text-body text-text-secondary m-0">
              You are paid in parts of your own price, and Operations releases each one:
              the first once you file a photo showing production has started, the next on
              the rider&rsquo;s delivery photo, and the last once the client&rsquo;s
              complaint window closes with nothing raised. Jobs accepted before 25
              September 2026 keep the four parts they were accepted under. Each job below
              lists its own.
            </p>
          )}
          {pending ? null : (
            <p className="text-caption text-text-muted m-0">
              {rows.length} job{rows.length === 1 ? "" : "s"}
              {heldCount > 0 ? ` · ${heldCount} on hold` : ""}
            </p>
          )}
        </div>
        <IconButton
          label="Refresh money"
          variant="outline"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw aria-hidden />
        </IconButton>
      </div>

      {issuesNote ? (
        <p className="text-caption text-text-secondary m-0" role="status">
          {issuesNote}
        </p>
      ) : null}

      {pending ? null : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <p className="text-overline text-text-muted m-0">Still to reach you</p>
              <p className="gg-shop-num text-h2 text-text-primary m-0">
                {formatPhp(outstanding)}
              </p>
            </div>
            <ToggleGroup
              value={[filter]}
              onValueChange={(values) => {
                const next = values[0] as LedgerFilter | undefined;
                if (next) setFilter(next);
              }}
              variant="outline"
              spacing={0}
              aria-label="Unsettled or all"
            >
              <ToggleGroupItem value="unsettled">Unsettled</ToggleGroupItem>
              <ToggleGroupItem value="released">Released</ToggleGroupItem>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {outstanding > 0 ? (
            <dl className="m-0 grid grid-cols-1 gap-3 rounded-field bg-surface-variant p-3 sm:grid-cols-2 xl:grid-cols-3">
              <Bucket
                label="Waiting on your evidence"
                amount={total.needsProofMinor}
                hint="Photograph the work and file it against the part it pays for."
              />
              <Bucket
                label="With GRIDGO"
                amount={total.awaitingReleaseMinor}
                hint="Filed and under review. Operations releases these."
              />
              {total.heldMinor > 0 ? (
                <Bucket
                  label="Held by a client report"
                  amount={total.heldMinor}
                  hint="Operations settles the report before this moves."
                />
              ) : null}
              {total.pausedMinor > 0 ? (
                <Bucket
                  label="Paused for a refund review"
                  amount={total.pausedMinor}
                  hint="Operations agrees with you what you keep. Money already released stays yours."
                />
              ) : null}
              {total.laterMinor > 0 ? (
                <Bucket
                  label="Later in the job"
                  amount={total.laterMinor}
                  hint="Not reached yet, or waiting on the rider. Nothing for you to file."
                />
              ) : null}
            </dl>
          ) : null}
          {total.lateDeductionMinor > 0 ? (
            <p className="text-caption text-text-secondary m-0">
              Taken off for late production: −{formatPhp(total.lateDeductionMinor)}.
              Already out of the figures here.
            </p>
          ) : null}
        </div>
      )}

      {pending ? (
        <SkeletonCards count={3} lines={2} label="Loading payouts" />
      ) : !rows.length ? (
        <EmptyState
          title="No payouts yet"
          body="Once a job you have accepted reaches production, its milestones appear here as you earn them."
          action={
            <Button
              variant="secondary"
              nativeButton={false}
              render={<Link href="/supplier/jobs" />}
            >
              Open job inbox
            </Button>
          }
        />
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" data-testid="staged-jobs">
          {visible.map((row) => (
            <StagedJob key={row.order.id} row={row} onOpenJob={openJob} />
          ))}
        </ul>
      )}

      {!pending && rows.length > 0 && visible.length === 0 ? (
        <EmptyState
          title="Nothing in this view"
          body="Switch to All to see every job you have been paid for."
          action={
            <Button variant="secondary" type="button" onClick={() => setFilter("all")}>
              Show all
            </Button>
          }
        />
      ) : null}
    </section>
  );

  return (
    <div className="flex flex-col gap-3">
      {verifyBanner ? (
        <VerifyNoticeCard notice={verifyBanner} testId="money-verify" />
      ) : null}
      {verifyRead && !verifyRead.verification.verified ? (
        <WaitingPayoutList waiting={verifyRead.waiting} />
      ) : null}
      {money.read ? (
        <ShopMoneyOverview
          read={money.read}
          schedule={money.schedule}
          period={period}
          onPeriod={setPeriod}
          jobs={data?.jobs ?? null}
          onOpenJob={openJob}
          staged={staged}
        />
      ) : (
        staged
      )}

      {!pending && months.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Released by month">
          <h2 className="text-overline text-text-muted m-0">What GRIDGO sent you</h2>
          <ul className="gg-card m-0 flex list-none flex-col gap-3 p-4">
            {months.map((month) => (
              <li
                key={month.key}
                className="flex flex-wrap items-baseline justify-between gap-2"
              >
                <span>
                  <span className="text-body text-text-primary">{month.label}</span>
                  <span className="text-caption text-text-muted block">
                    {month.releaseCount === 1
                      ? "1 release"
                      : `${month.releaseCount} releases`}
                  </span>
                </span>
                <span className="gg-shop-num text-body text-text-primary">
                  {formatPhp(month.totalMinor)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!pending && recent.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Recent transfers">
          <h2 className="text-overline text-text-muted m-0">Recent transfers</h2>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {recent.map((line) => (
              <li key={line.key} className="gg-card flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-body text-text-primary m-0">{line.title}</p>
                    <p className="text-caption text-text-muted m-0">
                      {line.label} · {formatDateTime(line.releasedAt)}
                      {line.reference ? ` · ref ${line.reference}` : ""}
                    </p>
                  </div>
                  <p className="gg-shop-num text-body text-text-primary m-0">
                    {formatPhp(line.amountMinor)}
                  </p>
                </div>
                {line.receiptFileId ? (
                  <EvidenceStrip
                    items={[
                      {
                        fileId: line.receiptFileId,
                        kind: "payout_receipt",
                        label: "Wallet receipt",
                        caption: line.reference,
                      },
                    ]}
                  />
                ) : null}
                <Link
                  className="text-caption text-text-primary underline"
                  href={`/supplier/jobs/${line.orderId}`}
                >
                  Open job
                </Link>
              </li>
            ))}
          </ul>
          {lines.length > recent.length ? (
            <p className="text-caption text-text-muted m-0">
              The {recent.length} most recent. Older releases stay on their own job.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/**
 * One staged job: its labels and name, then each part in the API's order
 * (name, the API's share, amount and status), never a fixed 40/35/25. The
 * figures, the hold and the full milestone list with its evidence and
 * receipts open under Details.
 */
function StagedJob({
  row,
  onOpenJob,
}: {
  row: ReturnType<typeof buildPayoutRows>[number];
  onOpenJob: (orderId: string) => void;
}) {
  const split = shopEarnings(row.order);
  const contrast = settlementContrast(row.order, split);
  const cells = stageCells(row.order);
  const payment = paymentOf(row.order);
  const reference = orderReference(row.order.id);
  return (
    <li
      className="flex flex-col gap-3 border-t border-outline-subtle py-3 first:border-t-0"
      data-testid={`staged-job-${row.order.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap gap-1">
            <OrderTypeLabel type={orderTypeOf(row.order)} />
            {payment ? <PaymentLabel payment={payment} form="short" /> : null}
          </span>
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {row.order.title}
          </p>
          <p className="text-caption text-text-muted m-0">
            {reference ? (
              <span className="gg-shop-num">{reference}</span>
            ) : (
              `Order ${row.order.id}`
            )}
            {row.earnsMinor != null ? ` · ${formatPhp(row.earnsMinor)}` : ""} · Updated{" "}
            {formatDateTime(row.order.updatedAt)}
          </p>
        </div>
        <StatusChip
          tone={row.settlement.tone}
          label={row.settlement.label}
          icon={row.settlement.icon}
        />
      </div>

      {cells.length ? (
        <ol
          className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:[grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))]"
          aria-label="Parts of your pay"
        >
          {cells.map((cell) => (
            <li
              key={cell.code}
              className="flex flex-col gap-1 rounded-field bg-surface-variant px-3 py-2"
            >
              <span className="text-caption text-text-muted">
                {cell.sharePercent != null ? `${cell.sharePercent}% · ` : ""}
                {cell.name}
              </span>
              <span
                className={`gg-shop-num text-body ${cell.superseded ? "text-text-muted line-through" : "text-text-primary"}`}
              >
                {cell.amountMinor != null ? formatPhp(cell.amountMinor) : "Not shown"}
              </span>
              <span>
                <StatusChip
                  tone={cell.status.tone}
                  label={cell.status.label}
                  icon={cell.status.icon}
                />
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      {row.holdReason ? (
        <p className="text-body text-warning m-0">On hold: {row.holdReason}</p>
      ) : null}

      <Collapsible>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/supplier/jobs/${encodeURIComponent(row.order.id)}`}
            className={buttonVariants({ variant: "secondary" })}
            onClick={(event) => {
              // Ctrl/⌘, Shift or a middle click keep the link's own new tab.
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onOpenJob(row.order.id);
            }}
          >
            Open job
          </Link>
          <CollapsibleTrigger render={<Button variant="ghost" />}>
            Details
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="mt-3 flex flex-col gap-3">
          <p className="text-body text-text-secondary m-0">{row.settlement.detail}</p>
          <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {contrast.replaced ? (
              <>
                <Figure
                  label="Agreed settlement"
                  value={formatPhp(contrast.agreedMinor)}
                />
                {contrast.originalMinor != null ? (
                  <Figure
                    label="Original price"
                    value={formatPhp(contrast.originalMinor)}
                    note="Not paid. The settlement replaced it."
                  />
                ) : null}
              </>
            ) : (
              <Figure
                label="You earn on this job"
                value={formatMoneyOrUnavailable(row.earnsMinor, formatPhp)}
              />
            )}
            <Figure
              label="Released to you"
              value={formatMoneyOrUnavailable(split.releasedMinor, formatPhp)}
            />
            <Figure label="Still to come" value={formatPhp(unreleasedMinor(split))} />
          </dl>
          <MilestoneList order={row.order} />
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-text-muted m-0">{label}</dt>
      <dd
        className="text-h3 text-text-primary m-0 mt-0.5 tabular-nums"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {value}
      </dd>
      {note ? <p className="text-caption text-text-muted m-0 mt-0.5">{note}</p> : null}
    </div>
  );
}

function Bucket({
  label,
  amount,
  hint,
}: {
  label: string;
  amount: number;
  hint: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-text-muted m-0">{label}</dt>
      <dd
        className="text-body text-text-primary m-0 mt-0.5 tabular-nums"
        style={{ fontFamily: "var(--font-medium)" }}
      >
        {formatPhp(amount)}
      </dd>
      <p className="text-caption text-text-muted m-0 mt-0.5">{hint}</p>
    </div>
  );
}
