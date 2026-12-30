"use client";

import { useSetupRequests, useSetupScope } from "@/components/shop-setup/useSetupScope";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { ShopSetupBanner, ShopSetupCheck, useRequestHeading } from "@/components/shop-setup/ShopSetupBanner";
import { PhoneAppInvite } from "@/components/pwa/PhoneApp";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { ExpressDonePanel } from "@/app/supplier/_components/express/ExpressDonePanel";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";
import { KnockCards } from "@/app/supplier/_components/knocks/KnockCards";
import { useKnocks } from "@/app/supplier/_components/knocks/useKnocks";
import { DoThisFirst } from "@/app/supplier/_components/today/DoThisFirst";
import { MiniBoard } from "@/app/supplier/_components/today/MiniBoard";
import { SoundSwitch } from "@/app/supplier/_components/today/SoundSwitch";
import { TodayMoneyCard } from "@/app/supplier/_components/today/TodayMoneyCard";
import { TodayTeamCard } from "@/app/supplier/_components/today/TodayTeamCard";
import { nextSetupStep, shopIsReady } from "@/app/supplier/_lib/home-next";
import { doThisFirst, earnedToday, greeting, todoCount } from "@/app/supplier/_lib/today";
import {
  ApiError,
  getMyShopMoney,
  getShopMoneySchedule,
  getSupplierReadiness,
  listJobs,
} from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useShopAccess } from "@/lib/auth/shop-access";
import { todoTitle } from "@/lib/express-shop";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { boardColumns } from "@/lib/shop-board";
import { boardSummary } from "@/lib/shop-board-ticket";
import type { ShopMoneyRead, ShopMoneySchedule } from "@/lib/supplier-money";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { useSupplierDesktop } from "@/lib/useSupplierDesktop";
import { VerifyNoticeCard } from "@/components/shop-verification/VerifyNoticeCard";
import { useShopVerification } from "@/components/shop-verification/useShopVerification";
import { missingPapers, todoVerifyNotice } from "@/lib/shop-verification";

function TodayTitle({ count }: { count: number }) {
  return useRequestHeading() ?? todoTitle(count);
}

/**
 * Today (gridgoph/gridgo-web#327, rebuilt as one screen in the shop redesign,
 * plan PR 9): the one thing to do first, a small board of every job, the
 * Owner's money, the team and the sound switch.
 *
 * From 1024 px wide the page never scrolls: it is exactly the window's height
 * under the header (`5.5rem`: the shop header's 4rem plus the main column's
 * padding), and each lane, and the right column, scroll on their own. Below
 * 1024 px the cards stack and the page scrolls.
 *
 * Staff and Managers never see money: no money card, no "You get" on the
 * yellow card, and the API strips the shop's price from their jobs too.
 */
export default function SupplierTodayPage() {
  // Never reuse a previous account's jobs, errors or pending retries.
  const { key } = useSetupScope(true);
  return <Today key={key} />;
}

