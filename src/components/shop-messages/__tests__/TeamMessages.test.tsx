// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { useNavCounts } from "@/lib/live/useNavCounts";
import { TeamProvider } from "../TeamProvider";
import Messages from "@/app/supplier/chat/page";
import { teamInbox, teamMessages } from "@/lib/api/team-chats";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/supplier/chat",
  useRouter: () => ({}),
}));
const at = new Date().toISOString();
const line = {
  id: "first",
  senderFirstName: "Former",
  mine: false,
  body: "Paper ordered",
  createdAt: at,
};
const client = {
  type: "client",
  orderId: "job",
  clientFirstName: "Guest",
  needsReply: true,
  owner: { firstName: "Lead", mine: false },
  unread: 1,
  updatedAt: at,
  chat: { status: "open" },
};
const roster = {
  group: { threadId: "group", unread: 2 },
  members: ["Crew", "Lead"].map((firstName, i) => ({
    firstName,
    role: i ? "owner" : "staff",
    threadId: "peer" + i,
    online: !i,
    lastActiveAt: i ? null : at,
    photoFileId: null,
    unread: i ? 0 : 1,
  })),
  threads: [
    client,
    {
      type: "team",
      threadId: "peer0",
      kind: "direct",
      lastMessage: line,
      updatedAt: at,
      unread: 1,
    },
  ],
  nextOffset: null,
  unreadCount: 4,
  clientUnreadCount: 1,
  teamUnreadCount: 3,
};
let observe: () => void;
let removed = false;
let refused = false;
async function defaultFetch(url: string, init: RequestInit) {
  const { pathname, searchParams } = new URL(url, location.href);
  if (pathname === "/me/team-chats")
    return refused
      ? Response.json({ error: "not_found" }, { status: 404 })
      : Response.json(removed ? { ...roster, members: [], threads: [client] } : roster);
  if (pathname.endsWith("/presence")) return Response.json({ lastActiveAt: at });
  if (pathname.endsWith("/read")) return Response.json({ ok: true });
  if (pathname.endsWith("/messages"))
    return Response.json({
      message: { ...line, id: "sent", body: JSON.parse(init.body as string).body },
    });
  if (pathname.startsWith("/me/team-chats/"))
    return Response.json({
      threadId: pathname.split("/").at(-1),
      messages: searchParams.has("after") ? [] : [line],
      nextAfter: null,
    });
  return Response.json({ threads: [], jobs: [], nextOffset: null });
}
const fetcher = vi.fn(defaultFetch);
function calls(part: string) {
  return fetcher.mock.calls.filter(([url]) => url.includes(part));
}
function Badge() {
  return <output>{useNavCounts()["shop-chats-unread"]} total</output>;
}
function tree(account = "me", mode = "staff", shopId = "selected") {
  return (
    <ShopAccessProvider
      accountId={account}
      shop={{
        id: shopId,
        name: "Workshop",
        role: mode === "manager" ? "manager" : "staff",
        status: "active",
        worker:
          mode === "worker"
            ? { name: "Worker", pinStaffId: "w", role: "staff" }
            : undefined,
      }}
    >
      <DesignPreview.Provider value={mode === "ordinary" ? null : "supplier"}>
        <TeamProvider messages>
          <Badge />
          <Messages />
        </TeamProvider>
      </DesignPreview.Provider>
    </ShopAccessProvider>
  );
}
beforeEach(() => {
  vi.stubGlobal("React", React);
  fetcher.mockImplementation(defaultFetch);
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: unknown[]) => void) {
        observe = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  history.replaceState(null, "", "/supplier/chat");
  removed = false;
  refused = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const bubbles = async () =>
  within(await screen.findByRole("group", { name: "Team conversations" })).getAllByRole(
    "button",
  );

it("keeps server order, assignment, the yellow dot and combined badge across filters", async () => {
  render(tree());
  const buttons = await bubbles();
  expect(buttons.map((b) => b.textContent)).toEqual([
    "2TeamGroup",
    "C1CrewStaff",
    "LLeadOwner",
  ]);
  expect(screen.getAllByRole("img", { name: "Online" })).toHaveLength(1);
  expect(screen.getByText("4 total")).toBeVisible();
  expect(screen.getByRole("img", { name: "Needs reply" })).toBeVisible();
  expect(screen.getByText(/Accepted by Lead/)).toBeVisible();
  expect(
    screen.getByText("CLIENT").compareDocumentPosition(screen.getByText("TEAM")) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clients" }));
  expect(screen.queryByText("TEAM")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Team" }));
  expect(screen.queryByText("CLIENT")).toBeNull();
  fireEvent.click(screen.getByText("New message to a team member"));
  fireEvent.click(screen.getByText("Crew · Staff"));
  expect(await screen.findByText("Private message · staff")).toBeVisible();
  expect(calls("/client-shop-chat")).toHaveLength(0);
});
it("only acknowledges a displayed group cursor in this shop, never the inbox preview", async () => {
  render(tree());
  fireEvent.click((await bubbles())[0]);
  expect(await screen.findByText("Former")).toBeVisible();
  expect(calls("/read")).toHaveLength(0);
  act(() => observe());
  await waitFor(() => expect(calls("/group/read")).toHaveLength(1));
  const init = calls("/group/read")[0][1];
  expect(init.headers).toMatchObject({
    "X-GRIDGO-Shop-Id": "selected",
    "X-GRIDGO-Role": "supplier",
  });
  expect(JSON.parse(init.body as string)).toEqual({ messageId: "first" });
  expect(calls("/peer0/read")).toHaveLength(0);
});
it("sends trimmed private text and reads after the last displayed id", async () => {
  render(tree());
  fireEvent.click((await bubbles())[1]);
  await screen.findByText("Former");
  const field = screen.getByLabelText("Team message");
  expect(field).toHaveAttribute("maxLength", "1000");
  fireEvent.change(field, { target: { value: "  Ready  " } });
  fireEvent.click(screen.getByText("Send"));
  await waitFor(() => expect(calls("after=first")).toHaveLength(1));
  expect(JSON.parse(calls("/peer0/messages")[0][1].body as string)).toEqual({
    body: "Ready",
  });
  expect(calls("/group/messages")).toHaveLength(0);
  expect(field).toHaveValue("");
});
it("drops an open DM and its draft when a peer disappears or access ends", async () => {
  render(tree());
  fireEvent.click((await bubbles())[1]);
  await screen.findByText("Former");
  fireEvent.change(screen.getByLabelText("Team message"), {
    target: { value: "private draft" },
  });
  removed = true;
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(screen.queryByText("Crew")).toBeNull());
  expect(screen.queryByLabelText("Team message")).toBeNull();
  expect(screen.queryByText("Former")).toBeNull();
  refused = true;
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(screen.queryByText("Group")).toBeNull());
  await waitFor(() => expect(calls("/me/shop-chats").length).toBeGreaterThan(0));
  expect(screen.queryByText("4 total")).toBeNull();
});
it("closes the old thread across role and account changes", async () => {
  const view = render(tree());
  fireEvent.click((await bubbles())[0]);
  await screen.findByText("Former");
  view.rerender(tree("me", "manager"));
  expect(screen.queryByText("Former")).toBeNull();
  fireEvent.click((await bubbles())[1]);
  await screen.findByText("Former");
  view.rerender(tree("other"));
  expect(screen.queryByText("Former")).toBeNull();
});
it.each(["worker", "ordinary"])("keeps the ordinary inbox for %s", async (mode) => {
  render(tree("me", mode));
  await waitFor(() => expect(calls("/me/shop-chats").length).toBeGreaterThan(0));
  expect(calls("/me/team-chats")).toHaveLength(0);
});
it("renews presence only while visible and clears the feed on background", async () => {
  vi.useFakeTimers();
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  render(tree());
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(calls("/presence")).toHaveLength(2);
  hidden = true;
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.queryByText("Group")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(120_000));
  expect(calls("/presence")).toHaveLength(2);
  hidden = false;
  fireEvent(document, new Event("visibilitychange"));
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(calls("/presence")).toHaveLength(3);
});
it("uses the latest roster across inbox pages and follows delivery cursors", async () => {
  const scope = { shopId: "selected", signal: new AbortController().signal };
  fetcher
    .mockResolvedValueOnce(Response.json({ ...roster, nextOffset: 2 }))
    .mockResolvedValueOnce(Response.json({ ...roster, members: [], threads: [] }));
  expect((await teamInbox(scope)).threads.map((row) => row.type)).toEqual(["client"]);
  expect(calls("offset=2")).toHaveLength(1);
  fetcher
    .mockResolvedValueOnce(
      Response.json({ threadId: "group", messages: [line], nextAfter: "first" }),
    )
    .mockResolvedValueOnce(
      Response.json({
        threadId: "group",
        messages: [{ ...line, id: "last" }],
        nextAfter: null,
      }),
    );
  expect((await teamMessages(scope, "group")).map((m) => m.id)).toEqual([
    "first",
    "last",
  ]);
  expect(calls("after=first")).toHaveLength(1);
});
it("drops a pending delivery on a selected shop change", async () => {
  const view = render(tree());
  const buttons = await bubbles();
  let resolve!: (r: Response) => void;
  fetcher.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  fireEvent.click(buttons[1]);
  await waitFor(() => expect(calls("/peer0?")).toHaveLength(1));
  view.rerender(tree("me", "staff", "another"));
  await act(async () =>
    resolve(Response.json({ threadId: "peer0", messages: [line], nextAfter: null })),
  );
  expect(screen.queryByText("Former")).toBeNull();
  expect(calls("/read")).toHaveLength(0);
  expect(calls("/presence").at(-1)?.[1].headers).toMatchObject({
    "X-GRIDGO-Shop-Id": "another",
  });
});
it("retains the draft after throttling and closes the thread after a denied send", async () => {
  render(tree());
  fireEvent.click((await bubbles())[0]);
  await screen.findByText("Former");
  const field = screen.getByLabelText("Team message");
  fireEvent.change(field, { target: { value: "retry this" } });
  fetcher.mockResolvedValueOnce(
    Response.json({ error: "too_many_requests" }, { status: 429 }),
  );
  fireEvent.click(screen.getByText("Send"));
  await screen.findByText(/Too many messages/);
  expect(field).toHaveValue("retry this");
  await waitFor(() => expect(calls("after=first")).toHaveLength(1));
  fetcher.mockResolvedValueOnce(Response.json({ error: "not_found" }, { status: 404 }));
  fireEvent.click(screen.getByText("Send"));
  await waitFor(() => expect(screen.queryByLabelText("Team message")).toBeNull());
  expect(screen.queryByText("Former")).toBeNull();
  expect(screen.queryByText("4 total")).toBeNull();
});

