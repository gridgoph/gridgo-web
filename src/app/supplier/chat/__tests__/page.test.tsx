// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SupplierChatPage from "@/app/supplier/chat/page";
import * as apiClient from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import type { SupportChatEvent } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

vi.stubGlobal("React", React);

const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.value),
}));

const {
  getSupportChatMe,
  getSupportChatThread,
  openSupportChatThread,
  sendSupportChatMessage,
  markSupportChatRead,
  deleteSupportChatThread,
  streamHandlers,
} = vi.hoisted(() => ({
  getSupportChatMe: vi.fn(),
  getSupportChatThread: vi.fn(),
  openSupportChatThread: vi.fn(),
  sendSupportChatMessage: vi.fn(),
  markSupportChatRead: vi.fn(),
  deleteSupportChatThread: vi.fn(),
  streamHandlers: {
    current: null as null | { onEvent: (event: SupportChatEvent) => void },
  },
}));

vi.mock("@/lib/api/support-chat-party", () => ({
  getSupportChatMe,
  getSupportChatThread,
  openSupportChatThread,
  sendSupportChatMessage,
  markSupportChatRead,
  deleteSupportChatThread,
}));

vi.mock("@/lib/api/shop-chats", () => ({
  listShopChats: vi.fn(async () => ({ threads: [], unreadCount: 0, nextOffset: null })),
  shopChatsUnread: vi.fn(async () => 0),
  getShopClientChat: vi.fn(),
  postShopClientChat: vi.fn(),
  sendExpressPriceOffer: vi.fn(),
}));

vi.mock("@/lib/api/support-chat", () => ({
  openSupportChatStream: (handlers: { onEvent: (event: SupportChatEvent) => void }) => {
    streamHandlers.current = handlers;
    return { close: vi.fn() };
  },
}));

const thread = {
  id: "thread-1",
  partyUserId: "shop",
  partyRole: "supplier" as const,
  partyName: "North Press",
  lastMessageAt: "2026-09-21T03:00:00.000Z",
  lastMessagePreview: "Where is the payout?",
  lastMessageSenderRole: "supplier" as const,
  unreadCount: 1,
  createdAt: "2026-09-21T03:00:00.000Z",
  updatedAt: "2026-09-21T03:00:00.000Z",
};

const shopMessage = {
  id: "m1",
  threadId: thread.id,
  senderUserId: "shop",
  senderRole: "supplier" as const,
  senderName: "North Press",
  body: "Where is the payout?",
  createdAt: "2026-09-21T03:00:00.000Z",
  mine: true,
};

afterEach(() => {
  cleanup();
  streamHandlers.current = null;
});

beforeEach(() => {
  query.value = "";
  window.history.replaceState(null, "", "/supplier/chat");
  vi.spyOn(apiClient, "listJobs").mockResolvedValue([]);
  vi.spyOn(apiClient, "getFileDownloadUrl").mockResolvedValue(
    "https://files.test/photo.jpg",
  );
  getSupportChatMe.mockReset();
  getSupportChatThread.mockReset();
  openSupportChatThread.mockReset();
  sendSupportChatMessage.mockReset();
  markSupportChatRead.mockReset();
  deleteSupportChatThread.mockReset();
  deleteSupportChatThread.mockResolvedValue(undefined);
  getSupportChatMe.mockResolvedValue({
    thread,
    threads: [thread],
    messages: [],
    unreadCount: 1,
  });
  getSupportChatThread.mockResolvedValue({
    thread: { ...thread, unreadCount: 0 },
    messages: [shopMessage],
  });
  markSupportChatRead.mockResolvedValue({
    thread: { ...thread, unreadCount: 0 },
    unreadCount: 0,
  });
});

