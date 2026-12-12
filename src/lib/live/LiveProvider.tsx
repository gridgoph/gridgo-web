"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  listNotificationInbox,
  markAllNotificationsRead,
  markNotificationRead,
  deleteNotification,
  openNotificationStream,
  type NotificationStreamHandle,
} from "@/lib/api/notifications";
import { clearSharedReads } from "@/lib/api/sharedReads";
import type { InvalidatePing, Notification, Role } from "@/lib/api/types";
import {
  isFreshArrival,
  isProductionReminder,
  notificationChime,
  PRODUCTION_NUDGE_SOUND_SRC,
  readNotificationSoundEnabled,
} from "@/lib/live/notificationSound";
import { createArrivalAnnouncer, type ArrivalAnnouncer } from "@/lib/live/arrivalToast";
import {
  createBrowserDesktopAlertSurface,
  createDesktopAnnouncer,
  ensureDesktopAlertWorker,
  readDesktopAlertClick,
  readDesktopAlertStatus,
  type DesktopAlertClick,
  type DesktopAnnouncer,
} from "@/lib/live/desktopAlerts";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth/AuthProvider";

export type LiveContextValue = {
  notifications: Notification[];
  unreadCount: number;
  snapshot: string | null;
  live: boolean;
  /** Staff only. Give the first connection a head start over secondary rail reads. */
  starting?: boolean;
  subscribe: (listener: (ping: InvalidatePing) => void) => () => void;
  markRead: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (notificationId: string) => Promise<void>;
  refreshInbox: () => Promise<void>;
};

export const LiveContext = createContext<LiveContextValue | null>(null);

function upsertNotification(list: Notification[], next: Notification): Notification[] {
  const index = list.findIndex((row) => row.id === next.id);
  if (index === -1) return [next, ...list];
  const copy = list.slice();
  copy[index] = next;
  return copy;
}

function applyInboxMutations(
  rows: Notification[],
  mutations: ReadonlyMap<string, { kind: "read" | "deleted"; revision: number }>,
): Notification[] {
  return rows
    .filter((row) => mutations.get(row.id)?.kind !== "deleted")
    .map((row) =>
      mutations.get(row.id)?.kind === "read" ? { ...row, read: true } : row,
    );
}

type LiveProviderProps = {
  children: ReactNode;
  role?: Role;
  /**
   * Where "Open" on an arrival toast goes. The shell supplies navigation;
   * the provider itself never touches the router.
   */
  onOpenNotification?: (notification: Notification) => void;
  /**
   * A shared shop PC: no inbox, stream or desktop alerts for the signed-in
   * account. The API refuses them there, and they are not the worker's.
   */
  disabled?: boolean;
};

export function LiveProvider({ children, role, onOpenNotification, disabled }: LiveProviderProps) {
  const { user } = useAuth();
  return (
    <AccountLiveProvider
      key={`${user?.id ?? "signed-out"}:${role ?? ""}:${disabled ? "shared" : "own"}`}
      role={role}
      onOpenNotification={onOpenNotification}
      disabled={disabled}
    >
      {children}
    </AccountLiveProvider>
  );
}

