/**
 * The shop's Messages page (shop redesign plan PR 14): which conversations
 * the list shows, in which section, and how the open one lives in the
 * address. Pure on purpose; the reads are the page's.
 *
 * Three sections, each from what GRIDGO already serves:
 * - **Clients**: the shop inbox (`GET /me/shop-chats`, Express) plus the
 *   order opened from a ticket's Discuss, which may be a Regular order.
 * - **GRIDGO**: the shop's support conversations (`/support-chat/me`). Owner
 *   only: GRIDGO refuses support chat to Staff and Managers.
 * - **Riders**: every job whose rider chat GRIDGO says is open or kept
 *   (`pickupChat` on the job list).
 *
 * Who sees which is GRIDGO's answer: Staff and Managers read the inbox and
 * the rider chats; nothing here widens that.
 */

import type { Order, SupportChatThread } from "@/lib/api/types";
import { orderReference } from "@/lib/order-reference";
import { pickupChatOf } from "@/lib/pickup-chat";
import { ticketName } from "@/lib/shop-board-ticket";
import {
  lastMessageLine,
  threadReference,
  unansweredLine,
  type ShopInboxThread,
} from "@/lib/shop-inbox";

export type MessageThreadKey =
  | { kind: "client"; orderId: string }
  | { kind: "gridgo"; threadId: string }
  | { kind: "rider"; orderId: string };

/** `?order=` a client chat, `?rider=` a rider chat, `?thread=` GRIDGO (notices use it). */
export function threadKeyFromSearch(
  params: Pick<URLSearchParams, "get"> | null | undefined,
): MessageThreadKey | null {
  const order = params?.get("order")?.trim();
  if (order) return { kind: "client", orderId: order };
  const rider = params?.get("rider")?.trim();
  if (rider) return { kind: "rider", orderId: rider };
  const thread = params?.get("thread")?.trim();
  if (thread) return { kind: "gridgo", threadId: thread };
  return null;
}

export function threadSearchParam(key: MessageThreadKey): [string, string] {
  if (key.kind === "client") return ["order", key.orderId];
  if (key.kind === "rider") return ["rider", key.orderId];
  return ["thread", key.threadId];
}

/** Where a ticket's Discuss goes: that order's client chat. */
export function discussHref(orderId: string): string {
  return `/supplier/chat?order=${encodeURIComponent(orderId)}`;
}

export function sameThread(
  a: MessageThreadKey | null,
  b: MessageThreadKey | null,
): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind === "gridgo"
    ? a.threadId === (b as { threadId: string }).threadId
    : a.orderId === (b as { orderId: string }).orderId;
}

export type MessageRow = {
  key: MessageThreadKey;
  title: string;
  /** The ticket's reference and job, or who GRIDGO is. */
  subtitle: string;
  /** The last message, when the list knows it. */
  preview: string | null;
  /** A client waits on a person's reply. */
  waiting: string | null;
  unread: number;
  at: string | null;
};

export type MessageSection = {
  id: "clients" | "gridgo" | "riders";
  heading: string;
  rows: MessageRow[];
};

function jobLine(order: Order | undefined, fallbackRef: string): string {
  if (!order) return fallbackRef;
  return `${fallbackRef}, ${ticketName(order)}`;
}

/**
 * The Clients rows: GRIDGO's inbox in its own order, then the order a ticket
 * asked to discuss when the inbox does not list it (a Regular order).
 */
export function clientRows(
  inbox: readonly ShopInboxThread[],
  jobs: readonly Order[],
  opened: MessageThreadKey | null,
  now: Date = new Date(),
): MessageRow[] {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const rows: MessageRow[] = inbox.map((thread) => ({
    key: { kind: "client", orderId: thread.orderId },
    title: thread.clientFirstName,
    subtitle: jobLine(byId.get(thread.orderId), threadReference(thread)),
    preview: lastMessageLine(thread.lastMessage),
    waiting: unansweredLine(thread, now),
    unread: thread.unread,
    at: thread.updatedAt,
  }));
  if (
    opened?.kind === "client" &&
    !inbox.some((thread) => thread.orderId === opened.orderId)
  ) {
    const job = byId.get(opened.orderId);
    const ref = orderReference(opened.orderId) ?? opened.orderId;
    rows.unshift({
      key: opened,
      title: "Client",
      subtitle: jobLine(job, ref),
      preview: null,
      waiting: null,
      unread: 0,
      at: null,
    });
  }
  return rows;
}

/** The GRIDGO rows: the shop's support conversations, newest first as GRIDGO lists them. */
export function gridgoRows(threads: readonly SupportChatThread[]): MessageRow[] {
  return threads.map((thread) => ({
    key: { kind: "gridgo", threadId: thread.id },
    title: "GRIDGO Operations",
    subtitle: "Support",
    preview: thread.lastMessagePreview?.trim() || "No messages yet",
    waiting: null,
    unread: Math.max(0, thread.unreadCount ?? 0),
    at: thread.lastMessageAt ?? null,
  }));
}

/** The Riders rows: open rider chats first, then the ones GRIDGO still keeps. */
export function riderRows(jobs: readonly Order[]): MessageRow[] {
  const rows = jobs.flatMap((job) => {
    const chat = pickupChatOf(job);
    if (!chat) return [];
    const ref = orderReference(job.id) ?? job.id;
    return [
      {
        row: {
          key: { kind: "rider", orderId: job.id } as MessageThreadKey,
          title: chat.riderFirstName
            ? `${chat.riderFirstName}, your rider`
            : "Your rider",
          subtitle: jobLine(job, ref),
          preview: chat.status === "open" ? "Collecting this job" : "Picked up",
          waiting: null,
          unread: chat.unread,
          at: job.updatedAt ?? null,
        },
        open: chat.status === "open",
      },
    ];
  });
  rows.sort(
    (a, b) =>
      Number(b.open) - Number(a.open) || (b.row.at ?? "").localeCompare(a.row.at ?? ""),
  );
  return rows.map((entry) => entry.row);
}

/**
 * The list, section by section. GRIDGO only for the Owner; a section with
 * nothing in it still shows (with its own empty line) so the shop learns
 * where each kind of chat lives.
 */
export function messageSections({
  inbox,
  jobs,
  support,
  opened,
  owner,
  now = new Date(),
}: {
  inbox: readonly ShopInboxThread[];
  jobs: readonly Order[];
  support: readonly SupportChatThread[] | null;
  opened: MessageThreadKey | null;
  owner: boolean;
  now?: Date;
}): MessageSection[] {
  const sections: MessageSection[] = [
    { id: "clients", heading: "Clients", rows: clientRows(inbox, jobs, opened, now) },
  ];
  if (owner)
    sections.push({ id: "gridgo", heading: "GRIDGO", rows: gridgoRows(support ?? []) });
  sections.push({ id: "riders", heading: "Riders", rows: riderRows(jobs) });
  return sections;
}

/** The job a chat is about, from the job list. */
export function linkedJob(
  key: MessageThreadKey | null,
  jobs: readonly Order[],
): Order | null {
  if (!key || key.kind === "gridgo") return null;
  return jobs.find((job) => job.id === key.orderId) ?? null;
}

/** Whether a ticket offers Discuss: GRIDGO says its client chat exists for this shop. */
export function canDiscuss(order: Pick<Order, "clientShopChat">): boolean {
  const status = order.clientShopChat?.status;
  return status === "open" || status === "read_only";
}
