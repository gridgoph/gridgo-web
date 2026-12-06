"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { EvidenceStrip } from "@/components/orders/EvidencePreview";
import { PayoutQrPlate } from "@/components/orders/PayoutDestination";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { MarkRiderFailedDialog, MarkRiderPaidDialog } from "@/components/rider-payouts/RiderPayoutDialogs";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonCards } from "@/components/ui/loading";
import { StatusChip } from "@/components/ui/StatusChip";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listRiderPayouts, requestRiderPayoutRun } from "@/lib/api/client";
import type { RiderPayout, RiderPayoutList, RiderPayoutStatus } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { orderReference } from "@/lib/order-reference";
import {
  deliveriesWords,
  RIDER_PAYOUT_FILTERS,
  riderFailureWords,
  riderHolderWords,
  riderNameOf,
  riderPayoutBlocker,
  riderPayoutErrorMessage,
  riderPayoutFilterOf,
  riderPayoutsUnavailable,
  riderPayoutState,
  riderPayoutTotals,
} from "@/lib/rider-payouts";
import { clockWords, manilaWhenWords, runDateWords } from "@/lib/shop-money";

const PAGE = 50;
const medium = { fontFamily: "var(--font-medium)" } as const;

type Meta = Omit<RiderPayoutList, "payouts" | "nextOffset">;
type DeskState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "failed"; message: string }
  | { kind: "ready"; payouts: RiderPayout[]; nextOffset: number | null; meta: Meta };

/**
 * Rider payouts (gridgo-api#509): the Riders tab of the daily payouts desk,
 * beside Shops. Every day at the shared payout time GRIDGO groups each
 * rider's finished deliveries into one payout. A person scans the rider's
 * payout QR, sends the money from the wallet outside GRIDGO, then marks the
 * payout paid with the reference and the receipt, or failed with a reason.
 * Nothing here sends money. Filters (`status`) and the open payout
 * (`payout`) live in the URL so an inbox notice can open them.
 */
