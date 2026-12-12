/**
 * The shop's side of the client–shop order conversation (gridgo-api
 * `docs/ORDER_CLIENT_SHOP_CHAT_API.md`, "Express order chat and shared shop
 * inbox"). The only place the web reads `GET /me/shop-chats` and the shop's
 * own copy of a thread; Operations reads threads through
 * `src/lib/client-shop-chat.ts`.
 *
 * The words and rules mirror gridgo-supplier `lib/shopInbox.ts` and
 * `lib/clientChat.ts`:
 *
 * - **One inbox for the whole shop.** GRIDGO lists the Express chats; Owner,
 *   Managers and Staff all read it. A Regular order's conversation is opened
 *   from its ticket (`GET /orders/:id/client-shop-chat`).
 * - **Contacts are masked by GRIDGO before anyone reads them.** A number or
 *   link arrives as `[contact hidden]` / `[number hidden]`, the sender's own
 *   copy included. The web never masks or unmasks anything.
 * - **First names only.** GRIDGO sends the client's and each teammate's
 *   first name; nothing here guesses a surname.
 */

import { orderReference } from "@/lib/order-reference";

export type ShopChatStatus = "open" | "read_only" | "unavailable";
export type ShopChatSender = "Client" | "Print shop" | "GRIDGO";
export type ShopChatSystemEvent =
  "accepted" | "ready" | "price_discussion_started" | "price_offer" | "price_lowered";

const SENDERS: readonly ShopChatSender[] = ["Client", "Print shop", "GRIDGO"];
const SYSTEM_EVENTS: readonly ShopChatSystemEvent[] = [
  "accepted",
  "ready",
  "price_discussion_started",
  "price_offer",
  "price_lowered",
];

export type ShopChatAttachment = {
  fileId: string;
  contentType: string | null;
  size: number | null;
};

/** The printing price a sent card asks for; null when GRIDGO kept the figure back. */
export type ShopChatPriceOffer = { id: string; newPrintingMinor: number | null };

/** A lower price this line applied; never sent to Staff or Managers. */
export type ShopChatPriceChange = { id: string; newPrintingMinor: number };

export type ShopChatMessage = {
  id: string;
  senderLabel: ShopChatSender;
  /** Express: the teammate who wrote a shop message, or did what a system line says. */
  senderFirstName: string | null;
  systemEvent: ShopChatSystemEvent | null;
  priceOffer: ShopChatPriceOffer | null;
  priceChange: ShopChatPriceChange | null;
  /** Files GRIDGO withheld because they carried a number or a payment code. */
  hiddenAttachments: number;
  /** As GRIDGO masked it. Empty when a file is the whole message. */
  body: string;
  mine: boolean;
  createdAt: string;
  attachments: ShopChatAttachment[];
};

export type ShopChatTyping = { firstName: string; role: "client" | "supplier" };

/** The thread read's `chat`: the window, plus what the shop may need beside it. */
export type ShopChatThread = {
  status: ShopChatStatus;
  closesAt: string | null;
  unread: number;
  /** GRIDGO's own warning after repeated contact sharing, word for word. */
  warning: string | null;
  /** "Chat messages do not change the order", GRIDGO's own sentence. */
  reminder: string | null;
  typing: ShopChatTyping[];
  /** Raw; read through `src/lib/express-price-bar.ts`. */
  priceDiscussion: unknown;
};

export type ShopInboxThread = {
  orderId: string;
  orderNumber: string;
  /** The order's raw state. */
  status: string;
  clientFirstName: string;
  open: boolean;
  updatedAt: string | null;
  /** Client messages this person has not read. */
  unread: number;
  needsReply: boolean;
  unansweredSince: string | null;
  /** Who accepted the order and owns the chat. Null until someone accepts. */
  owner: { firstName: string; mine: boolean } | null;
  followedUpBy: string[];
  lastMessage: ShopChatMessage | null;
};

export type ShopInbox = {
  threads: ShopInboxThread[];
  /** Every unread client message across the shop's chats, for this person. */
  unreadCount: number;
  nextOffset: number | null;
};

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
const date = (value: unknown): string | null =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
const minor = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

