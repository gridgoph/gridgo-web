"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { needsDecisionCount } from "@/app/admin/_lib/tracker";
import { waitingOnOperationsCount, type QueueContext } from "@/app/ops/_lib/pipeline";
import { useQueueContext } from "@/lib/live/useQueueContext";
import { useShowTestOrders } from "@/components/orders/TestOrders";
import { isAwaitingSignupReview } from "@/components/approvals/signup-queue";
import {
  getShopMoneyDesk,
  getTracker,
  getWorkspaceRole,
  listApprovalCases,
  listCatalogReviews,
  listClaims,
  listClientShopChats,
  listColourPriceChecks,
  listEscalations,
  listIssueReports,
  listJobs,
  listOrders,
  listProductTypeRequests,
  listRefunds,
  listRescheduleRequests,
  listShopFailures,
  listUsers,
  listRiders,
  listPrivacyRequests,
  isApiError,
} from "@/lib/api/client";
import { claimBlocksPayout } from "@/lib/api/constraints";
import {
  normalizeProductTypeRequests,
  normalizeReviewPage,
  reviewableCount,
} from "@/lib/listing-review";
import { listCashTopups } from "@/lib/api/cash";
import { listEarlyAccess } from "@/lib/api/early-access";
import { waitingTopups } from "@/lib/cash";
import { useTeam } from "@/components/shop-messages/TeamProvider";
import { shopChatsUnread } from "@/lib/api/shop-chats";
import { listSupportChatThreads } from "@/lib/api/support-chat";
import type { InvalidateResource, Order } from "@/lib/api/types";
import { useLegalInboxReload } from "@/lib/live/useLegalInboxReload";
import { useLiveOptional } from "@/lib/live/LiveProvider";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import type { NavCountKey } from "@/lib/nav";
import type { NavCounts } from "@/lib/nav-counts";
import { refundNeedsStaff } from "@/lib/refunds";
import { ridersWaitingCount } from "@/lib/rider-review";
import { finishedReviewWaitingCount } from "@/lib/shop-handover";
import { shopMoneyNeedsAction } from "@/lib/shop-money";
import { buildNeedsOperations } from "@/lib/shop-changes";
import { useKnocks } from "@/app/supplier/_components/knocks/useKnocks";
import { clientOnTheWay } from "@/lib/express-shop";
import { needsSupplierAction } from "@/lib/supplier-actions";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { readColourPriceChecks } from "@/lib/colour-pricing";
import { listQuoteRequests } from "@/lib/api/quote-requests";
import { listStaffProductSetupRequests } from "@/lib/api/product-templates";
import { normalizeSetupRequests } from "@/lib/product-templates";
import { quotesWaitingOnOperations } from "@/lib/quote-requests";

type CountSource = {
  /** Live-stream resources that make this count stale. */
  resources: readonly InvalidateResource[];
  /**
   * No stream resource covers this list, so it is re-read when the person
   * moves between pages (reading a chat thread, say, and walking away).
   */
  refreshOnNavigate?: boolean;
  /** Re-read when a staff inbox notice of this kind arrives. */
  inboxPrefix?: "privacy." | "colour_price_check" | "ops_quote_";
  load: () => Promise<number>;
};

/**
 * Counts reduced from the orders list. A rail showing several of them reads
 * the list once and reduces it for each.
 */
const ORDER_COUNTS = {
  // The queue's own count, with the queue's context: a dispatch the API does
  // not offer yet is not counted until it does.
  "orders-waiting": {
    resources: ["orders"],
    reduce: waitingOnOperationsCount,
    hours: true,
  },
  // The Finished work desk's Waiting tab.
  "finished-work-waiting": {
    resources: ["orders", "jobs"],
    reduce: finishedReviewWaitingCount,
    hours: false,
  },
} satisfies Record<
  string,
  {
    resources: readonly InvalidateResource[];
    reduce: (orders: Order[], context: QueueContext) => number;
    /** Also read the queue context (hours, dispatch offers, the clock). */
    hours: boolean;
  }
>;

type OrderCountKey = keyof typeof ORDER_COUNTS;

function isOrderCount(source: NavCountKey): source is OrderCountKey {
  return source in ORDER_COUNTS;
}

