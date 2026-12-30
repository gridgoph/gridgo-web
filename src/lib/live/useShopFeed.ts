"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError, type ShopRequest } from "@/lib/api/client";
import { usePreviewShop } from "@/lib/auth/design-preview";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useLiveReload } from "./useLiveReload";

export function usePersonalShop() {
  const shop = usePreviewShop();
  const { accountId } = useShopAccess();
  return shop && accountId
    ? { shopId: shop.id, key: JSON.stringify([accountId, shop.id, shop.role]) }
    : null;
}

type Snapshot<T> = {
  key: string;
  data: T | null;
  error: "unavailable" | "offline" | null;
};

// One visible-tab reader for the page and its badges. A new identity never
// renders the old snapshot, even during the commit before effect cleanup.
export function useShopFeed<T>(
  read: (scope: ShopRequest) => Promise<T>,
  interval: number,
  options?: { keepDataOnOffline?: boolean },
) {
  const keepDataOnOffline = options?.keepDataOnOffline ?? false;
  const scope = usePersonalShop();
  const key = scope?.key;
  const shopId = scope?.shopId;
  const [snapshot, setSnapshot] = useState<Snapshot<T>>();
  const refresh = useRef<() => void>(() => {});
  const deny = useRef<() => void>(() => {});
  const resetAndReload = useRef<() => void>(() => {});
  const revoke = useCallback(() => deny.current(), []);
  const reload = useCallback(() => refresh.current(), []);
  const recheck = useCallback(() => resetAndReload.current(), []);
  useLiveReload(["jobs", "chat"], reload);

  useEffect(() => {
    setSnapshot(undefined);
    if (!key || !shopId) return;
    let active: AbortController | null = null;
    let queued = false;
    const stop = () => {
      active?.abort();
      active = null;
      queued = false;
      setSnapshot(undefined);
    };
    const load = async () => {
      if (document.hidden) return;
      if (active) {
        queued = true;
        return;
      }
      active = new AbortController();
      const { signal } = active;
      try {
        const data = await read({ shopId, signal });
        if (!signal.aborted) setSnapshot({ key, data, error: null });
      } catch (error) {
        if (!signal.aborted) {
          const unavailable =
            isApiError(error) && [401, 403, 404].includes(error.status);
          setSnapshot((prev) => ({
            key,
            data:
              !unavailable && keepDataOnOffline && prev?.key === key
                ? prev.data
                : null,
            error: unavailable ? "unavailable" : "offline",
          }));
        }
      } finally {
        if (!signal.aborted) {
          active = null;
          if (queued) {
            queued = false;
            void load();
          }
        }
      }
    };
    const visible = () => (document.hidden ? stop() : void load());
    deny.current = () => {
      stop();
      setSnapshot({ key, data: null, error: "unavailable" });
    };
    resetAndReload.current = () => {
      stop();
      void load();
    };
    refresh.current = load;
    void load();
    const timer = window.setInterval(load, interval);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", load);
    return () => {
      deny.current = () => {};
      resetAndReload.current = () => {};
      refresh.current = () => {};
      active?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", load);
    };
  }, [key, shopId, read, interval, keepDataOnOffline]);
  const current = snapshot?.key === key ? snapshot : null;
  return {
    scope,
    data: current?.data ?? null,
    error: current?.error ?? null,
    reload,
    recheck,
    revoke,
  };
}
