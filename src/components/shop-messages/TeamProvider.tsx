"use client";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { isApiError } from "@/lib/api/client";
import {
  teamInbox,
  teamSummary,
  teamPresence,
  type TeamInbox,
} from "@/lib/api/team-chats";
import { useShopFeed } from "@/lib/live/useShopFeed";

const Team = createContext<ReturnType<typeof useShopFeed<TeamInbox>> | null>(null);
export const useTeam = () => useContext(Team);
export function accessLost(error: unknown) {
  return isApiError(error) && [401, 403, 404].includes(error.status);
}

export function TeamProvider({
  messages,
  children,
}: {
  messages: boolean;
  children: ReactNode;
}) {
  const feed = useShopFeed(
    messages ? teamInbox : teamSummary,
    messages ? 15_000 : 60_000,
    { keepDataOnOffline: true },
  );
  const { scope, revoke } = feed;
  const shopId = feed.error === "unavailable" ? undefined : scope?.shopId;
  useEffect(() => {
    if (!shopId) return;
    let current: AbortController | undefined;
    const renew = () => {
      current?.abort();
      if (document.hidden) return;
      const { signal } = (current = new AbortController());
      void teamPresence({ shopId, signal }).catch((error) => {
        if (!signal.aborted && accessLost(error)) revoke();
      });
    };
    renew();
    const timer = window.setInterval(renew, 60_000);
    document.addEventListener("visibilitychange", renew);
    return () => {
      current?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", renew);
    };
  }, [scope?.key, shopId, revoke]);
  return <Team.Provider value={feed}>{children}</Team.Provider>;
}