describe("supplier chat", () => {
  it("lists this shop's Operations conversations and a New chat control", async () => {
    render(<SupplierChatPage />);
    expect(await screen.findByRole("heading", { name: "GRIDGO" })).toBeTruthy();
    expect(screen.getByText("Where is the payout?")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New chat" }).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Message GRIDGO Operations")).toBeNull();
  });

  it("opens a thread, marks it read, and shows the composer", async () => {
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    expect(screen.getByLabelText("Message GRIDGO Operations")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getAllByText("Where is the payout?")).toHaveLength(2);
    });
    await waitFor(() => {
      expect(getSupportChatThread).toHaveBeenCalledWith("thread-1");
      expect(markSupportChatRead).toHaveBeenCalledWith("thread-1");
    });
  });

  it("starts a new chat and lands in that conversation", async () => {
    getSupportChatMe.mockResolvedValue({
      thread: null,
      threads: [],
      messages: [],
      unreadCount: 0,
    });
    const draft = {
      ...thread,
      id: "thread-new",
      lastMessageAt: null,
      lastMessagePreview: null,
      unreadCount: 0,
    };
    openSupportChatThread.mockResolvedValue({ thread: draft });
    getSupportChatThread.mockResolvedValue({ thread: draft, messages: [] });
    render(<SupplierChatPage />);
    fireEvent.click((await screen.findAllByRole("button", { name: "New chat" }))[0]!);
    await waitFor(() => {
      expect(openSupportChatThread).toHaveBeenCalled();
    });
    expect(await screen.findByLabelText("Message GRIDGO Operations")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "No messages yet" })).toBeTruthy();
  });

  it("sends into the open conversation", async () => {
    sendSupportChatMessage.mockResolvedValue({
      thread: { ...thread, unreadCount: 0, lastMessagePreview: "Send the receipt." },
      message: {
        id: "m2",
        threadId: thread.id,
        senderUserId: "shop",
        senderRole: "supplier",
        body: "Send the receipt.",
        createdAt: "2026-09-21T03:01:00.000Z",
        mine: true,
      },
    });
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const composer = await screen.findByLabelText("Message GRIDGO Operations");
    fireEvent.change(composer, { target: { value: "Send the receipt." } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(sendSupportChatMessage).toHaveBeenCalledWith(
        "Send the receipt.",
        "thread-1",
      );
      expect(screen.getAllByText("Send the receipt.").length).toBeGreaterThan(0);
    });
  });

  it("shows an empty history", async () => {
    getSupportChatMe.mockResolvedValue({
      thread: null,
      threads: [],
      messages: [],
      unreadCount: 0,
    });
    render(<SupplierChatPage />);
    expect(
      await screen.findByText(
        "No chats with GRIDGO yet. Start one about a job, a payout or anything else.",
      ),
    ).toBeTruthy();
  });

  it("shows an error and retries the inbox", async () => {
    getSupportChatMe.mockRejectedValueOnce(new ApiError(500, { error: "unavailable" }));
    render(<SupplierChatPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Could not open Operations/,
    );
    getSupportChatMe.mockResolvedValue({
      thread: null,
      threads: [],
      messages: [],
      unreadCount: 0,
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/No chats with GRIDGO yet/)).toBeTruthy();
  });

  it("keeps the draft and shows an error when sending fails", async () => {
    sendSupportChatMessage.mockRejectedValue(new ApiError(500, { error: "unavailable" }));
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const composer = await screen.findByLabelText("Message GRIDGO Operations");
    fireEvent.change(composer, { target: { value: "Still waiting." } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Could not send that message/,
    );
    expect(composer).toHaveValue("Still waiting.");
  });

  it("disables the composer while a message is sending", async () => {
    let resolveSend: (value: unknown) => void = () => {};
    sendSupportChatMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSend = resolve;
        }),
    );
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const composer = await screen.findByLabelText("Message GRIDGO Operations");
    fireEvent.change(composer, { target: { value: "On my way." } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const sending = await screen.findByRole("button", { name: "Sending…" });
    expect(sending).toBeDisabled();
    expect(composer).toBeDisabled();
    resolveSend({
      thread,
      message: {
        id: "m3",
        threadId: thread.id,
        senderUserId: "shop",
        senderRole: "supplier",
        body: "On my way.",
        createdAt: "2026-09-21T03:02:00.000Z",
        mine: true,
      },
    });
    expect(await screen.findByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("appends a live Operations reply and marks it read", async () => {
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    await screen.findByLabelText("Message GRIDGO Operations");
    await waitFor(() => expect(markSupportChatRead).toHaveBeenCalled());
    markSupportChatRead.mockClear();
    streamHandlers.current?.onEvent({
      type: "message",
      thread: { ...thread, lastMessagePreview: "Sent this morning.", unreadCount: 1 },
      message: {
        id: "m-ops",
        threadId: thread.id,
        senderUserId: "ops",
        senderRole: "ops_admin",
        senderName: "Desk Agent",
        body: "Sent this morning.",
        createdAt: "2026-09-21T04:00:00.000Z",
        mine: false,
      },
    });
    const reply = await screen.findByText("Sent this morning.");
    expect(reply.closest("[data-testid=chat-bubble]")).toHaveAttribute(
      "data-side",
      "theirs",
    );
    expect(screen.queryByText("Desk Agent")).toBeNull();
    await waitFor(() => expect(markSupportChatRead).toHaveBeenCalledWith("thread-1"));
  });

  it("places an incoming bubble on the left and an outgoing bubble on the right", async () => {
    getSupportChatThread.mockResolvedValue({
      thread: { ...thread, unreadCount: 0 },
      messages: [
        shopLine({
          id: "in",
          body: "We are looking.",
          mine: false,
          createdAt: "2026-09-21T03:00:00.000Z",
        }),
        shopLine({
          id: "out",
          body: "Where is the payout?",
          mine: true,
          createdAt: "2026-09-21T03:05:00.000Z",
        }),
      ],
    });
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const log = await screen.findByRole("log", {
      name: "Messages with GRIDGO Operations",
    });
    const bubbles = await within(log).findAllByTestId("chat-bubble");
    expect(bubbles).toHaveLength(2);
    expect(bubbles[0]).toHaveAttribute("data-side", "theirs");
    expect(bubbles[0]).toHaveClass("self-start");
    expect(bubbles[0]).toHaveTextContent("We are looking.");
    expect(bubbles[1]).toHaveAttribute("data-side", "mine");
    expect(bubbles[1]).toHaveClass("self-end", "bg-action-yellow");
    expect(bubbles[1]).toHaveTextContent("Where is the payout?");
  });

  it("draws GRIDGO's replies like every other chat on Messages, never naming the agent", async () => {
    getSupportChatThread.mockResolvedValue({
      thread: { ...thread, unreadCount: 0 },
      messages: [
        shopLine({
          id: "a",
          body: "We are looking.",
          mine: false,
          createdAt: "2026-09-21T03:00:00.000Z",
        }),
        shopLine({
          id: "b",
          body: "Still checking.",
          mine: false,
          createdAt: "2026-09-21T03:05:00.000Z",
        }),
      ],
    });
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const log = await screen.findByRole("log", {
      name: "Messages with GRIDGO Operations",
    });
    const bubbles = await within(log).findAllByTestId("chat-bubble");
    expect(bubbles).toHaveLength(2);
    for (const bubble of bubbles) {
      expect(bubble).toHaveAttribute("data-side", "theirs");
      expect(within(bubble).getByText("GRIDGO Operations")).toHaveClass("sr-only");
    }
    expect(screen.queryByText("Desk Agent")).toBeNull();
  });

  it("renders a photo in the bubble", async () => {
    getSupportChatThread.mockResolvedValue({
      thread: { ...thread, unreadCount: 0 },
      messages: [
        shopLine({
          id: "photo",
          body: "",
          mine: false,
          createdAt: "2026-09-21T03:00:00.000Z",
          attachments: [{ fileId: "file_photo", originalFilename: "proof.jpg" }],
        }),
      ],
    });
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const log = await screen.findByRole("log", {
      name: "Messages with GRIDGO Operations",
    });
    const bubble = await within(log).findByTestId("chat-bubble");
    fireEvent.click(await within(bubble).findByRole("img", { name: "proof.jpg" }));
    expect(await screen.findByRole("img", { name: "proof.jpg preview" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("150%")).toBeTruthy();
  });

  it("shows a date chip when a new day starts", async () => {
    const today = new Date();
    today.setHours(15, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    getSupportChatThread.mockResolvedValue({
      thread: { ...thread, unreadCount: 0 },
      messages: [
        shopLine({
          id: "y",
          body: "Noted yesterday.",
          mine: false,
          createdAt: yesterday.toISOString(),
        }),
        shopLine({
          id: "t",
          body: "Noted today.",
          mine: true,
          createdAt: today.toISOString(),
        }),
      ],
    });
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    const chips = await screen.findAllByTestId("chat-day");
    expect(chips.map((chip) => chip.textContent)).toEqual([
      formatDate(yesterday.toISOString()),
      "Today",
    ]);
  });

  it("keeps Operations and Send outside the scrolling messages", async () => {
    render(<SupplierChatPage />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Where is the payout\?/,
      }),
    );
    await screen.findByTestId("chat-bubble");
    const transcript = screen
      .getByRole("log", { name: "Messages with GRIDGO Operations" })
      .closest("[data-slot=scroll-area]")!;
    expect(transcript.contains(screen.getByRole("button", { name: "Send" }))).toBe(false);
    expect(transcript.contains(screen.getByLabelText("Message GRIDGO Operations"))).toBe(
      false,
    );
    expect(
      screen
        .getAllByRole("heading", { name: "GRIDGO Operations" })
        .every((name) => !transcript.contains(name)),
    ).toBe(true);
    expect(transcript.closest(".grid")).toHaveClass("min-h-0", "flex-1");
    expect(transcript.closest(".grid")).not.toHaveClass("lg:min-h-[36rem]");
    expect(transcript.closest("section")).not.toHaveClass("min-h-[28rem]");
  });

  it("lets the shop choose how many conversations show on one page", async () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      ...thread,
      id: `thread-${index}`,
      lastMessagePreview: `Preview ${index}`,
    }));
    getSupportChatMe.mockResolvedValue({
      thread: many[0],
      threads: many,
      messages: [],
      unreadCount: 0,
    });
    render(<SupplierChatPage />);
    expect(
      await screen.findByRole("button", {
        name: /^GRIDGO Operations, Support, Preview 0(,|$)/,
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /^GRIDGO Operations, Support, Preview 8(,|$)/,
      }),
    ).toBeNull();
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(
      screen.getByRole("button", { name: /^GRIDGO Operations, Support, Preview 8(,|$)/ }),
    ).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Conversations per page" }), {
      target: { value: "16" },
    });
    expect(screen.getByText("Page 1 of 1")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /^GRIDGO Operations, Support, Preview 0(,|$)/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /^GRIDGO Operations, Support, Preview 8(,|$)/ }),
    ).toBeTruthy();
  });
});

