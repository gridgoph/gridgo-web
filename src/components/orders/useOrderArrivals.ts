"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  operationsAction,
  type OperationsAction,
  type QueueContext,
} from "@/app/ops/_lib/pipeline";
import type { Order } from "@/lib/api/types";

type Arrivals = Map<string, OperationsAction>;

function restore(key: string | undefined): Arrivals {
  try {
    return key ? new Map(JSON.parse(sessionStorage.getItem(key) ?? "[]")) : new Map();
  } catch {
    return new Map();
  }
}

/**
 * Compare successful order reads, never the visible page, search results or
 * clock-driven dispatch offers. A proof or a file becoming ready is news even
 * when the order was already listed. Keep only unopened ids and their action
 * across workspace visits in this tab, scoped to the signed-in account.
 */
export function useOrderArrivals(
  orders: Order[] | null,
  {
    accountId,
    includeReviewData = false,
    dispatchable,
  }: {
    accountId?: string;
    includeReviewData?: boolean;
    dispatchable?: QueueContext["dispatchable"];
  } = {},
) {
  const key = accountId && `gridgo:order-arrivals:${accountId}`;
  const previous = useRef<{ actions: Arrivals; includeReviewData: boolean } | null>(null);
  const [unopened, setUnopened] = useState(() => restore(key));
  const unopenedRef = useRef(unopened);
  const [announcement, setAnnouncement] = useState("");

  // Open and Review may navigate away before a passive effect runs.
  const save = useCallback(
    (next: Arrivals) => {
      unopenedRef.current = next;
      setUnopened(next);
      if (!key) return;
      try {
        if (next.size) sessionStorage.setItem(key, JSON.stringify([...next]));
        else sessionStorage.removeItem(key);
      } catch {
        // Private browsing can disable storage. The open queue still works.
      }
    },
    [key],
  );

  // Use the queue's own offer rules, including its exception for test orders.
  // Keep held ids in the comparison baseline so reopening isn't an arrival.
  const held = useMemo(() => {
    const ids = new Set<string>();
    if (dispatchable) {
      for (const order of orders ?? []) {
        if (
          order.state === "ready_for_dispatch" &&
          !operationsAction(order, { dispatchable })
        ) {
          ids.add(order.id);
        }
      }
    }
    return ids;
  }, [orders, dispatchable]);

  useEffect(() => {
    if (!orders) return;
    const before = previous.current;
    const actions: Arrivals = new Map();
    const arrived: Order[] = [];
    for (const order of orders) {
      const action = operationsAction(order);
      if (!action) continue;
      actions.set(order.id, action);
      if (!before || before.actions.get(order.id) === action || held.has(order.id))
        continue;
      // Enabling Show test orders reveals an existing backlog.
      if (order.reviewData && !before.includeReviewData) continue;
      arrived.push(order);
    }
    previous.current = { actions, includeReviewData };

    // Map iteration preserves arrival order across unrelated refreshes.
    arrived.sort((a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || ""));
    const next = new Map(unopenedRef.current);
    for (const [id, action] of next) {
      if (actions.get(id) !== action || held.has(id)) next.delete(id);
    }
    for (const order of arrived) next.set(order.id, actions.get(order.id)!);
    if (arrived.length || next.size !== unopenedRef.current.size) save(next);
    if (arrived.length) {
      const first = arrived[0];
      const label = first.state === "needs_qa" ? "New file to check" : "New order";
      setAnnouncement(
        arrived.length === 1
          ? `${label}: ${first.title || "An order"}.`
          : `${arrived.length} new orders need action.`,
      );
    } else {
      setAnnouncement("");
    }
  }, [orders, includeReviewData, held, save]);

  const opened = useCallback(
    (id: string) => {
      if (!unopenedRef.current.has(id)) return;
      const next = new Map(unopenedRef.current);
      next.delete(id);
      save(next);
    },
    [save],
  );

  // Filter before paint as well, including on restoration from session storage.
  const fresh = useMemo(() => {
    if (!held.size || !unopened.size) return unopened;
    return new Map([...unopened].filter(([id]) => !held.has(id)));
  }, [unopened, held]);

  return { fresh, opened, announcement };
}

export type OrderArrivals = ReturnType<typeof useOrderArrivals>;

/** Unopened arrivals newest first. Keep the existing wait order for the rest. */
export function arrivalsFirst<T>(
  rows: T[],
  fresh: Arrivals,
  idOf: (row: T) => string,
): T[] {
  if (!fresh.size) return rows;
  const rank = new Map([...fresh.keys()].map((id, index) => [id, index + 1]));
  return [...rows].sort((a, b) => (rank.get(idOf(b)) ?? 0) - (rank.get(idOf(a)) ?? 0));
}