export function RiderPayoutsDesk({ base }: { base: "/ops" | "/admin" }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const status = riderPayoutFilterOf(search.get("status"));
  const selectedId = search.get("payout");
  const testOrders = useShowTestOrders();
  const includeReviewData = testOrders.include;

  const [state, setState] = useState<DeskState>({ kind: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [runBusy, setRunBusy] = useState(false);
  const [runMessage, setRunMessage] = useState<string | null>(null);
  // How many rows are on screen, so a live refresh keeps the pages already read.
  const shown = useRef(PAGE);
  // The filter on screen: a slow answer for a filter left behind is dropped.
  const scope = `${status}:${includeReviewData ? "1" : "0"}`;
  const current = useRef(scope);
  useEffect(() => {
    current.current = scope;
  }, [scope]);

  const setParams = useCallback(
    (next: { status?: RiderPayoutStatus; payout?: string | null }) => {
      const params = new URLSearchParams(search.toString());
      if (next.status !== undefined) {
        if (next.status === "pending") params.delete("status");
        else params.set("status", next.status);
      }
      if (next.payout !== undefined) {
        if (next.payout) params.set("payout", next.payout);
        else params.delete("payout");
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, search],
  );

  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        const { payouts, nextOffset, ...meta } = await listRiderPayouts({
          status,
          limit: Math.min(100, Math.max(PAGE, shown.current)),
          ...(includeReviewData ? { includeReviewData: true } : {}),
        });
        if (current.current !== scope) return;
        setState({ kind: "ready", payouts, nextOffset, meta });
      } catch (err) {
        if (current.current !== scope) return;
        if (riderPayoutsUnavailable(err)) setState({ kind: "unavailable" });
        else setState({ kind: "failed", message: riderPayoutErrorMessage(err, "Could not load rider payouts.") });
      }
    }, [status, includeReviewData, scope]),
  );

  useEffect(() => {
    shown.current = PAGE;
    setState({ kind: "loading" });
    setMoreError(null);
    void load();
  }, [load]);
  useLiveReload(["payouts"], load);

  async function showMore() {
    if (state.kind !== "ready" || state.nextOffset === null || moreBusy) return;
    setMoreBusy(true);
    setMoreError(null);
    try {
      const page = await listRiderPayouts({
        status,
        limit: PAGE,
        offset: state.nextOffset,
        ...(includeReviewData ? { includeReviewData: true } : {}),
      });
      if (current.current !== scope) return;
      setState((prev) => {
        if (prev.kind !== "ready") return prev;
        const seen = new Set(prev.payouts.map((p) => p.id));
        const payouts = [...prev.payouts, ...page.payouts.filter((p) => !seen.has(p.id))];
        shown.current = payouts.length;
        return { ...prev, payouts, nextOffset: page.nextOffset };
      });
    } catch (err) {
      setMoreError(riderPayoutErrorMessage(err, "Could not load more payouts. Try again."));
    } finally {
      setMoreBusy(false);
    }
  }

  async function getTodaysRun() {
    if (runBusy) return;
    setRunBusy(true);
    setRunMessage(null);
    try {
      const run = await requestRiderPayoutRun();
      setRunMessage(
        run
          ? `Today's run is ready: ${run.payoutCount === 1 ? "1 payout" : `${run.payoutCount} payouts`}.`
          : "No run is due yet: it starts at the payout time.",
      );
      await load();
    } catch (err) {
      setRunMessage(riderPayoutErrorMessage(err, "Could not get today's run. Try again."));
    } finally {
      setRunBusy(false);
    }
  }

  if (state.kind === "unavailable") {
    return (
      <EmptyState
        title="Rider payouts are not on this server yet"
        body="Once GRIDGO's server offers daily rider payouts, each rider's payout, QR and deliveries show here."
      />
    );
  }

  const ready = state.kind === "ready" ? state : null;
  const selected = ready?.payouts.find((p) => p.id === selectedId) ?? null;
  const showPanel = Boolean(selectedId);
  const filter = RIDER_PAYOUT_FILTERS.find((f) => f.status === status)!;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={status} onValueChange={(value) => setParams({ status: value as RiderPayoutStatus, payout: null })}>
          <TabsList aria-label="Rider payouts to show">
            {RIDER_PAYOUT_FILTERS.map((f) => (
              <TabsTrigger key={f.status} value={f.status}>
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {testOrders.switchable ? (
          <ShowTestOrdersSwitch
            checked={testOrders.show}
            onCheckedChange={testOrders.setShow}
          />
        ) : null}
      </div>

      {notice ? (
        <p className="text-body text-text-primary m-0" role="status">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[24rem_minmax(0,1fr)] lg:gap-4">
        <section aria-label="Riders" className={`flex min-w-0 flex-col gap-2 ${showPanel ? "max-lg:hidden" : ""}`}>
          {state.kind === "loading" ? (
            <SkeletonCards count={3} label="Loading rider payouts" />
          ) : state.kind === "failed" ? (
            <ErrorState
              body={state.message}
              action={
                <Button variant="secondary" onClick={() => void load()}>
                  Try again
                </Button>
              }
            />
          ) : ready ? (
            <>
              <ScheduleCard
                meta={ready.meta}
                status={status}
                payouts={ready.payouts}
                more={ready.nextOffset !== null}
                runBusy={runBusy}
                runMessage={runMessage}
                onGetRun={() => void getTodaysRun()}
              />
              {ready.payouts.length ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {ready.payouts.map((p) => (
                    <li key={p.id}>
                      <PayoutRow
                        payout={p}
                        selected={p.id === selectedId}
                        onOpen={() => {
                          setNotice(null);
                          setParams({ payout: p.id });
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title={filter.empty.title} body={filter.empty.body} />
              )}
              {ready.nextOffset !== null ? (
                <div className="flex flex-col gap-1">
                  <Button variant="secondary" disabled={moreBusy} onClick={() => void showMore()}>
                    {moreBusy ? "Loading…" : "Show more payouts"}
                  </Button>
                  {moreError ? (
                    <p className="text-caption text-error m-0" role="alert">
                      {moreError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </section>

        <section aria-label="Rider payout" className={`min-w-0 ${showPanel ? "" : "max-lg:hidden"}`}>
          {showPanel ? (
            <Button variant="ghost" className="mb-2 lg:hidden" onClick={() => setParams({ payout: null })}>
              <ArrowLeft className="size-4" aria-hidden />
              All riders
            </Button>
          ) : null}
          {selected ? (
            <RiderPayoutPanel
              key={selected.id}
              payout={selected}
              base={base}
              onChanged={async (message) => {
                setNotice(message);
                await load();
              }}
            />
          ) : selectedId && ready ? (
            <div className="gg-card text-body text-text-secondary p-6">
              That payout is not in {filter.label}. It may have been recorded since; check the other filters.
            </div>
          ) : selectedId ? (
            <SkeletonCards count={2} label="Opening the payout" />
          ) : (
            <div className="gg-card text-body text-text-secondary p-6">
              {status === "pending"
                ? "Choose a rider to see their payout QR, the deliveries it pays for, and to mark it paid or failed."
                : "Choose a rider to see what was recorded."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

function ScheduleCard({
  meta,
  status,
  payouts,
  more,
  runBusy,
  runMessage,
  onGetRun,
}: {
  meta: Meta;
  status: RiderPayoutStatus;
  payouts: RiderPayout[];
  more: boolean;
  runBusy: boolean;
  runMessage: string | null;
  onGetRun: () => void;
}) {
  const totals = riderPayoutTotals(payouts);
  const riders = payouts.length;
  // Past today's payout time the run should exist; if GRIDGO's own run is late, a person can ask for it.
  const cutoffPassed = Boolean(meta.cutoffAt) && Date.parse(meta.cutoffAt) <= Date.now();
  const pastCutoffNoToday = cutoffPassed && !payouts.some((p) => p.date === meta.date);
  return (
    <div className="gg-card flex flex-col gap-2 p-4" data-testid="rider-run-header">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-h3 text-text-primary m-0">Rider payouts</h2>
        <span className="text-caption text-text-muted">Daily, {clockWords(meta.payoutTime)}</span>
      </div>
      {status === "pending" ? (
        <p className="text-body text-text-primary m-0 tabular-nums" style={medium}>
          {riders
            ? `${formatPhp(totals.amountMinor)} to pay ${riders} ${riders === 1 ? "rider" : "riders"} for ${deliveriesWords(totals.deliveries)}${more ? " so far" : ""}`
            : "Every rider payout is recorded."}
        </p>
      ) : null}
      <p className="text-caption text-text-secondary m-0">
        Every day at the payout time, weekends and holidays too, each rider&rsquo;s deliveries finished before it become
        one payout. Scan the rider&rsquo;s QR, send it from the wallet once, then mark it paid with the reference and the
        proof.
        {status === "pending" && totals.blocked ? ` ${totals.blocked} cannot be paid yet.` : ""}
      </p>
      <p className="text-caption text-text-secondary m-0">
        Next payout time: {meta.nextCutoffAt ? manilaWhenWords(meta.nextCutoffAt) : "not scheduled"}.
      </p>
      {status === "pending" && pastCutoffNoToday ? (
        <div className="flex flex-col gap-1 pt-1">
          <p className="text-caption text-text-secondary m-0">
            GRIDGO starts each run on its own; if today&rsquo;s is late, get it now.
          </p>
          <div>
            <Button variant="secondary" disabled={runBusy} onClick={onGetRun}>
              {runBusy ? "Checking…" : "Get today's run"}
            </Button>
          </div>
        </div>
      ) : null}
      {runMessage ? (
        <p className="text-caption text-text-secondary m-0" role="status">
          {runMessage}
        </p>
      ) : null}
    </div>
  );
}

function PayoutRow({ payout, selected, onOpen }: { payout: RiderPayout; selected: boolean; onOpen: () => void }) {
  const name = riderNameOf(payout);
  const state = riderPayoutState(payout);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      aria-label={`Open ${name}, ${formatPhp(payout.amountMinor)}`}
      className={`gg-card hover:bg-overlay-hover flex w-full flex-col gap-2 p-3 text-left ${selected ? "border-text-primary border-2" : ""}`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-body text-text-primary min-w-0 truncate" style={medium}>
          {name}
        </span>
        <span className="text-body text-text-primary shrink-0 tabular-nums" style={medium}>
          {formatPhp(payout.amountMinor)}
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <StatusChip tone={state.tone} icon={state.icon} label={state.label} />
        {payout.simulated ? <StatusChip tone="neutral" icon="flask-conical" label="Test" /> : null}
        <span className="text-caption text-text-muted">
          {deliveriesWords(payout.deliveryCount)} · {runDateWords(payout.date)}
        </span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

function RiderPayoutPanel({
  payout,
  base,
  onChanged,
}: {
  payout: RiderPayout;
  base: "/ops" | "/admin";
  onChanged: (message: string) => Promise<void>;
}) {
  const [dialog, setDialog] = useState<"paid" | "failed" | null>(null);
  const name = riderNameOf(payout);
  const state = riderPayoutState(payout);
  const blocker = riderPayoutBlocker(payout);
  const pending = payout.status === "pending";
  const done = async (message: string) => {
    setDialog(null);
    await onChanged(message);
  };

  return (
    <article className="flex flex-col gap-4" aria-labelledby="rider-payout-name">
      <section
        className={`gg-card flex flex-col gap-3 p-4 ${pending ? (blocker ? "border-warning border-2" : "border-text-primary border-2") : ""}`}
        data-testid="rider-payout-slip"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="rider-payout-name" className="text-h2 text-text-primary m-0">
            {name}
          </h2>
          <span className="flex flex-wrap gap-2">
            {payout.simulated ? <StatusChip tone="neutral" icon="flask-conical" label="Test" /> : null}
            <StatusChip tone={state.tone} icon={state.icon} label={state.label} />
          </span>
        </div>
        <div className="flex flex-col gap-0.5">
          <p className="text-h1 text-text-primary m-0 tabular-nums" data-testid="rider-payout-amount">
            {formatPhp(payout.amountMinor)}
          </p>
          <p className="text-caption text-text-secondary m-0">
            {deliveriesWords(payout.deliveryCount)} finished before {manilaWhenWords(payout.cutoffAt)}. Payout for{" "}
            {runDateWords(payout.date)}.
          </p>
        </div>

        {pending ? (
          <>
            {blocker ? (
              <p className="text-body text-text-primary m-0" role="alert">
                {blocker}
              </p>
            ) : (
              <p className="text-body text-text-primary m-0">
                Send this amount once from the wallet, then mark it paid with the reference and the proof.
              </p>
            )}
            <Destination payout={payout} name={name} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={Boolean(blocker)} onClick={() => setDialog("paid")}>
                Mark as paid
              </Button>
              <Button variant="danger" onClick={() => setDialog("failed")}>
                Mark failed
              </Button>
            </div>
          </>
        ) : payout.status === "paid" ? (
          <>
            <dl className="m-0 grid grid-cols-2 gap-3">
              <Fact label="Paid" value={manilaWhenWords(payout.paidAt)} />
              <Fact label="Reference" value={payout.reference ?? "—"} />
            </dl>
            {payout.payoutAccount?.accountName ? (
              <p className="text-caption text-text-secondary m-0">Sent to {payout.payoutAccount.accountName}.</p>
            ) : null}
            {payout.receiptFileId ? (
              <EvidenceStrip
                items={[
                  {
                    fileId: payout.receiptFileId,
                    kind: "payout_receipt" as const,
                    label: "Proof of transfer",
                    caption: payout.reference ?? null,
                  },
                ]}
              />
            ) : null}
          </>
        ) : (
          <>
            <dl className="m-0 grid grid-cols-2 gap-3">
              <Fact label="Failed" value={manilaWhenWords(payout.failedAt)} />
              <Fact label="Rider was told" value={payout.failureMessage ?? "—"} />
            </dl>
            <p className="text-body text-text-primary m-0">{riderFailureWords(payout)}</p>
            <p className="text-caption text-text-secondary m-0">
              These deliveries stay to be paid and join the next day&rsquo;s run, once the rider has a usable payout QR.
            </p>
          </>
        )}
      </section>

      <section className="gg-card flex flex-col p-4" aria-labelledby="rider-payout-orders">
        <h3 id="rider-payout-orders" className="text-h3 text-text-primary m-0 pb-2">
          Deliveries in this payout
        </h3>
        <ul className="m-0 flex list-none flex-col p-0" aria-label="What this pays for">
          {payout.orders.map((o) => (
            <li
              key={o.orderId}
              className="border-outline-subtle flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t py-2 first:border-t-0"
            >
              <span className="flex min-w-0 flex-col">
                <Link
                  href={`${base}/orders/${encodeURIComponent(o.orderId)}`}
                  className="text-body text-text-primary underline underline-offset-2"
                >
                  Order {orderReference(o.orderId) ?? o.orderId}
                </Link>
                <span className="text-caption text-text-muted">Delivered {manilaWhenWords(o.completedAt)}</span>
              </span>
              <span className="flex flex-wrap items-center justify-end gap-2">
                {o.onHold ? <StatusChip tone="warning" icon="ban" label="On hold" /> : null}
                {o.commissionFree ? <StatusChip tone="neutral" icon="award" label="Commission-free" /> : null}
                <span className="text-body text-text-primary tabular-nums">{formatPhp(o.amountMinor)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {pending ? (
        <>
          <MarkRiderPaidDialog
            open={dialog === "paid"}
            payout={payout}
            riderName={name}
            onClose={() => setDialog(null)}
            onRecorded={done}
          />
          <MarkRiderFailedDialog
            open={dialog === "failed"}
            payout={payout}
            riderName={name}
            onClose={() => setDialog(null)}
            onRecorded={done}
          />
        </>
      ) : null}
    </article>
  );
}

/** The rider's payout QR frozen into this payout, drawn as the shop slip draws it: the plate to scan and the name to check. */
function Destination({ payout, name }: { payout: RiderPayout; name: string }) {
  const account = payout.payoutAccount;
  const holder = riderHolderWords(account?.holder);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="w-full max-w-56 shrink-0">
        <PayoutQrPlate fileId={account?.qr?.fileId} alt={`${name}'s payout QR`} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-caption text-text-muted m-0">Account name</p>
        <p className="text-body text-text-primary m-0 break-words" style={medium}>
          {account?.accountName?.trim() || "No payout QR on file"}
        </p>
        {holder ? <p className="text-caption text-text-secondary m-0">{holder}</p> : null}
        <p className="text-caption text-text-muted m-0 mt-1">
          Frozen when the payout was prepared. Scan it, check that the wallet shows this name, then send.
        </p>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-caption text-text-muted">{label}</dt>
      <dd className="text-body text-text-primary m-0 break-words tabular-nums" style={medium}>
        {value}
      </dd>
    </div>
  );
}
