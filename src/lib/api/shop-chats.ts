/**
 * The shop's own client conversations and the Express price bar. The same
 * paths gridgo-supplier `lib/api.ts` calls: `GET /me/shop-chats`,
 * `GET|POST /orders/:id/client-shop-chat[/messages]` and
 * `POST /orders/:id/express/price-offer`. Staff and Managers may read and
 * write the chats (gridgo-api `shop-team.js` `staffRouteAllowed`); a lower
 * price is the Owner's.
 */

import { apiRequest } from "@/lib/api/client";
import {
  mergeShopMessages,
  parseShopChatMessage,
  parseShopChatThread,
  parseShopInbox,
  type ShopChatMessage,
  type ShopChatThread,
  type ShopInbox,
} from "@/lib/shop-inbox";
import type { PriceReason } from "@/lib/express-price-bar";

const INBOX_PAGE = 100;
/** Pages the list reads before it stops; a shop past 300 open chats sees the newest. */
const INBOX_PAGES = 3;
const THREAD_PAGE = 100;

/** The shop's Express inbox, newest activity first, every page up to a bound. */
export async function listShopChats(): Promise<ShopInbox> {
  let offset = 0;
  let unreadCount = 0;
  const threads: ShopInbox["threads"] = [];
  for (let page = 0; page < INBOX_PAGES; page += 1) {
    const read = parseShopInbox(
      await apiRequest<unknown>(`/me/shop-chats?limit=${INBOX_PAGE}&offset=${offset}`),
    );
    if (page === 0) unreadCount = read.unreadCount;
    threads.push(...read.threads);
    if (read.nextOffset == null) return { threads, unreadCount, nextOffset: null };
    offset = read.nextOffset;
  }
  return { threads, unreadCount, nextOffset: offset };
}

/** GRIDGO's unread total over the whole inbox, from one small read (the rail's badge). */
export async function shopChatsUnread(): Promise<number> {
  return parseShopInbox(await apiRequest<unknown>("/me/shop-chats?limit=1")).unreadCount;
}

export type ShopClientChat = { chat: ShopChatThread | null; messages: ShopChatMessage[] };

/**
 * One order's conversation, every page in order. Each page read marks the
 * messages it returned as read, as the phone's read does.
 */
export async function getShopClientChat(orderId: string): Promise<ShopClientChat> {
  const path = `/orders/${encodeURIComponent(orderId)}/client-shop-chat`;
  let chat: ShopChatThread | null = null;
  let messages: ShopChatMessage[] = [];
  let after: string | null = null;
  for (;;) {
    const query: string = after
      ? `?limit=${THREAD_PAGE}&after=${encodeURIComponent(after)}`
      : `?limit=${THREAD_PAGE}`;
    const read = await apiRequest<{
      chat?: unknown;
      messages?: unknown;
      nextAfter?: unknown;
    }>(`${path}${query}`);
    chat ??= parseShopChatThread(read.chat);
    const page = Array.isArray(read.messages)
      ? read.messages
          .map(parseShopChatMessage)
          .filter((row): row is ShopChatMessage => row !== null)
      : [];
    messages = mergeShopMessages(messages, page);
    after = typeof read.nextAfter === "string" && read.nextAfter ? read.nextAfter : null;
    if (!after) return { chat, messages };
  }
}

/** Write to the client. GRIDGO masks contacts before anyone reads it. */
export async function postShopClientChat(
  orderId: string,
  body: string,
  attachmentFileIds: string[] = [],
): Promise<{ chat: ShopChatThread | null; message: ShopChatMessage | null }> {
  const posted = await apiRequest<{ chat?: unknown; message?: unknown }>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages`,
    {
      method: "POST",
      body: JSON.stringify(
        attachmentFileIds.length ? { body, attachmentFileIds } : { body },
      ),
    },
  );
  return {
    chat: parseShopChatThread(posted.chat),
    message: parseShopChatMessage(posted.message),
  };
}

/**
 * A new printing price: below the price in force it applies at once, above
 * the listed price it is the one card the client agrees to. GRIDGO decides
 * which by comparing.
 */
export async function sendExpressPriceOffer(
  orderId: string,
  offer: {
    printingMinor: number;
    reason?: PriceReason;
    note?: string;
    specialInstructionsRead?: boolean;
  },
): Promise<void> {
  await apiRequest(`/orders/${encodeURIComponent(orderId)}/express/price-offer`, {
    method: "POST",
    body: JSON.stringify(offer),
  });
}