function readStatus(value: unknown): ShopChatStatus | null {
  return value === "open" || value === "read_only" || value === "unavailable"
    ? value
    : null;
}

function parseAttachment(raw: unknown): ShopChatAttachment | null {
  const row = obj(raw);
  const fileId = text(row?.fileId);
  if (!row || !fileId) return null;
  return {
    fileId,
    contentType: text(row.contentType),
    size: typeof row.size === "number" && row.size > 0 ? row.size : null,
  };
}

/**
 * One message, or null when it is not one. An unknown sender is GRIDGO,
 * never a name, except an Express shop message, which carries its
 * teammate's first name and is the shop's own.
 */
export function parseShopChatMessage(raw: unknown): ShopChatMessage | null {
  const row = obj(raw);
  const id = text(row?.id);
  const createdAt = date(row?.createdAt);
  if (!row || !id || !createdAt) return null;
  const firstName = text(row.senderFirstName);
  const label = firstName
    ? "Print shop"
    : (SENDERS.find((sender) => sender === row.senderLabel) ?? "GRIDGO");
  const event = SYSTEM_EVENTS.find((value) => value === row.systemEvent) ?? null;
  const offer = event === "price_offer" ? obj(row.priceOffer) : null;
  const change = event === "price_lowered" ? obj(row.priceChange) : null;
  const offerId = text(offer?.id);
  const changeId = text(change?.id);
  const lowered = minor(change?.newPrintingMinor);
  return {
    id,
    senderLabel: label,
    senderFirstName: firstName,
    systemEvent: event,
    priceOffer: offerId
      ? { id: offerId, newPrintingMinor: minor(obj(offer?.newPrice)?.printingMinor) }
      : null,
    priceChange:
      changeId && lowered != null ? { id: changeId, newPrintingMinor: lowered } : null,
    hiddenAttachments: Array.isArray(row.hiddenAttachments)
      ? row.hiddenAttachments.length
      : 0,
    body: typeof row.body === "string" ? row.body : "",
    mine: row.mine === true,
    createdAt,
    attachments: Array.isArray(row.attachments)
      ? row.attachments
          .map(parseAttachment)
          .filter((item): item is ShopChatAttachment => item !== null)
      : [],
  };
}

function parseTyping(raw: unknown): ShopChatTyping | null {
  const row = obj(raw);
  const firstName = text(row?.firstName);
  if (!row || !firstName) return null;
  return { firstName, role: row.role === "client" ? "client" : "supplier" };
}

/** The thread read's `chat`, defensively; null when GRIDGO sent none. */
export function parseShopChatThread(raw: unknown): ShopChatThread | null {
  const row = obj(raw);
  const status = readStatus(row?.status);
  if (!row || !status) return null;
  return {
    status,
    closesAt: date(row.closesAt),
    unread: count(row.unread),
    warning: text(row.warning),
    reminder: text(row.reminder),
    typing: Array.isArray(row.typing)
      ? row.typing
          .map(parseTyping)
          .filter((item): item is ShopChatTyping => item !== null)
      : [],
    priceDiscussion: row.priceDiscussion ?? null,
  };
}

function parseInboxThread(raw: unknown): ShopInboxThread | null {
  const row = obj(raw);
  const orderId = text(row?.orderId);
  if (!row || !orderId) return null;
  const owner = obj(row.owner);
  const ownerName = text(owner?.firstName);
  return {
    orderId,
    orderNumber: text(row.orderNumber) ?? orderId,
    status: text(row.status) ?? "",
    clientFirstName: text(row.clientFirstName) ?? "Client",
    open: obj(row.chat)?.status === "open",
    updatedAt: date(row.updatedAt),
    unread: count(row.unread),
    needsReply: row.needsReply === true,
    unansweredSince: date(row.unansweredSince),
    owner: ownerName ? { firstName: ownerName, mine: owner?.mine === true } : null,
    followedUpBy: Array.isArray(row.followedUpBy)
      ? row.followedUpBy
          .map((person) => text(obj(person)?.firstName))
          .filter((name): name is string => name !== null)
      : [],
    lastMessage: parseShopChatMessage(row.lastMessage),
  };
}