it("keeps draft, uncertain send warning and selected chat across a 503 refresh, hides stale presence/times, and recovers", async () => {
  try {
    render(tree());
    fireEvent.click((await bubbles())[1]);
    await screen.findByText("Former");
    expect(screen.getAllByRole("img", { name: "Online" })).toHaveLength(1);
    expect(screen.getAllByText("just now").length).toBeGreaterThan(0);

    const field = screen.getByLabelText("Team message");
    fireEvent.change(field, { target: { value: "unsent draft" } });

    // Trigger an ambiguous send (503 on POST) so the delivery-uncertain warning is visible.
    fetcher.mockImplementationOnce(async () =>
      Response.json({ error: "service_unavailable" }, { status: 503 }),
    );
    fireEvent.click(screen.getByText("Send"));
    await screen.findByText(/Couldn’t confirm delivery/);
    expect(field).toHaveValue("unsent draft");

    // Now fail GET /me/team-chats with 503.
    let failInbox = true;
    fetcher.mockImplementation(async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url, location.href);
      if (pathname === "/me/team-chats" && failInbox) {
        return Response.json({ error: "service_unavailable" }, { status: 503 });
      }
      return defaultFetch(url, init);
    });

    fireEvent(window, new Event("online"));
    await screen.findByText(/Offline — couldn’t refresh team messages/);
    // Selected thread, draft, and unconfirmed-send warning stay mounted; ordinary inbox does not take over.
    expect(screen.getByLabelText("Team message")).toHaveValue("unsent draft");
    expect(screen.getByText(/Couldn’t confirm delivery/)).toBeVisible();
    expect(calls("/me/shop-chats")).toHaveLength(0);
    // Stale presence dots and relative timestamps are hidden while offline.
    expect(screen.queryByRole("img", { name: "Online" })).toBeNull();
    expect(screen.queryByText("just now")).toBeNull();

    // Recovery via Retry restores presence & timestamps without dropping draft or thread.
    failInbox = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.queryByText(/Offline — couldn’t refresh team messages/)).toBeNull(),
    );
    expect(screen.getByLabelText("Team message")).toHaveValue("unsent draft");
    expect(screen.getAllByRole("img", { name: "Online" })).toHaveLength(1);
    expect(screen.getAllByText("just now").length).toBeGreaterThan(0);

    // Confirmed 403 access loss still clears everything and falls back to ordinary inbox.
    fetcher.mockImplementation(async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url, location.href);
      if (pathname === "/me/team-chats") {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      return defaultFetch(url, init);
    });
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(screen.queryByLabelText("Team message")).toBeNull());
    expect(screen.queryByText("Group")).toBeNull();
    await waitFor(() => expect(calls("/me/shop-chats").length).toBeGreaterThan(0));
  } finally {
    fetcher.mockImplementation(defaultFetch);
  }
});

