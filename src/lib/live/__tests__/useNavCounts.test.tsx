// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("React", React);

import type { InvalidatePing } from "@/lib/api/types";
import { LiveContext, type LiveContextValue } from "@/lib/live/LiveProvider";
import { NavCountsProvider, useNavCounts } from "@/lib/live/useNavCounts";

const { listIssueReports, listSupportChatThreads, listShopKnocks } = vi.hoisted(() => ({
  listIssueReports: vi.fn(),
  listSupportChatThreads: vi.fn(),
  listShopKnocks: vi.fn(() => Promise.resolve({ count: 0, knocks: [] as unknown[] })),
}));

vi.mock("@/lib/api/client", () => ({
  getTracker: vi.fn(),
  getSettings: vi.fn(() => new Promise(() => {})),
  listDispatchOffers: vi.fn(() => new Promise(() => {})),
  listApprovalCases: vi.fn(),
  listClaims: vi.fn(),
  listEscalations: vi.fn(),
  listIssueReports,
  listJobs: vi.fn(),
  listShopKnocks,
  getShopKnock: vi.fn(),
  isApiError: () => false,
  listOrders: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@/lib/api/support-chat", () => ({
  listSupportChatThreads,
}));

afterEach(() => cleanup());

function Badges() {
  const counts = useNavCounts();
  return (
    <div>
      <span>{`chat ${counts["chat-unread"] ?? ""}`}</span>
      <span>{`reports ${counts["issue-reports-new"] ?? ""}`}</span>
    </div>
  );
}

describe("nav badges", () => {
  it("refreshes chat and issue-report counts when those resources change", async () => {
    listSupportChatThreads.mockResolvedValue([{ unreadCount: 2 }, { unreadCount: 1 }]);
    listIssueReports.mockResolvedValue({ counts: { new: 4 } });
    const listeners = new Set<(ping: InvalidatePing) => void>();
    const live: LiveContextValue = {
      notifications: [],
      unreadCount: 0,
      snapshot: null,
      live: true,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      markRead: async () => undefined,
      markAllRead: async () => undefined,
      remove: async () => undefined,
      refreshInbox: async () => undefined,
    };

    render(
      <LiveContext.Provider value={live}>
        <NavCountsProvider
          sources={["chat-unread", "issue-reports-new"]}
          pathname="/ops/overview"
        >
          <Badges />
        </NavCountsProvider>
      </LiveContext.Provider>,
    );

    expect(await screen.findByText("chat 3")).toBeInTheDocument();
    expect(screen.getByText("reports 4")).toBeInTheDocument();

    listSupportChatThreads.mockResolvedValue([{ unreadCount: 5 }]);
    listIssueReports.mockResolvedValue({ counts: { new: 6 } });
    for (const listener of listeners) {
      listener({ resource: "chat" });
      listener({ resource: "issue-reports" });
    }

    await waitFor(() => {
      expect(screen.getByText("chat 5")).toBeInTheDocument();
      expect(screen.getByText("reports 6")).toBeInTheDocument();
    });
  });
});

it.each([true, false])(
  "starts secondary badges once on connection or timeout (quick stream: %s)",
  async (quick) => {
    vi.useFakeTimers();
    listIssueReports.mockClear().mockResolvedValue({ counts: { new: 7 } });
    const context: LiveContextValue = {
      live: false,
      notifications: [],
      unreadCount: 0,
      snapshot: null,
      subscribe: () => () => undefined,
      markRead: async () => {},
      markAllRead: async () => {},
      remove: async () => {},
      refreshInbox: async () => {},
    };
    const tree = (live: boolean, starting = false) => (
      <LiveContext.Provider value={{ ...context, live, starting }}>
        <NavCountsProvider sources={["issue-reports-new"]} pathname="/ops/overview">
          <Badges />
        </NavCountsProvider>
      </LiveContext.Provider>
    );
    try {
      const { rerender } = render(tree(false, true));
      expect(listIssueReports).not.toHaveBeenCalled();
      await act(async () => rerender(tree(quick)));
      expect(listIssueReports).toHaveBeenCalledTimes(1);
      expect(screen.getByText("reports 7")).toBeInTheDocument();
      rerender(tree(false));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(listIssueReports).toHaveBeenCalledTimes(2);
      rerender(tree(true));
      expect(listIssueReports).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  },
);

describe("the shop's Today count (QA W1)", () => {
  function readyPickup(id: string, onMyWay: boolean) {
    const now = Date.now();
    return {
      id,
      state: "ready_for_dispatch",
      orderType: "express",
      fulfillmentMode: "pickup",
      readyAt: new Date(now - 600_000).toISOString(),
      expressOrder: {
        status: "ready",
        acceptBy: null,
        printSettings: [],
        pickupHandover: "on_my_way_pin",
        onMyWay: onMyWay
          ? { at: new Date(now - 60_000).toISOString(), clientLabel: "Ana R." }
          : null,
      },
    };
  }

  function TodayBadge() {
    const counts = useNavCounts();
    return <span>{`today ${counts["jobs-need-action"] ?? ""}`}</span>;
  }

  it("counts a client on the way to the counter, as Today's title does", async () => {
    const { listJobs } = await import("@/lib/api/client");
    vi.mocked(listJobs).mockResolvedValue([
      readyPickup("coming", true),
      readyPickup("not-yet", false),
    ] as unknown as Awaited<ReturnType<typeof listJobs>>);
    render(
      <NavCountsProvider sources={["jobs-need-action"]} pathname="/supplier/dashboard">
        <TodayBadge />
      </NavCountsProvider>,
    );
    expect(await screen.findByText("today 1")).toBeInTheDocument();
  });

  it("counts a waiting Night knock, as Today's title does", async () => {
    const { listJobs } = await import("@/lib/api/client");
    vi.mocked(listJobs).mockResolvedValue([
      readyPickup("coming", true),
    ] as unknown as Awaited<ReturnType<typeof listJobs>>);
    const now = Date.now();
    listShopKnocks.mockResolvedValueOnce({
      count: 2,
      knocks: [
        {
          id: "k1",
          status: "waiting",
          createdAt: new Date(now).toISOString(),
          expiresAt: new Date(now + 300_000).toISOString(),
        },
        {
          id: "k2",
          status: "expired",
          createdAt: new Date(now - 900_000).toISOString(),
          expiresAt: new Date(now - 600_000).toISOString(),
        },
      ],
    });
    render(
      <NavCountsProvider sources={["jobs-need-action"]} pathname="/supplier/dashboard">
        <TodayBadge />
      </NavCountsProvider>,
    );
    expect(await screen.findByText("today 2")).toBeInTheDocument();
  });
});
