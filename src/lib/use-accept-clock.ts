"use client";

import { useEffect, useState } from "react";

import type { Order } from "@/lib/api/types";
import { expressView, isExpressDocumentOrder } from "@/lib/express-shop";
import {
  acceptWindow,
  acceptWindowTickMs,
  soonestAcceptDeadlineMs,
  type AcceptWindowOrder,
} from "@/lib/supplier-accept-window";

const MAX_TIMEOUT_MS = 2_147_483_647;

export type AcceptClockOrder = AcceptWindowOrder &
  Partial<Pick<Order, "orderType" | "expressOrder">>;

/**
 * The clock for one job's answer window (Express `acceptBy` or Regular `deadlineAt`).
 *
 * A running window redraws every second. A Regular window that pauses across
 * closed hours does not: it wakes once, at `deadlineAt`, so nothing counts
 * through the night.
 */
export function useAcceptClock(order: AcceptClockOrder | null): Date {
  const [now, setNow] = useState(() => new Date());
  const deadline = order?.shopAcceptance?.deadlineAt ?? "";
  const status = order?.shopAcceptance?.status ?? "";
  const state = order?.state ?? "";
  const recovery = order?.shopRecovery?.status ?? "";
  const express = isExpressDocumentOrder(order);
  const acceptBy = express ? (expressView(order)?.acceptBy ?? "") : "";

  useEffect(() => {
    if (!order) return;
    if (express) {
      if (state !== "supplier_assigned" || order.shopRecovery) return;
      if (status && status !== "pending") return;
      const targetMs = Date.parse(acceptBy);
      if (!Number.isFinite(targetMs) || targetMs <= Date.now()) return;
      const id = setInterval(() => {
        const current = new Date();
        setNow(current);
        if (current.getTime() >= targetMs) clearInterval(id);
      }, 1000);
      return () => clearInterval(id);
    }
    const window = acceptWindow(order);
    if (window.kind === "running" && acceptWindowTickMs(window) != null) {
      const id = setInterval(() => setNow(new Date()), 1000);
      return () => clearInterval(id);
    }
    if (window.kind === "spans_closed") {
      const wait = Math.max(0, window.deadlineAt.getTime() - Date.now());
      const id = setTimeout(() => setNow(new Date()), Math.min(wait, MAX_TIMEOUT_MS));
      return () => clearTimeout(id);
    }
    return;
  }, [order, deadline, acceptBy, express, status, state, recovery]);

  return now;
}

/**
 * Wakes once, when the soonest open answer hour on this list runs out.
 * No interval runs while a deadline sits across closed hours.
 */
export function useAcceptDeadlines(orders: readonly AcceptWindowOrder[]): Date {
  const [now, setNow] = useState(() => new Date());
  const signature = orders
    .map((order) => {
      const window = acceptWindow(order, now);
      return window.kind === "running" || window.kind === "spans_closed"
        ? window.deadlineAt.toISOString()
        : "";
    })
    .join("|");

  useEffect(() => {
    const wait = soonestAcceptDeadlineMs(orders, new Date());
    if (wait == null) return;
    const id = setTimeout(() => setNow(new Date()), Math.min(wait, MAX_TIMEOUT_MS));
    return () => clearTimeout(id);
  }, [orders, signature]);

  return now;
}