function shopLine({
  id,
  body,
  mine,
  createdAt,
  attachments,
}: {
  id: string;
  body: string;
  mine: boolean;
  createdAt: string;
  attachments?: { fileId: string; originalFilename?: string }[];
}) {
  return {
    id,
    threadId: thread.id,
    senderUserId: mine ? "shop" : "ops",
    senderRole: mine ? ("supplier" as const) : ("ops_admin" as const),
    senderName: mine ? "North Press" : "Desk Agent",
    body,
    createdAt,
    mine,
    attachments,
  };
}

it("adopts a second conversation query without remounting the chat", async () => {
  window.history.replaceState(null, "", "/supplier/chat?thread=thread-1");
  query.value = "thread=thread-1";
  const view = render(<SupplierChatPage />);
  await waitFor(() => expect(getSupportChatThread).toHaveBeenCalledWith("thread-1"));
  query.value = "thread=thread-2";
  window.history.replaceState(null, "", "/supplier/chat?thread=thread-2");
  view.rerender(<SupplierChatPage />);
  await waitFor(() => expect(getSupportChatThread).toHaveBeenCalledWith("thread-2"));
});

it("keeps the conversation URL aligned with manual selection and returning to the inbox", async () => {
  render(<SupplierChatPage />);
  fireEvent.click(
    await screen.findByRole("button", {
      name: /^GRIDGO Operations, Support, Where is the payout\?/,
    }),
  );
  await screen.findByLabelText("Message GRIDGO Operations");
  expect(new URLSearchParams(window.location.search).get("thread")).toBe("thread-1");
  fireEvent.click(screen.getByRole("button", { name: "All messages" }));
  expect(new URLSearchParams(window.location.search).get("thread")).toBeNull();
});
