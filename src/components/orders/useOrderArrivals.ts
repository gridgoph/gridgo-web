"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { operationsAction, type OperationsAction } from "@/app/ops/_lib/pipeline";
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
  }: { accountId?: string; includeReviewData?: boolean } = {},
) {
  const key = accountId && `gridgo:order-arrivals:${accountId}`;
  const previous = useRef<{ actions: Arrivals; includeReviewData: boolean } | null>(null);
  const [fresh, setFresh] = useState(() => restore(key));
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (!orders) return;
    const before = previous.current;
    const actions: Arrivals = new Map();
    const arrived: Order[] = [];
    for (const order of orders) {
      const action = operationsAction(order);
      if (!action) continue;
      actions.set(order.id, action);
      if (!before || before.actions.get(order.id) === action) continue;
      // Enabling Show test orders reveals an existing backlog.
      if (order.reviewData && !before.includeReviewData) continue;
      arrived.push(order);
    }
    previous.current = { actions, includeReviewData };

    // Map iteration preserves arrival order across unrelated refreshes.
    arrived.sort((a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || ""));
    setFresh((current) => {
      const next = new Map(current);
      for (const [id, action] of current) {
        if (actions.get(id) !== action) next.delete(id);
      }
      for (const order of arrived) next.set(order.id, actions.get(order.id)!);
      return !arrived.length && current.size === next.size ? current : next;
    });
    if (arrived.length) {
      const first = arrived[0];
      const label = first.state === "needs_qa" ? "New file to check" : "New order";
      setAnnouncement(
        arrived.length === 1
          ? `${label}: ${first.title || "An order"}.`
          : `${arrived.length} new orders need action.`,
      );
    }
  }, [orders, includeReviewData]);

  useEffect(() => {
    if (!key) return;
    try {
      if (fresh.size) sessionStorage.setItem(key, JSON.stringify([...fresh]));
      else sessionStorage.removeItem(key);
    } catch {
      // Private browsing can disable storage. The open queue still works.
    }
  }, [key, fresh]);

  const opened = useCallback((id: string) => {
    setFresh((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);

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
