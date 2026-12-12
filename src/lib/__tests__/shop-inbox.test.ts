import { describe, expect, it } from "vitest";

import { formatPhp } from "@/lib/format";
import {
  closedLine,
  lastMessageLine,
  mergeShopMessages,
  parseShopChatMessage,
  parseShopChatThread,
  parseShopInbox,
  senderName,
  systemLine,
  unansweredLine,
  waitedFor,
} from "@/lib/shop-inbox";

const message = (over: Record<string, unknown> = {}) =>
  parseShopChatMessage({
    id: "m1",
    senderLabel: "Client",
    body: "Can you do glossy?",
    mine: false,
    createdAt: "2026-12-11T02:00:00.000Z",
    ...over,
  })!;

describe("shop inbox parsing", () => {
  it("reads GRIDGO's inbox defensively and keeps its order", () => {
    const inbox = parseShopInbox({
      threads: [
        {
          orderId: "ord_a",
          orderNumber: "GG-1042",
          status: "production",
          clientFirstName: "Ana",
          chat: { status: "open", closesAt: null },
          updatedAt: "2026-12-11T02:00:00.000Z",
          unread: 2,
          needsReply: true,
          unansweredSince: "2026-12-11T01:56:00.000Z",
          owner: { firstName: "Jen", mine: false },
          followedUpBy: [{ firstName: "Rico" }, {}],
          lastMessage: {
            id: "m",
            senderLabel: "Client",
            body: "Hi",
            createdAt: "2026-12-11T02:00:00.000Z",
          },
        },
        { orderNumber: "no id" },
        "nonsense",
      ],
      unreadCount: 2,
      nextOffset: 50,
    });
    expect(inbox.threads).toHaveLength(1);
    expect(inbox.threads[0]).toMatchObject({
      orderId: "ord_a",
      orderNumber: "GG-1042",
      clientFirstName: "Ana",
      open: true,
      unread: 2,
      needsReply: true,
      owner: { firstName: "Jen", mine: false },
      followedUpBy: ["Rico"],
    });
    expect(inbox.threads[0].lastMessage?.body).toBe("Hi");
    expect(inbox.unreadCount).toBe(2);
    expect(inbox.nextOffset).toBe(50);
    expect(parseShopInbox(null)).toEqual({
      threads: [],
      unreadCount: 0,
      nextOffset: null,
    });
  });

  it("names a teammate's message as the shop's own, and an unknown sender as GRIDGO", () => {
    const teammate = message({
      senderLabel: "Print shop",
      senderFirstName: "Jen",
      mine: false,
    });
    expect(teammate.senderLabel).toBe("Print shop");
    expect(senderName(teammate)).toBe("Jen");
    expect(senderName(message({ senderLabel: "Bogus" }))).toBe("GRIDGO");
    expect(senderName(message({ mine: true }))).toBeNull();
    expect(parseShopChatMessage({ id: "x" })).toBeNull();
  });

  it("keeps a price only on the event that carries it", () => {
    const offer = message({
      systemEvent: "price_offer",
      priceOffer: { id: "po", newPrice: { printingMinor: 65000 } },
      priceChange: { id: "pc", newPrintingMinor: 1 },
    });
    expect(offer.priceOffer).toEqual({ id: "po", newPrintingMinor: 65000 });
    expect(offer.priceChange).toBeNull();
    const lowered = message({
      systemEvent: "price_lowered",
      priceChange: { id: "pc", newPrintingMinor: 50000 },
    });
    expect(lowered.priceChange).toEqual({ id: "pc", newPrintingMinor: 50000 });
  });

  it("reads the chat projection, with typing and the price talk kept raw", () => {
    const chat = parseShopChatThread({
      status: "open",
      unread: 1,
      warning: "Keep it on GRIDGO.",
      typing: [{ firstName: "Ana", role: "client" }, { role: "client" }],
      priceDiscussion: { status: "discussing" },
    });
    expect(chat).toMatchObject({
      status: "open",
      unread: 1,
      warning: "Keep it on GRIDGO.",
    });
    expect(chat?.typing).toEqual([{ firstName: "Ana", role: "client" }]);
    expect(chat?.priceDiscussion).toEqual({ status: "discussing" });
    expect(parseShopChatThread({ status: "weird" })).toBeNull();
  });
});

describe("shop inbox lines", () => {
  const now = new Date("2026-12-11T02:00:00.000Z");

  it("says how long a client has waited in plain words", () => {
    expect(waitedFor("2026-12-11T01:59:40.000Z", now)).toBe("now");
    expect(waitedFor("2026-12-11T01:56:00.000Z", now)).toBe("4 min");
    expect(waitedFor("2026-12-10T23:00:00.000Z", now)).toBe("3 h");
    expect(waitedFor("2026-12-09T01:00:00.000Z", now)).toBe("2 days");
    expect(
      unansweredLine(
        { needsReply: true, unansweredSince: "2026-12-11T01:56:00.000Z" },
        now,
      ),
    ).toBe("No reply yet, 4 min");
    expect(unansweredLine({ needsReply: false, unansweredSince: null }, now)).toBeNull();
  });

  it("leads a teammate's last line with their name and says when a file stands in", () => {
    expect(
      lastMessageLine(
        message({
          senderLabel: "Print shop",
          senderFirstName: "Jen",
          body: "Ready na po",
        }),
      ),
    ).toBe("Jen: Ready na po");
    expect(lastMessageLine(message({ body: "", attachments: [{ fileId: "f" }] }))).toBe(
      "Sent a file",
    );
    expect(lastMessageLine(message({ body: "Call me [number hidden]" }))).toBe(
      "Call me number hidden",
    );
    expect(lastMessageLine(null)).toBeNull();
  });

  it("writes GRIDGO's price lines with money only when GRIDGO sent it", () => {
    expect(
      systemLine(
        message({
          systemEvent: "price_offer",
          mine: true,
          priceOffer: { id: "p", newPrice: { printingMinor: 65000 } },
        }),
        formatPhp,
      ),
    ).toBe("You asked for ₱650.00. Waiting for the client to agree.");
    expect(
      systemLine(
        message({
          systemEvent: "price_offer",
          senderFirstName: "Jen",
          senderLabel: "Print shop",
        }),
        formatPhp,
      ),
    ).toBe("Jen sent a price for the client to agree.");
    expect(
      systemLine(
        message({
          systemEvent: "price_lowered",
          mine: true,
          priceChange: { id: "c", newPrintingMinor: 50000 },
        }),
        formatPhp,
      ),
    ).toBe("You lowered the price to ₱500.00. It applies at once.");
  });

  it("merges pages by id, oldest first", () => {
    const a = message({ id: "a", createdAt: "2026-12-11T02:00:00.000Z" });
    const b = message({ id: "b", createdAt: "2026-12-11T01:00:00.000Z" });
    const a2 = message({
      id: "a",
      body: "edited",
      createdAt: "2026-12-11T02:00:00.000Z",
    });
    expect(mergeShopMessages([a], [b, a2]).map((m) => [m.id, m.body])).toEqual([
      ["b", "Can you do glossy?"],
      ["a", "edited"],
    ]);
  });

  it("explains a chat the shop cannot write in", () => {
    expect(closedLine("read_only")).toMatch(/closed/);
    expect(closedLine("unavailable")).toMatch(/opens when the order is accepted/);
  });
});