/**
 * Every count is an existing list read the page itself already makes, reduced
 * the same way the page reduces it. No endpoint exists only for the rail.
 */
const NAV_COUNT_SOURCES: Record<Exclude<NavCountKey, OrderCountKey>, CountSource> = {
  "signups-waiting": {
    resources: ["approvals"],
    load: async () => {
      const [suppliers, riders, business] = await Promise.all([
        listUsers("supplier"),
        listRiders(),
        listApprovalCases({ kind: "business_client", status: "pending" }),
      ]);
      // Riders count only once their documents wait for review (gridgo-web#380).
      return (
        suppliers.filter(isAwaitingSignupReview).length +
        riders.users.filter((rider) => isAwaitingSignupReview({ ...rider, role: "rider" })).length +
        business.approvalCases.length
      );
    },
  },
  "escalations-open": {
    resources: ["escalations"],
    load: async () => (await listEscalations({ status: "open" })).length,
  },
  // Open claims and live payout holds are the two states with a decision left
  // on the Claims page (hold / release); released claims are history.
  "claims-open": {
    resources: ["claims"],
    load: async () =>
      (await listClaims()).filter(
        (claim) => claim.status === "open" || claimBlocksPayout(claim.status),
      ).length,
  },
  "chat-unread": {
    resources: ["chat"],
    // Opening a thread marks it read in this tab without a ping, so the badge
    // also refreshes when the person leaves the page.
    refreshOnNavigate: true,
    load: async () =>
      (await listSupportChatThreads()).reduce(
        (total, thread) => total + Math.max(0, thread.unreadCount ?? 0),
        0,
      ),
  },
  // The shop's unread client messages, GRIDGO's own total over its inbox.
  "shop-chats-unread": {
    resources: ["chat", "jobs"],
    // Reading a chat marks it read without a ping.
    refreshOnNavigate: true,
    load: shopChatsUnread,
  },
  // Unread order-conversation messages, over the newest 100 conversations:
  // past that the badge is a floor and the desk has the rest.
  "order-chats-unread": {
    resources: ["chat"],
    // Reading a thread marks it read without a ping, like support chat.
    refreshOnNavigate: true,
    load: async () =>
      (await listClientShopChats({ limit: 100 })).threads.reduce(
        (total, thread) => total + Math.max(0, thread.unread ?? 0),
        0,
      ),
  },
  "issue-reports-new": {
    resources: ["issue-reports"],
    refreshOnNavigate: true,
    load: async () => (await listIssueReports("new")).counts.new ?? 0,
  },
  // The Dropouts & delays page's "Needs Operations" list, from the same two
  // reads. An API without deadline requests answers 404: count recoveries only.
  "shop-changes-needs-ops": {
    resources: ["orders", "jobs"],
    load: async () => {
      const [events, requests] = await Promise.all([
        listShopFailures(),
        listRescheduleRequests().then(
          (queue) => queue.requests,
          (err) => {
            if (isApiError(err) && err.status === 404) return [];
            throw err;
          },
        ),
      ]);
      return buildNeedsOperations(events, requests).length;
    },
  },
  "jobs-need-action": {
    resources: ["jobs"],
    load: async () =>
      (await listJobs()).filter((job) => needsSupplierAction(job) || clientOnTheWay(job)).length,
  },
  // Refund events invalidate orders, payouts and claims; any of them may move
  // a request. A late case counts only on Super Admin's rail, who decides it.
  "refunds-waiting": {
    resources: ["orders", "payouts", "claims"],
    load: async () => {
      const role = getWorkspaceRole() ?? "ops_admin";
      return (await listRefunds()).filter((refund) => refundNeedsStaff(refund, role))
        .length;
    },
  },
  // The Listing reviews desk's Waiting tab: listings plus product-type
  // requests, one page of each: past 50 the badge is a floor and the desk
  // has the exact figure.
  "listing-reviews-waiting": {
    resources: ["catalog"],
    load: async () => {
      const [listings, requests] = await Promise.all([
        listCatalogReviews("pending").then(normalizeReviewPage),
        listProductTypeRequests("pending").then(normalizeProductTypeRequests),
      ]);
      // A listing the shop has not finished cannot be decided, so it is not counted.
      return reviewableCount(listings.entries) + requests.requests.length;
    },
  },
  // Template and setup requests waiting on the GRIDGO team (last 100). An API
  // without templates answers 404, and the rail simply shows no count. Every
  // template notice also invalidates "catalog".
  "product-setup-waiting": {
    resources: ["catalog"],
    refreshOnNavigate: true,
    load: async () =>
      normalizeSetupRequests(await listStaffProductSetupRequests("pending")).length,
  },
  // Draft cart pages in a colour tier their shop left blank (up to 100). No
  // stream covers carts for staff, so the count is re-read on each page move,
  // when an analysis files a price-check notice, and when listings change.
  "colour-price-checks-waiting": {
    resources: ["catalog"],
    refreshOnNavigate: true,
    inboxPrefix: "colour_price_check",
    load: async () => readColourPriceChecks(await listColourPriceChecks()).length,
  },
  // The Quotes desk's new briefs and ones with replies not yet published
  // (newest 200 open requests). No stream resource covers quote requests, so
  // it is re-read on each page move and when an `ops_quote_*` notice arrives.
  "quotes-waiting": {
    resources: [],
    refreshOnNavigate: true,
    inboxPrefix: "ops_quote_",
    load: async () => quotesWaitingOnOperations(await listQuoteRequests("open")),
  },
    // New and in-progress privacy requests, one page of each (100): past that
  // the badge is a floor and the queue has the rest. The API's live stream
  // carries no privacy resource, so it is re-read on each page move and when
  // a privacy inbox notice arrives.
  "privacy-requests-open": {
    resources: [],
    refreshOnNavigate: true,
    inboxPrefix: "privacy.",
    load: async () => {
      const [waiting, working] = await Promise.all([
        listPrivacyRequests("pending"),
        listPrivacyRequests("in_progress"),
      ]);
      return waiting.requests.length + working.requests.length;
    },
  },
  // GitHub is the source, so no stream covers it. The API caches its GitHub
  // read for 60 s, so re-reading on each page move stays cheap.
  "tracker-needs-decision": {
    resources: [],
    refreshOnNavigate: true,
    load: async () => needsDecisionCount((await getTracker()).items),
  },
  // Submitted riders under review; one page (50) is plenty for a hint.
  "rider-reviews-waiting": {
    resources: ["approvals"],
    // Only riders whose documents wait on Operations; never riders who still
    // owe documents (gridgo-web#380).
    load: async () => {
      const riders = await listRiders();
      return ridersWaitingCount(riders.users, riders.documentStatusCounts);
    },
  },
  // One row is enough: the counts come with every page.
  "early-access-waiting": {
    resources: ["early-access"],
    load: async () => (await listEarlyAccess({ status: "pending", limit: 1 })).counts.pending,
  },
  // The desk's own list; shop money writes ping `payouts`.
  "shop-money-open": {
    resources: ["payouts"],
    load: async () => shopMoneyNeedsAction(await getShopMoneyDesk()),
  },
  // Top-up notices carry no order, so the inbox ping is the signal.
  "cash-topups-waiting": {
    resources: ["notifications"],
    load: async () => waitingTopups(await listCashTopups()),
  },
};