function Today() {
  const { user } = useAuth();
  const ownerShop = usePreviewOwnerShop();
  const preview = !!ownerShop;
  const request = useSetupRequests(ownerShop ?? undefined);
  const knocks = useKnocks(undefined, preview ? request : undefined);
  const { staff: teamMember, worker } = useShopAccess();
  const staff = teamMember || !!worker;
  const [jobs, setJobs] = useState<Order[] | null>(null);
  const [readiness, setReadiness] = useState<unknown>(null);
  const [money, setMoney] = useState<ShopMoneyRead | null>(null);
  const [schedule, setSchedule] = useState<ShopMoneySchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState<Order | null>(null);
  const desktop = useSupplierDesktop();
  // The Owner's verification note (gridgo-api#411); nothing for Staff or a verified shop.
  const { state: verification } = useShopVerification();
  const verifyNotice =
    verification.kind === "ready"
      ? todoVerifyNotice(verification.read.verification, missingPapers(verification.read.files))
      : null;
  const verifyCard = verifyNotice ? (
    <VerifyNoticeCard notice={verifyNotice} testId="todo-verify" />
  ) : null;

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      try {
        const [nextJobs, nextReadiness] = await Promise.allSettled([
          listJobs(...request()),
          // Readiness is the Owner's (Staff are refused it).
          staff ? Promise.resolve(null) : getSupplierReadiness(),
        ]);
        if (nextReadiness.status === "fulfilled") setReadiness(nextReadiness.value);
        if (nextJobs.status === "rejected") throw nextJobs.reason;
        setJobs(nextJobs.value);
        setError(null);
      } catch (err) {
        setError(
          err instanceof ApiError && err.status === 403
            ? "Today is only for shop accounts."
            : "Could not load your jobs. Check this PC's connection and try again.",
        );
      } finally {
        setLoading(false);
      }
    }, [staff, request]),
  );

  // The Owner's money: never asked for by Staff or a Manager. A refusal, an
  // older API or a failed read leaves the card on today's earned figure.
  const loadMoney = useSerializedLoad(
    useCallback(async () => {
      if (staff) {
        setMoney(null);
        return;
      }
      const [nextMoney, nextSchedule] = await Promise.allSettled([
        getMyShopMoney("week"),
        getShopMoneySchedule(),
      ]);
      if (nextMoney.status === "fulfilled") setMoney(nextMoney.value);
      if (nextSchedule.status === "fulfilled") setSchedule(nextSchedule.value);
    }, [staff]),
  );

  useLiveReload("jobs", load);
  useLiveReload(["payouts", "settings"], loadMoney);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void loadMoney();
  }, [loadMoney]);

  const rows = useMemo(() => jobs ?? [], [jobs]);
  // Wakes when the soonest answer window runs out: the ticket leaves New, and
  // a reload brings what GRIDGO did with it.
  const now = useAcceptDeadlines(rows);
  const woke = useRef(true);
  useEffect(() => {
    if (woke.current) {
      woke.current = false;
      return;
    }
    void load();
  }, [now, load]);

  const columns = useMemo(() => boardColumns(rows, now), [rows, now]);
  const summary = useMemo(() => boardSummary(columns, now), [columns, now]);
  const first = useMemo(() => doThisFirst(columns), [columns]);
  const earned = useMemo(() => earnedToday(rows, now), [rows, now]);
  const setup = staff || shopIsReady(readiness) ? null : nextSetupStep(readiness);

  const drawer = useTicketDrawer();
  const openTicket = useCallback(
    (orderId: string) => drawer.openTicket(orderId, { onChange: () => void load() }),
    [drawer, load],
  );

  const replace = useCallback(
    (id: string, next: Order | null) => {
      setJobs((current) => {
        if (!current) return current;
        if (!next) return current.filter((job) => job.id !== id);
        return current.map((job) => (job.id === id ? next : job));
      });
      void load();
    },
    [load],
  );

  function refreshQueues() {
    void load();
    void knocks.reload();
  }

  if (error && !jobs) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={preview ? refreshQueues : () => void load()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (loading && !jobs) return <LoadingBlock label="Loading today's jobs" />;

  // The reminder can take the quiet card's place, never a job or a knock.
  const empty = !first && !knocks.waiting.length;
  const quiet = empty && !knocks.loading && !knocks.error && !error &&
    !columns.some((lane) => lane.id === "new" && lane.tickets.length);
  // A successful checklist may arrive before either inbox. Until both
  // confirm, withhold the all-clear.
  const queue = !preview || !empty ? undefined
    : loading || knocks.loading || knocks.refreshing ? "checking"
    : error && knocks.error ? "Jobs and Knocks"
    : error ? "Jobs"
    : knocks.error ? "Knocks"
    : undefined;
  const actionCount = todoCount(columns, summary.needYou) + knocks.waiting.length;
  const firstCard = first || !knocks.waiting.length ? (
    <DoThisFirst
      ticket={first}
      showMoney={!staff}
      shortcuts={drawer.openId === null}
      now={now}
      onOpen={openTicket}
      onChanged={replace}
      onHandedOver={(handed) => {
        setDone(handed);
        replace(handed.id, handed);
      }}
    />
  ) : null;

  return (
    <div
      className="flex flex-col gap-3 lg:h-[calc(100dvh-5.5rem)] lg:min-h-0 lg:overflow-hidden"
      data-testid="today"
    >
      <ShopSetupCheck enabled={quiet} queue={queue}>
        <div className="flex shrink-0 flex-wrap items-end gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-col">
            <p className="text-caption text-text-muted m-0">{greeting(now, worker?.name ?? user?.name)}</p>
            <h2 className="text-h2 text-text-primary m-0">
              <TodayTitle count={actionCount} />
            </h2>
          </div>
          {setup ? (
            <Link
              href={setup.href}
              className="text-body text-text-primary flex min-h-11 items-center underline underline-offset-2 md:ml-auto"
              data-testid="today-setup"
            >
              {setup.message}
            </Link>
          ) : null}
        </div>

        {error && !queue ? (
          <p role="alert" className="text-body text-text-secondary m-0 shrink-0">
            Could not refresh. What you see is from the last load.{" "}
            <Button variant="link" className="px-0" onClick={() => void load()}>
              Try again
            </Button>
          </p>
        ) : null}

        {desktop ? null : verifyCard}

        <div className="flex flex-col gap-3 lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,19rem)]">
          <div className="flex min-h-0 flex-col gap-3">
            {quiet || queue ? (
              <ShopSetupBanner onRefresh={refreshQueues}>
                {firstCard}
              </ShopSetupBanner>
            ) : firstCard}
            {!queue && <KnockCards read={knocks} compact first={!first} />}
            <MiniBoard columns={columns} now={now} onOpen={openTicket} className="lg:flex-1" />
          </div>

          <aside
            aria-label="Money, team and sound"
            className="relative flex min-h-0 flex-col gap-3 lg:overflow-y-auto"
          >
            {desktop ? verifyCard : null}
            {staff ? null : (
              <TodayMoneyCard
                read={money}
                schedule={schedule}
                jobs={rows}
                columns={columns}
                earnedToday={earned}
              />
            )}
            <TodayTeamCard />
            {/* The team card sizes to what it says; the switch sits at the bottom. */}
            <SoundSwitch className="lg:mt-auto" />
          </aside>
        </div>
      </ShopSetupCheck>

      {/* The phone app invite fits a phone's scrolling page, not the one-screen desk. */}
      <div className="lg:hidden">
        <PhoneAppInvite />
      </div>

      <ExpressDonePanel
        order={done}
        open={done !== null}
        showMoney={!staff}
        onClose={() => setDone(null)}
      />
    </div>
  );
}
