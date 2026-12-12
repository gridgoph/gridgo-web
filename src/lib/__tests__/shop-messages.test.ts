import { describe, expect, it } from "vitest";

import type { Order, SupportChatThread } from "@/lib/api/types";
import { parseShopInbox } from "@/lib/shop-inbox";
import {
  canDiscuss,
  clientRows,
  discussHref,
  gridgoRows,
  linkedJob,
  messageSections,
  riderRows,
  sameThread,
  threadKeyFromSearch,
  threadSearchParam,
} from "@/lib/shop-messages";

const NOW = new Date("2026-12-11T02:00:00.000Z");

const job = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    title: "Flyers, A5",
    state: "production",
    updatedAt: "2026-12-11T01:00:00.000Z",
    ...extra,
  }) as unknown as Order;

const inbox = parseShopInbox({
  threads: [
    {
      orderId: "ord_a1b2c3d4e5f6",
      orderNumber: "ord_a1b2c3d4e5f6",
      clientFirstName: "Ana",
      chat: { status: "open" },
      unread: 2,
      needsReply: true,
      unansweredSince: "2026-12-11T01:56:00.000Z",
      lastMessage: {
        id: "m",
        senderLabel: "Client",
        body: "Glossy please",
        createdAt: "2026-12-11T01:56:00.000Z",
      },
    },
  ],
  unreadCount: 2,
}).threads;

const support: SupportChatThread[] = [
  {
    id: "thread-1",
    partyUserId: "shop",
    partyRole: "supplier",
    lastMessageAt: "2026-12-11T00:00:00.000Z",
    lastMessagePreview: "Where is the payout?",
    unreadCount: 1,
    createdAt: "2026-12-11T00:00:00.000Z",
    updatedAt: "2026-12-11T00:00:00.000Z",
  } as SupportChatThread,
];

describe("Messages addresses", () => {
  it("reads one chat from the address: order, rider, then GRIDGO thread", () => {
    expect(threadKeyFromSearch(new URLSearchParams("order=ord_1"))).toEqual({
      kind: "client",
      orderId: "ord_1",
    });
    expect(threadKeyFromSearch(new URLSearchParams("rider=ord_1"))).toEqual({
      kind: "rider",
      orderId: "ord_1",
    });
    expect(threadKeyFromSearch(new URLSearchParams("thread=t1"))).toEqual({
      kind: "gridgo",
      threadId: "t1",
    });
    expect(threadKeyFromSearch(new URLSearchParams(""))).toBeNull();
    expect(threadSearchParam({ kind: "rider", orderId: "ord_1" })).toEqual([
      "rider",
      "ord_1",
    ]);
  });

  it("sends Discuss to that order's client chat", () => {
    expect(discussHref("ord / 1")).toBe("/supplier/chat?order=ord%20%2F%201");
  });

  it("tells a client and a rider chat on the same order apart", () => {
    expect(
      sameThread({ kind: "client", orderId: "a" }, { kind: "client", orderId: "a" }),
    ).toBe(true);
    expect(
      sameThread({ kind: "client", orderId: "a" }, { kind: "rider", orderId: "a" }),
    ).toBe(false);
    expect(sameThread({ kind: "gridgo", threadId: "t" }, null)).toBe(false);
  });

  it("offers Discuss only where GRIDGO says the client chat exists", () => {
    expect(canDiscuss({ clientShopChat: { status: "open" } } as Order)).toBe(true);
    expect(canDiscuss({ clientShopChat: { status: "read_only" } } as Order)).toBe(true);
    expect(canDiscuss({ clientShopChat: { status: "unavailable" } } as Order)).toBe(
      false,
    );
    expect(canDiscuss({} as Order)).toBe(false);
  });
});

describe("Messages list", () => {
  it("draws a client row with the ticket, the last line and how long the client waited", () => {
    const [row] = clientRows(inbox, [job("ord_a1b2c3d4e5f6")], null, NOW);
    expect(row).toMatchObject({
      key: { kind: "client", orderId: "ord_a1b2c3d4e5f6" },
      title: "Ana",
      preview: "Glossy please",
      waiting: "No reply yet, 4 min",
      unread: 2,
    });
    expect(row.subtitle).toMatch(/Flyers, A5/);
  });

  it("puts a discussed order GRIDGO's inbox does not list first, as Client", () => {
    const rows = clientRows(
      inbox,
      [],
      { kind: "client", orderId: "ord_regular0001" },
      NOW,
    );
    expect(rows.map((row) => row.title)).toEqual(["Client", "Ana"]);
    expect(
      clientRows(inbox, [], { kind: "client", orderId: "ord_a1b2c3d4e5f6" }, NOW),
    ).toHaveLength(1);
  });

  it("names GRIDGO's support chats as GRIDGO Operations", () => {
    expect(gridgoRows(support)[0]).toMatchObject({
      key: { kind: "gridgo", threadId: "thread-1" },
      title: "GRIDGO Operations",
      preview: "Where is the payout?",
      unread: 1,
    });
  });

  it("lists rider chats GRIDGO still keeps, open ones first", () => {
    const rows = riderRows([
      job("ord_done", { pickupChat: { status: "read_only", riderFirstName: "Leo" } }),
      job("ord_none"),
      job("ord_live", {
        pickupChat: { status: "open", riderFirstName: "Mia", unread: 1 },
      }),
    ]);
    expect(rows.map((row) => [row.title, row.preview, row.unread])).toEqual([
      ["Mia, your rider", "Collecting this job", 1],
      ["Leo, your rider", "Picked up", 0],
    ]);
  });

  it("shows GRIDGO's section to the Owner only", () => {
    const owner = messageSections({
      inbox,
      jobs: [],
      support,
      opened: null,
      owner: true,
      now: NOW,
    });
    expect(owner.map((section) => section.heading)).toEqual([
      "Clients",
      "GRIDGO",
      "Riders",
    ]);
    const staff = messageSections({
      inbox,
      jobs: [],
      support,
      opened: null,
      owner: false,
      now: NOW,
    });
    expect(staff.map((section) => section.heading)).toEqual(["Clients", "Riders"]);
  });

  it("finds the job a client or rider chat is about, never for GRIDGO", () => {
    const jobs = [job("ord_1")];
    expect(linkedJob({ kind: "client", orderId: "ord_1" }, jobs)?.id).toBe("ord_1");
    expect(linkedJob({ kind: "rider", orderId: "ord_1" }, jobs)?.id).toBe("ord_1");
    expect(linkedJob({ kind: "gridgo", threadId: "ord_1" }, jobs)).toBeNull();
  });
});