const NavCountsContext = createContext<NavCounts>({});

/** The rail's counts. Empty outside `NavCountsProvider`. */
export function useNavCounts(): NavCounts {
  const counts = useContext(NavCountsContext);
  const unread = useTeam()?.data?.unreadCount;
  return {
    ...counts,
    ...(unread != null && { "shop-chats-unread": unread }),
  };
}

/**
 * One reader per count. A failed read keeps the last good number: the badge
 * is a hint, and each page owns its own error copy.
 */
/**
 * The supplier rail's "needs action" badge. An answer hour that runs out on
 * this screen drops the count immediately; it does not wait for a live event.
 * A window that pauses across closed hours waits until its deadline.
 */
const NO_JOBS: Order[] = [];

function JobsActionCount({
  onCount,
}: {
  onCount: (source: NavCountKey, count: number) => void;
}) {
  const [jobs, setJobs] = useState<Order[] | null>(null);
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        setJobs(await listJobs());
      } catch {
        /* Keep the last good list, and the count derived from it. */
      }
    }, []),
  );
  useLiveReload(["jobs"], load);
  useEffect(() => {
    void load();
  }, [load]);
  const now = useAcceptDeadlines(jobs ?? NO_JOBS);
  // A client on the way to the counter is a hand-over to do, and a waiting
  // Night knock is a job to answer: Today counts both, so the badge does too.
  const knocks = useKnocks();
  const jobCount = jobs?.filter((job) => needsSupplierAction(job, now) || clientOnTheWay(job)).length;
  const count = jobCount == null ? undefined : jobCount + knocks.waiting.length;
  useEffect(() => {
    if (count == null) return;
    onCount("jobs-need-action", count);
  }, [count, onCount]);
  return null;
}