/** `GET /me/shop-chats`, defensively. */
export function parseShopInbox(raw: unknown): ShopInbox {
  const body = obj(raw) ?? {};
  return {
    threads: Array.isArray(body.threads)
      ? body.threads
          .map(parseInboxThread)
          .filter((row): row is ShopInboxThread => row !== null)
      : [],
    unreadCount: count(body.unreadCount),
    nextOffset:
      typeof body.nextOffset === "number" && body.nextOffset > 0 ? body.nextOffset : null,
  };
}

/** GRIDGO's order number when it has one, else the short reference. */
export function threadReference(
  thread: Pick<ShopInboxThread, "orderId" | "orderNumber">,
): string {
  return thread.orderNumber !== thread.orderId
    ? thread.orderNumber
    : (orderReference(thread.orderId) ?? thread.orderNumber);
}

/** A minute count that reads like a person said it: "now", "1 min", "2 h". */
export function waitedFor(since: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day" : `${days} days`;
}

/** "No reply yet, 4 min", while a client message waits for a person's answer. */
export function unansweredLine(
  thread: Pick<ShopInboxThread, "needsReply" | "unansweredSince">,
  now: Date = new Date(),
): string | null {
  if (!thread.needsReply) return null;
  return thread.unansweredSince
    ? `No reply yet, ${waitedFor(thread.unansweredSince, now)}`
    : "No reply yet";
}

/**
 * The last line of a list row. A teammate's message leads with their first
 * name ("Jen: Ready na po"); the client's stands alone. A system line or a
 * withheld file says so plainly.
 */
export function lastMessageLine(message: ShopChatMessage | null): string | null {
  if (!message) return null;
  const sender =
    message.senderLabel === "Print shop" &&
    message.senderFirstName &&
    !message.systemEvent
      ? message.senderFirstName
      : message.senderLabel === "GRIDGO"
        ? "GRIDGO"
        : null;
  const body = message.body
    .replace(/\[(number|contact) hidden\]/g, "number hidden")
    .trim();
  const line =
    body ||
    (message.attachments.length
      ? "Sent a file"
      : message.hiddenAttachments
        ? "A file was hidden"
        : "");
  if (!line) return null;
  return sender ? `${sender}: ${line}` : line;
}

/** Who wrote a bubble, in the shop's words; null for this person's own. */
export function senderName(message: ShopChatMessage): string | null {
  if (message.mine) return null;
  if (message.senderLabel === "Print shop") return message.senderFirstName ?? "Your shop";
  return message.senderLabel;
}

/** A line GRIDGO wrote, in the shop's words. Money only when GRIDGO sent it. */
export function systemLine(
  message: ShopChatMessage,
  formatMoney: (minor: number) => string,
): string {
  const who = message.mine ? "You" : (message.senderFirstName ?? "Your shop");
  switch (message.systemEvent) {
    case "accepted":
      return message.body || `${who} accepted the order`;
    case "ready":
      return message.body || `${who} marked it ready`;
    case "price_discussion_started":
      return `${who} started a price talk with the client.`;
    case "price_offer": {
      const price = message.priceOffer?.newPrintingMinor;
      return price != null
        ? `${who} asked for ${formatMoney(price)}. Waiting for the client to agree.`
        : `${who} sent a price for the client to agree.`;
    }
    case "price_lowered": {
      const price = message.priceChange?.newPrintingMinor;
      return price != null
        ? `${who} lowered the price to ${formatMoney(price)}. It applies at once.`
        : `${who} lowered the price. It applies at once.`;
    }
    default:
      return message.body;
  }
}

/** Keep the newest copy of each message, oldest first. */
export function mergeShopMessages(
  current: readonly ShopChatMessage[],
  incoming: readonly ShopChatMessage[],
): ShopChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** The one sentence under the composer when the shop cannot write. */
export function closedLine(status: ShopChatStatus): string {
  return status === "read_only"
    ? "This chat is closed. The messages stay with the order."
    : "This chat opens when the order is accepted.";
}
