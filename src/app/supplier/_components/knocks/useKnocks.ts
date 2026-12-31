"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getShopKnock,
  isApiError,
  listShopKnocks,
  type ShopRequest,
} from "@/lib/api/client";
import { getMyShopTeam } from "@/lib/api/shop-team";
import type { ShopKnock } from "@/lib/api/types";
import { useShopAccess, type ShopAccess } from "@/lib/auth/shop-access";
import { useLiveOptional } from "@/lib/live/LiveProvider";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

// The API gates the route by shop membership. Check the active person's alert
// preference too, including the selected PIN worker on a shared PC.
async function canAnswer({ staff, worker, accountId }: ShopAccess) {
  if (!staff) return true;
  const team = await getMyShopTeam();
  const person = worker
    ? team.pinStaff?.find((row) => row.id === worker.pinStaffId)
    : team.members.find((row) => row.userId === accountId);
  return person?.status === "active" && person.jobAlerts !== false;
}

type Read = { scope: string; rows: ShopKnock[]; error?: string };

/** No fallback poll. A new alert, a teammate's answer and a withdrawal all
 * invalidate notifications. Coalesce the alert and its invalidation. */
export function useKnocks(id?: string, request?: () => [] | [ShopRequest]) {
  const access = useShopAccess();
  const scope = JSON.stringify([
    access.shop?.id,
    access.accountId,
    access.role,
    access.worker?.pinStaffId,
    id,
  ]);
  const live = useLiveOptional();
  const subscribe = live?.subscribe;
  const connected = live?.live;
  const latest = live?.notifications.find((n) => n.type === "express_knock")?.id;
  const [refreshing, setRefreshing] = useState(false);
  const [read, setRead] = useState<Read>();
  const [now, setNow] = useState(Date.now);
  const disabled = useRef(false);
  const waitingUntil = useRef(0);
  // A read can outlive the page. Its answer, and any read queued behind it, is dropped.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const load = useSerializedLoad(
    useCallback(async () => {
      if (!mounted.current) return;
      if (request) setRefreshing(true);
      try {
        const rows = id
          ? [(await getShopKnock(id)).knock]
          : (await listShopKnocks(...(request?.() ?? []))).knocks;
        if (!mounted.current) return;
        disabled.current = false;
        const visible = rows.length && (await canAnswer(access)) ? rows : [];
        if (!mounted.current) return;
        waitingUntil.current = visible.reduce(
          (end, row) =>
            row.status === "waiting" ? Math.max(end, Date.parse(row.expiresAt)) : end,
          0,
        );
        setRead({ scope, rows: visible });
        setNow(Date.now());
      } catch (err) {
        if (!mounted.current) return;
        waitingUntil.current = 0;
        // A 404 means Knocks are switched off. A refused preview owner
        // read cannot confirm an empty inbox.
        disabled.current =
          isApiError(err) && (err.status === 404 || (!request && err.status === 403));
        setRead({
          scope,
          rows: [],
          error: disabled.current
            ? undefined
            : "Could not load knocks. Check your connection and try again.",
        });
      } finally {
        if (request && mounted.current) setRefreshing(false);
      }
    }, [access, id, scope, request]),
  );

  const refreshRef = useRef<() => void>(() => {});
  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      timer ??= setTimeout(() => {
        timer = undefined;
        void load();
      }, 300);
    }
    refreshRef.current = refresh;
    const unsubscribe = subscribe?.(({ resource }) => {
      if (
        resource === "identity" ||
        resource === "settings" ||
        (resource === "notifications" &&
          !disabled.current &&
          (id || waitingUntil.current > Date.now()))
      )
        refresh();
    });
    window.addEventListener("online", refresh);
    return () => {
      unsubscribe?.();
      clearTimeout(timer);
      window.removeEventListener("online", refresh);
    };
  }, [id, load, subscribe]);

  const previous = useRef({ latest, connected });
  useEffect(() => {
    if (
      (latest && latest !== previous.current.latest) ||
      (connected && !previous.current.connected)
    ) {
      refreshRef.current();
    }
    previous.current = { latest, connected };
  }, [latest, connected]);

  const current = read?.scope === scope ? read : undefined;
  // One local wake-up for the next displayed minute or expiry, regardless of list length.
  useEffect(() => {
    let wait = Infinity;
    for (const row of current?.rows ?? []) {
      const remaining = Date.parse(row.expiresAt) - now;
      if (row.status === "waiting" && remaining > 0)
        wait = Math.min(wait, remaining % 60000 || 60000);
    }
    if (!Number.isFinite(wait)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(1, now + wait - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [current, now]);

  const rows = current?.rows ?? [];
  const waiting = rows
    .filter((row) => row.status === "waiting" && Date.parse(row.expiresAt) > now)
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  return {
    knock: rows[0],
    waiting,
    loading: !current,
    refreshing,
    error: current?.error,
    now,
    reload: load,
  };
}