function NavCountSource({
  source,
  pathname,
  onCount,
}: {
  source: Exclude<NavCountKey, OrderCountKey>;
  pathname: string;
  onCount: (source: NavCountKey, count: number) => void;
}) {
  const { resources, refreshOnNavigate, inboxPrefix, load: read } = NAV_COUNT_SOURCES[source];
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        onCount(source, await read());
      } catch {
        /* Keep the last good count. */
      }
    }, [onCount, read, source]),
  );

  useLiveReload(resources, load);
  useLegalInboxReload(inboxPrefix ?? null, load);

  const navigateKey = refreshOnNavigate ? pathname : null;
  useEffect(() => {
    void load();
  }, [load, navigateKey]);

  return null;
}

/** One orders read for every orders count this rail shows. */
function OrderCountsSource({
  sources,
  onCount,
}: {
  sources: readonly OrderCountKey[];
  onCount: (source: NavCountKey, count: number) => void;
}) {
  const key = sources.join(",");
  const resources = useMemo(
    () => [...new Set(sources.flatMap((source) => ORDER_COUNTS[source].resources))],
    // `key` stands for the list's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const keys = useMemo(() => key.split(",") as OrderCountKey[], [key]);
  // The queue's own context and minute clock, shared with the orders page.
  // A minute passing recomputes from these orders; it never refetches them.
  const context = useQueueContext(keys.some((source) => ORDER_COUNTS[source].hours));
  const [orders, setOrders] = useState<Order[] | null>(null);
  // The same "Show test orders" scope as the queue, so the counts agree.
  const includeReviewData = useShowTestOrders().include;
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        setOrders(await listOrders({ includeReviewData }));
      } catch {
        /* Keep the last good counts. */
      }
    }, [includeReviewData]),
  );

  useEffect(() => {
    if (!orders) return;
    for (const source of keys) {
      onCount(source, ORDER_COUNTS[source].reduce(orders, context));
    }
  }, [orders, context, keys, onCount]);

  useLiveReload(resources, load);
  useEffect(() => {
    void load();
  }, [load]);

  return null;
}

/**
 * Reads each count once for the whole rail, and only the counts this rail
 * actually shows: a supplier rail never asks for the orders list, and a
 * folded group and its open rows never read the same list twice.
 */
export function NavCountsProvider({
  sources,
  pathname,
  children,
}: {
  sources: readonly NavCountKey[];
  pathname: string;
  children: ReactNode;
}) {
  const [counts, setCounts] = useState<NavCounts>({});
  const orderSources = sources.filter(isOrderCount);
  // The page and order counts load immediately. Secondary badges would
  // otherwise queue ahead of the stream and all repeat when it connects.
  const starting = useLiveOptional()?.starting;
  const onCount = useCallback((source: NavCountKey, count: number) => {
    setCounts((prev) => (prev[source] === count ? prev : { ...prev, [source]: count }));
  }, []);

  return (
    <NavCountsContext.Provider value={counts}>
      {orderSources.length ? (
        <OrderCountsSource sources={orderSources} onCount={onCount} />
      ) : null}
      {sources.map((source) =>
        isOrderCount(source) ? null : source === "jobs-need-action" ? (
          <JobsActionCount key={source} onCount={onCount} />
        ) : !starting ? (
          <NavCountSource key={source} source={source} pathname={pathname} onCount={onCount} />
        ) : null,
      )}
      {children}
    </NavCountsContext.Provider>
  );
}
