import { apiRequest, shopRequestInit, type ShopRequest } from "./client";
import { parseShopInbox, type ShopInboxThread } from "@/lib/shop-inbox";
import type { ShopRole } from "./types";

export type Peer = {
  threadId: string;
  firstName: string;
  role: ShopRole;
  photoFileId: string | null;
  online: boolean;
  lastActiveAt: string | null;
  unread: number;
};
export type TeamMessage = {
  id: string;
  body: string;
  senderFirstName: string;
  mine: boolean;
  createdAt: string;
};
type TeamRow = {
  type: "team";
  threadId: string;
  kind: "group" | "direct";
  lastMessage: TeamMessage;
  updatedAt: string;
  unread: number;
};
export type ClientRow = ShopInboxThread & { type: "client" };
export type TeamInbox = {
  group: { threadId: "group"; unread: number };
  members: Peer[];
  threads: (ClientRow | TeamRow)[];
  unreadCount: number;
  clientUnreadCount: number;
  teamUnreadCount: number;
};
type Page = Omit<TeamInbox, "threads"> & {
  threads: (TeamRow | { type: "client" })[];
  nextOffset: number | null;
};

function request<T>(scope: ShopRequest, path: string, body?: object) {
  return apiRequest<T>("/me/team-chats" + path, {
    ...shopRequestInit(scope),
    ...(body && { method: "POST", body: JSON.stringify(body) }),
  });
}

async function inbox(scope: ShopRequest, full: boolean): Promise<TeamInbox> {
  let offset = 0;
  const threads = new Map<string, TeamRow | ClientRow>();
  for (;;) {
    const page: Page = await request(
      scope,
      "?filter=all&limit=" + (full ? 100 : 1) + "&offset=" + offset,
    );
    scope.signal.throwIfAborted();
    for (const row of page.threads) {
      if (row.type === "team") threads.set("team:" + row.threadId, row);
      else if (row.type === "client") {
        const client = parseShopInbox({ threads: [row] }).threads[0];
        if (client)
          threads.set("client:" + client.orderId, { ...client, type: "client" });
      }
    }
    if (!full || page.nextOffset === null) {
      // The last page carries the freshest roster. Drop removed peers even
      // when the first pages still listed their conversations.
      const allowed = new Set(["group", ...page.members.map((p) => p.threadId)]);
      return {
        ...page,
        threads: [...threads.values()].filter(
          (t) => t.type === "client" || allowed.has(t.threadId),
        ),
      };
    }
    if (!Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset)
      throw new Error("Invalid inbox offset");
    offset = page.nextOffset;
  }
}
export const teamInbox = (scope: ShopRequest) => inbox(scope, true);
export const teamSummary = (scope: ShopRequest) => inbox(scope, false);
export const teamPresence = (scope: ShopRequest) =>
  request<{ lastActiveAt: string }>(scope, "/presence", {});

const path = (threadId: string) => "/" + encodeURIComponent(threadId);
export const sendTeamMessage = (scope: ShopRequest, id: string, body: string) =>
  request<{ message: TeamMessage }>(scope, path(id) + "/messages", { body: body.trim() });
export const markTeamRead = (scope: ShopRequest, id: string, messageId: string) =>
  request<{ ok: true }>(scope, path(id) + "/read", { messageId });

export async function teamMessages(scope: ShopRequest, threadId: string, after?: string) {
  const messages: TeamMessage[] = [];
  for (;;) {
    const query = "?limit=100" + (after ? "&after=" + encodeURIComponent(after) : "");
    const page = await request<{
      threadId: string;
      messages: TeamMessage[];
      nextAfter: string | null;
    }>(scope, path(threadId) + query);
    scope.signal.throwIfAborted();
    if (page.threadId !== threadId) throw new Error("Unexpected team thread");
    messages.push(...page.messages);
    if (page.nextAfter === null) return messages;
    if (
      !page.nextAfter ||
      page.nextAfter === after ||
      page.nextAfter !== page.messages.at(-1)?.id
    )
      throw new Error("Invalid team cursor");
    after = page.nextAfter;
  }
}