it("clears offline-retained team thread and draft immediately on scope change", async () => {
  try {
    const view = render(tree());
    fireEvent.click((await bubbles())[1]);
    await screen.findByText("Former");
    fireEvent.change(screen.getByLabelText("Team message"), {
      target: { value: "offline draft" },
    });

    fetcher.mockImplementation(async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url, location.href);
      if (pathname === "/me/team-chats") {
        return Response.json({ error: "service_unavailable" }, { status: 503 });
      }
      return defaultFetch(url, init);
    });
    fireEvent(window, new Event("online"));
    await screen.findByText(/Offline — couldn’t refresh team messages/);
    expect(screen.getByLabelText("Team message")).toHaveValue("offline draft");

    // Changing shop clears the offline-retained thread, draft, and offline banner immediately.
    view.rerender(tree("me", "staff", "another"));
    expect(screen.queryByLabelText("Team message")).toBeNull();
    expect(screen.queryByText(/Offline — couldn’t refresh team messages/)).toBeNull();
  } finally {
    fetcher.mockImplementation(defaultFetch);
  }
});

it("clears and rechecks team access when a single direct chat returns 404 before restoring other chats", async () => {
  try {
    render(tree());
    fireEvent.click((await bubbles())[1]);
    await screen.findByText("Former");
    fireEvent.change(screen.getByLabelText("Team message"), {
      target: { value: "dm draft" },
    });

    let resolveRecheck!: (r: Response) => void;
    fetcher.mockImplementation(async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url, location.href);
      if (pathname === "/me/team-chats/peer0/messages") {
        return Response.json({ error: "not_found" }, { status: 404 });
      }
      if (pathname === "/me/team-chats") {
        return new Promise((resolve) => {
          resolveRecheck = resolve;
        });
      }
      return defaultFetch(url, init);
    });

    fireEvent.click(screen.getByText("Send"));
    // Immediately clears open DM and other team conversations while rechecking access.
    await waitFor(() => expect(screen.queryByLabelText("Team message")).toBeNull());
    expect(screen.queryByRole("group", { name: "Team conversations" })).toBeNull();

    // Confirmed 200 without peer0 restores remaining conversations (Team + Lead) while peer0 stays gone.
    await act(async () =>
      resolveRecheck(
        Response.json({
          ...roster,
          members: [roster.members[1]],
          threads: [client],
        }),
      ),
    );
    const remaining = await bubbles();
    expect(remaining.map((b) => b.textContent)).toEqual(["2TeamGroup", "LLeadOwner"]);
    expect(screen.queryByText("Crew")).toBeNull();
  } finally {
    fetcher.mockImplementation(defaultFetch);
  }
});