function AccountLiveProvider({ children, role, onOpenNotification, disabled }: LiveProviderProps) {
  const { user, refresh: refreshIdentity } = useAuth();
  const userId = disabled ? undefined : user?.id;
  const identityRefresh = useRef(refreshIdentity);
  identityRefresh.current = refreshIdentity;
  const openNotification = useRef(onOpenNotification);
  openNotification.current = onOpenNotification;
  // The toast announcer outlives any one stream: a reconnect must not reset
  // an open burst, and "Open" must still mark the row read after a remount.
  const announcer = useRef<ArrivalAnnouncer | null>(null);
  // The desktop twin of the toast: the same fresh slip, raised by the OS while
  // the person is in another tab or window. One or the other, never both.
  const desktop = useRef<DesktopAnnouncer | null>(null);
  const active = useRef(true);
  const inboxGeneration = useRef(0);
  const arrivalRevision = useRef(0);
  const mutationRevision = useRef(0);
  const mutations = useRef(
    new Map<string, { kind: "read" | "deleted"; revision: number }>(),
  );
  const arrivals = useRef(new Map<string, { revision: number; row: Notification }>());
  // Chime bookkeeping: ids this tab has already shown, and whether the first inbox
  // fetch landed. The stream replays history on connect; none of that is news.
  const knownIds = useRef(new Set<string>());
  const inboxLoaded = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const staffDesk = role === "ops_admin" || role === "super_admin";
  // The provider is keyed by account and role. Never put mounted badges back
  // behind this gate on a disconnect. A stalled stream must not block them.
  const [starting, setStarting] = useState(Boolean(userId) && staffDesk);
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => setStarting(false), 2_000);
    return () => clearTimeout(timer);
  }, [starting]);
  const listeners = useRef(new Set<(ping: InvalidatePing) => void>());
  const snapshotRef = useRef<string | null>(null);
  const liveRef = useRef(false);
  const handleRef = useRef<NotificationStreamHandle | null>(null);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);

  const refreshInbox = useCallback(async () => {
    if (!userId) return;
    const generation = ++inboxGeneration.current;
    const revision = arrivalRevision.current;
    const mutationAtStart = mutationRevision.current;
    const inbox = await listNotificationInbox(role);
    if (!active.current || generation !== inboxGeneration.current) return;
    let rows = inbox.notifications;
    for (const [id, arrival] of arrivals.current) {
      if (arrival.revision > revision) rows = upsertNotification(rows, arrival.row);
      else arrivals.current.delete(id);
    }
    for (const [id, mutation] of mutations.current) {
      if (mutation.revision <= mutationAtStart) mutations.current.delete(id);
    }
    for (const row of rows) knownIds.current.add(row.id);
    inboxLoaded.current = true;
    setNotifications(applyInboxMutations(rows, mutations.current));
    if (revision === arrivalRevision.current) {
      snapshotRef.current = inbox.snapshot;
      setSnapshot(inbox.snapshot);
    }
  }, [role, userId]);

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      setSnapshot(null);
      setLive(false);
      return;
    }

    let cancelled = false;
    let handle: NotificationStreamHandle | null = null;
    announcer.current ??= createArrivalAnnouncer({
      manager: toast,
      onOpen: (notification) => {
        void markReadRef.current(notification.id).catch(() => undefined);
        openNotification.current?.(notification);
      },
    });

    async function boot() {
      if (cancelled) return;
      void refreshInbox().catch(() => undefined);
      if (cancelled) return;
      handle = openNotificationStream({
        role,
        getResumeFrom: () => snapshotRef.current,
        onNotification: (notification) => {
          if (cancelled) return;
          const row = applyInboxMutations([notification], mutations.current)[0];
          const unseen = !knownIds.current.has(notification.id);
          knownIds.current.add(notification.id);
          // News is a row this tab has not shown, arriving after the first
          // inbox fetch, still unread and still fresh. It gets said out loud
          // (if the sound is on) and shown where the person is looking.
          const news =
            unseen &&
            inboxLoaded.current &&
            Boolean(row) &&
            !row.read &&
            isFreshArrival(notification.at);
          if (news) {
            if (readNotificationSoundEnabled()) {
              notificationChime().play(
                isProductionReminder(row.type) ? PRODUCTION_NUDGE_SOUND_SRC : undefined,
              );
            }
            if (!desktop.current?.announce(row)) announcer.current?.announce(row);
          }
          const revision = ++arrivalRevision.current;
          if (row) arrivals.current.set(notification.id, { revision, row });
          else arrivals.current.delete(notification.id);
          setNotifications((prev) =>
            applyInboxMutations(
              upsertNotification(prev, notification),
              mutations.current,
            ),
          );
          if (notification.id) {
            snapshotRef.current = notification.id;
            setSnapshot(notification.id);
          }
        },
        onAccessRevoked: () => {
          if (cancelled) return;
          // `/auth/me` now refuses with `shop_access_removed`; RoleGate ends
          // the shop session from that answer.
          void identityRefresh.current();
        },
        onInvalidate: (ping) => {
          if (cancelled) return;
          if (ping.resource === "notifications")
            void refreshInbox().catch(() => undefined);
          if (ping.resource === "identity") void identityRefresh.current();
          for (const listener of listeners.current) listener(ping);
        },
        onStatus: (next) => {
          if (cancelled) return;
          // Deferred staff badges must not join reads from before the
          // subscription. The shop starts its badge immediately and shares
          // the jobs read with the page as it mounts.
          if (next && staffDesk) {
            clearSharedReads();
            setStarting(false);
          }
          setLive(next);
          if (next) {
            void refreshInbox().catch(() => undefined);
            void identityRefresh.current();
          }
        },
        onResumeUnavailable: async () => {
          snapshotRef.current = null;
          setSnapshot(null);
          try {
            await refreshInbox();
          } catch {
            // Keep the last rendered inbox if the list call fails.
          }
        },
      });
      handleRef.current = handle;
    }

    void boot();
    return () => {
      cancelled = true;
      handle?.close();
      handleRef.current = null;
    };
  }, [refreshInbox, userId, role, staffDesk]);

  useEffect(
    () => () => {
      announcer.current?.dispose();
      announcer.current = null;
    },
    [],
  );

  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;

  useEffect(() => {
    if (!userId || !role) return;
    const openClick = (click: DesktopAlertClick) => {
      const row = click.notificationId
        ? (desktop.current?.rowFor(click.notificationId) ??
          notificationsRef.current.find((item) => item.id === click.notificationId))
        : undefined;
      if (click.notificationId)
        void markReadRef.current(click.notificationId).catch(() => undefined);
      if (row) openNotification.current?.(row);
      // A slip this tab never held (reloaded since): the worker still knows where it goes.
      else if (click.href) window.location.assign(click.href);
    };
    const announcerForRole = createDesktopAnnouncer({
      role,
      surface: createBrowserDesktopAlertSurface({ onClick: openClick }),
    });
    desktop.current = announcerForRole;
    // Clicks on alerts raised through the worker come back as messages.
    const container =
      typeof navigator !== "undefined" && "serviceWorker" in navigator
        ? navigator.serviceWorker
        : null;
    const onMessage = (event: MessageEvent) => {
      const click = readDesktopAlertClick(event.data);
      if (click) openClick(click);
    };
    container?.addEventListener("message", onMessage);
    container?.startMessages?.();
    if (readDesktopAlertStatus() === "on") void ensureDesktopAlertWorker();
    return () => {
      container?.removeEventListener("message", onMessage);
      announcerForRole.dispose();
      if (desktop.current === announcerForRole) desktop.current = null;
    };
  }, [role, userId]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      // A healthy stream is left alone (wake is a no-op while live); only a
      // dropped one reconnects. The inbox is reconciled either way.
      handleRef.current?.wake();
      if (userId) void refreshInbox().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [refreshInbox, userId]);

  const subscribe = useCallback((listener: (ping: InvalidatePing) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const markRead = useCallback(async (notificationId: string) => {
    const next = await markNotificationRead(notificationId, true);
    if (!active.current) return;
    if (mutations.current.get(notificationId)?.kind !== "deleted")
      mutations.current.set(notificationId, {
        kind: "read",
        revision: ++mutationRevision.current,
      });
    setNotifications((prev) =>
      applyInboxMutations(upsertNotification(prev, next), mutations.current),
    );
  }, []);

  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;

  const markAllRead = useCallback(async () => {
    const cursor = snapshotRef.current;
    if (!cursor) return;
    const ids = new Set(notifications.map((row) => row.id));
    await markAllNotificationsRead(cursor, role);
    if (!active.current) return;
    for (const id of ids) {
      if (mutations.current.get(id)?.kind !== "deleted")
        mutations.current.set(id, {
          kind: "read",
          revision: ++mutationRevision.current,
        });
    }
    setNotifications((prev) => applyInboxMutations(prev, mutations.current));
  }, [notifications, role]);

  const remove = useCallback(async (notificationId: string) => {
    await deleteNotification(notificationId);
    if (!active.current) return;
    mutations.current.set(notificationId, {
      kind: "deleted",
      revision: ++mutationRevision.current,
    });
    setNotifications((prev) => applyInboxMutations(prev, mutations.current));
  }, []);

  const value = useMemo<LiveContextValue>(
    () => ({
      notifications,
      unreadCount: notifications.filter((row) => !row.read).length,
      snapshot,
      live,
      starting,
      subscribe,
      markRead,
      markAllRead,
      remove,
      refreshInbox,
    }),
    [
      live,
      markAllRead,
      markRead,
      notifications,
      refreshInbox,
      remove,
      snapshot,
      starting,
      subscribe,
    ],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error("useLive must be used within LiveProvider");
  return ctx;
}

export function useLiveOptional(): LiveContextValue | null {
  return useContext(LiveContext);
}
