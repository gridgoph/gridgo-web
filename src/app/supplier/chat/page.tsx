"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Info, Plus, Ticket } from "lucide-react";

import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";
import { ConversationDetails } from "@/components/chat/ConversationDetails";
import {
  INBOX_PAGE_SIZE,
  InboxPager,
  inboxPageCount,
  sliceInboxPage,
} from "@/components/chat/InboxPager";
import { ClientThread } from "@/components/shop-messages/ClientThread";
import { LinkedTicket } from "@/components/shop-messages/LinkedTicket";
import { SupportThread } from "@/components/shop-messages/SupportThread";
import { TeamList } from "@/components/shop-messages/TeamList";
import { useTeam } from "@/components/shop-messages/TeamProvider";
import { TeamThread } from "@/components/shop-messages/TeamThread";
import { ThreadList } from "@/components/shop-messages/ThreadList";
import { RiderThread } from "@/components/shop-messages/RiderThread";
import { IconTip, ThreadHeader } from "@/components/shop-messages/ThreadParts";
import { useSupportChat } from "@/components/shop-messages/useSupportChat";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ScrollArea } from "@/components/ui/scroll-area";
import { listJobs } from "@/lib/api/client";
import { listShopChats } from "@/lib/api/shop-chats";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { orderReference } from "@/lib/order-reference";
import { pickupChatOf } from "@/lib/pickup-chat";
import type { ShopInboxThread } from "@/lib/shop-inbox";
import {
  linkedJob,
  messageSections,
  threadKeyFromSearch,
  threadSearchParam,
  type MessageThreadKey,
} from "@/lib/shop-messages";
import { cn } from "@/lib/utils";

/** Keep the open chat in the address without a navigation. */
function writeAddress(key: MessageThreadKey | null) {
  const url = new URL(window.location.href);
  for (const name of ["order", "rider", "thread"]) url.searchParams.delete(name);
  if (key) {
    const [name, value] = threadSearchParam(key);
    url.searchParams.set(name, value);
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Messages (shop redesign plan PR 14): the prototype's three panes. On the
 * left every conversation the shop has, by kind; in the middle the open
 * one; on the right the ticket it is about, or GRIDGO's conversation
 * details. Below 1024px the right pane folds into the thread's head, and
 * below 768px the list and the chat take turns.
 */
function SupplierMessages() {
  const team = useTeam();
  const [teamId, setTeamId] = useState<string | null>(null);
  const roster = team?.data;
  const peer = roster?.members.find((member) => member.threadId === teamId);
  const openTeam = roster && (teamId === "group" || peer) ? teamId : null;
  useEffect(() => {
    if (teamId && !openTeam) setTeamId(null);
  }, [teamId, openTeam]);
  const params = useSearchParams();
  const access = useShopAccess();
  const readAddress = () => {
    const key = threadKeyFromSearch(params);
    // A GRIDGO thread link means nothing to Staff: GRIDGO refuses it to them.
    return key?.kind === "gridgo" && access.staff ? null : key;
  };
  const requested = readAddress();
  const requestedKey = requested ? threadSearchParam(requested).join("=") : "";
  // GRIDGO answers its support chat to the Owner's login only, as before.
  const gridgo = !access.staff;
  // Money and the price bar: the Owner in person, never on a shared shop PC
  // (as the ticket drawer decides).
  const owner = gridgo && access.role === "owner" && !access.worker;
  const drawer = useTicketDrawer();

  const [selected, setSelected] = useState<MessageThreadKey | null>(requested);
  const [inbox, setInbox] = useState<ShopInboxThread[] | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Order[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [gridgoPage, setGridgoPage] = useState(0);
  const [gridgoPageSize, setGridgoPageSize] = useState(INBOX_PAGE_SIZE);

  // A notice or a ticket's Discuss can open another chat while the page is open.
  useEffect(() => {
    if (requestedKey) setTeamId(null);
    setSelected(readAddress());
    setDetailsOpen(false);
    // `requestedKey` stands for the address's chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedKey]);

  const select = useCallback((key: MessageThreadKey | null) => {
    setTeamId(null);
    setSelected(key);
    setDetailsOpen(false);
    writeAddress(key);
  }, []);

  function selectTeam(id: string) {
    select(null);
    setTeamId(id);
  }

  const support = useSupportChat({
    enabled: gridgo,
    selectedId: selected?.kind === "gridgo" ? selected.threadId : null,
    onSelect: (threadId) => select(threadId ? { kind: "gridgo", threadId } : null),
  });

  const loadOrdinary = useSerializedLoad(
    useCallback(async () => {
      try {
        setInbox((await listShopChats()).threads);
        setInboxError(null);
      } catch {
        setInboxError("Client chats could not be loaded.");
      }
    }, []),
  );
  const teamOffline = Boolean(roster && team?.error === "offline");
  const useOrdinary =
    !team?.scope ||
    team.error === "unavailable" ||
    (!roster && team.error === "offline");
  const loadInbox = useCallback(() => {
    if (useOrdinary) return loadOrdinary();
  }, [useOrdinary, loadOrdinary]);
  const loadJobs = useSerializedLoad(
    useCallback(async () => {
      try {
        setJobs(await listJobs());
        setNow(new Date());
      } catch {
        /* Keep the last list: rider rows and the ticket stay as they were. */
      }
    }, []),
  );
  useEffect(() => {
    void loadInbox();
    void loadJobs();
  }, [loadInbox, loadJobs]);
  useLiveReload(["chat", "jobs"], loadInbox);
  useLiveReload(["jobs"], loadJobs);

  const clients = useMemo(
    () => roster?.threads.filter((row) => row.type === "client") ?? inbox ?? [],
    [roster, inbox],
  );
  const sections = useMemo(
    () =>
      messageSections({
        inbox: clients,
        jobs,
        support: support.threads
          ? sliceInboxPage(support.threads, gridgoPage, gridgoPageSize)
          : [],
        opened: selected,
        owner: gridgo,
        now,
      }),
    [clients, jobs, support.threads, gridgoPage, gridgoPageSize, selected, gridgo, now],
  );
  const selectedRow = sections
    .flatMap((section) => section.rows)
    .find(
      (row) =>
        selected &&
        row.key.kind === selected.kind &&
        (row.key.kind === "gridgo"
          ? row.key.threadId === (selected as { threadId: string }).threadId
          : row.key.orderId === (selected as { orderId: string }).orderId),
    );
  const job = linkedJob(selected, jobs);
  const openTicket = (orderId: string) =>
    drawer.openTicket(orderId, { onChange: () => void loadJobs() });

  const ticketButton =
    selected && selected.kind !== "gridgo" ? (
      <Button
        variant="secondary"
        className="lg:hidden"
        onClick={() => openTicket(selected.orderId)}
      >
        <Ticket data-icon="inline-start" aria-hidden />
        Ticket
      </Button>
    ) : null;

  const gridgoTotal = support.threads?.length ?? 0;

  let middle: React.ReactNode;
  if (openTeam && team?.scope) {
    middle = (
      <TeamThread
        key={team.scope.key + ":" + openTeam}
        id={openTeam}
        peer={peer}
        shopId={team.scope.shopId}
        onBack={() => select(null)}
      />
    );
  } else if (!selected) {
    middle = (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          title="Pick a conversation"
          body={
            roster
              ? "Choose a teammate above the list or open a conversation."
              : gridgo
                ? "Open a chat with a client, GRIDGO or a rider from the list."
                : "Open a chat with a client or a rider from the list."
          }
        />
      </div>
    );
  } else if (selected.kind === "client") {
    const ref = orderReference(selected.orderId) ?? selected.orderId;
    middle = (
      <ClientThread
        key={selected.orderId}
        orderId={selected.orderId}
        job={job}
        title={selectedRow?.title ?? "Client"}
        subtitle={selectedRow?.subtitle ?? ref}
        owner={owner}
        onBack={() => select(null)}
        onRead={roster && team ? team.reload : () => void loadInbox()}
        onJobChanged={() => void loadJobs()}
        aside={ticketButton}
      />
    );
  } else if (selected.kind === "rider") {
    const chat = job ? pickupChatOf(job) : null;
    middle = (
      <>
        <ThreadHeader
          title={selectedRow?.title ?? "Your rider"}
          subtitle={selectedRow?.subtitle ?? orderReference(selected.orderId)}
          onBack={() => select(null)}
          aside={ticketButton}
        />
        {chat ? (
          <RiderThread
            key={selected.orderId}
            orderId={selected.orderId}
            fallback={chat}
            onRead={() => void loadJobs()}
          />
        ) : (
          <p className="text-body text-text-secondary m-0 p-4">
            {jobs.length
              ? "This rider chat is closed. GRIDGO keeps a rider chat for a day after the pickup."
              : "Loading the rider chat…"}
          </p>
        )}
      </>
    );
  } else {
    middle = detailsOpen ? (
      <ScrollArea className="min-h-0 flex-1 lg:hidden">
        <div className="p-4">
          <ConversationDetails
            name="Operations"
            subtitle="GRIDGO operations"
            imageUrl={support.messages.find((message) => !message.mine)?.senderImageUrl}
            searchValue={support.messageQuery}
            onSearchValueChange={support.setMessageQuery}
            searchResults={support.searchResults}
            photos={support.photos}
            onDelete={() => setConfirmDelete(true)}
            onClose={() => setDetailsOpen(false)}
          />
        </div>
      </ScrollArea>
    ) : (
      <SupportThread
        support={support}
        threadId={selected.threadId}
        onBack={() => select(null)}
        aside={
          <span className="inline-flex lg:hidden">
            <IconTip label="Conversation details">
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Conversation details"
                aria-expanded={detailsOpen}
                onClick={() => setDetailsOpen(true)}
              >
                <Info aria-hidden />
              </Button>
            </IconTip>
          </span>
        }
      />
    );
  }

  let right: React.ReactNode = null;
  if (selected?.kind === "client" || selected?.kind === "rider") {
    right = (
      <LinkedTicket
        job={job}
        orderId={selected.orderId}
        showMoney={owner}
        now={now}
        onOpen={openTicket}
      />
    );
  } else if (selected?.kind === "gridgo") {
    right = (
      <ConversationDetails
        name="Operations"
        subtitle="GRIDGO operations"
        imageUrl={support.messages.find((message) => !message.mine)?.senderImageUrl}
        searchValue={support.messageQuery}
        onSearchValueChange={support.setMessageQuery}
        searchResults={support.searchResults}
        photos={support.photos}
        onDelete={() => setConfirmDelete(true)}
      />
    );
  } else {
    right = (
      <p className="text-caption text-text-muted m-0">
        A client or rider chat shows its ticket here.
      </p>
    );
  }

  const ordinaryList = (
    <ThreadList
      sections={
        roster
          ? sections.filter((section) => section.id !== "clients").reverse()
          : sections
      }
      selected={selected}
      onSelect={select}
      status={{
        clients:
          inbox === null && !inboxError ? (
            <p className="text-text-muted m-0 text-[12.5px]">Loading client chats…</p>
          ) : inboxError && !inbox?.length ? (
            <p
              className="text-[12.5px] m-0 flex flex-wrap items-center gap-2"
              role="alert"
            >
              <span className="text-error">{inboxError}</span>
              <Button variant="secondary" onClick={() => void loadInbox()}>
                Retry
              </Button>
            </p>
          ) : null,
        gridgo:
          support.loading && !support.threads ? (
            <p className="text-text-muted m-0 text-[12.5px]">Loading conversations…</p>
          ) : support.error && !support.threads ? (
            <div className="flex flex-col items-start gap-2" role="alert">
              <span className="text-error text-[12.5px]">{support.error}</span>
              <Button variant="secondary" onClick={support.retry}>
                Retry
              </Button>
            </div>
          ) : null,
      }}
      empty={{
        clients: "No client chats yet. Discuss on a ticket opens its chat here.",
        gridgo: (
          <span className="flex flex-col items-start gap-2">
            No chats with GRIDGO yet. Start one about a job, a payout or anything else.
          </span>
        ),
        riders: "No rider chats now. One opens when a rider takes a pickup.",
      }}
      headerAction={{
        gridgo: (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2"
            disabled={support.opening || (support.loading && !support.threads)}
            aria-busy={support.opening}
            onClick={() => {
              setGridgoPage(0);
              void support.openNew();
            }}
          >
            <Plus data-icon="inline-start" aria-hidden />
            New chat
          </Button>
        ),
      }}
      footer={{
        gridgo:
          gridgoTotal > INBOX_PAGE_SIZE ? (
            <InboxPager
              page={gridgoPage}
              total={gridgoTotal}
              pageSize={gridgoPageSize}
              onPageChange={setGridgoPage}
              onPageSizeChange={(next) => {
                setGridgoPageSize(next);
                setGridgoPage((page) =>
                  page >= inboxPageCount(gridgoTotal, next) ? 0 : page,
                );
              }}
              pageSizeLabel="Conversations per page"
            />
          ) : null,
      }}
    />
  );

  return (
    <div className="flex h-[calc(100dvh-5.5rem)] min-h-[30rem] flex-col gap-3">
      <p
        className="text-text-secondary m-0 shrink-0 text-[13px]"
        style={{ fontFamily: "var(--font-medium)" }}
      >
        {roster
          ? "Client and team messages. A yellow dot means a client needs a reply."
          : gridgo
            ? "Your clients, riders and GRIDGO in one place."
            : "Your shop's clients and riders in one place."}
      </p>
      <div
        className={cn(
          "border-outline bg-surface grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-[18px] border-[1.5px]",
          roster
            ? openTeam || !selected
              ? "md:grid-cols-[21rem_minmax(0,1fr)]"
              : "md:grid-cols-[20rem_minmax(0,1fr)] lg:grid-cols-[21rem_minmax(0,1fr)_15rem]"
            : "md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)_15rem]",
        )}
        data-testid="messages-panes"
      >
        <aside
          className={cn(
            "border-outline min-h-0 min-w-0 flex-col md:flex md:border-r-[1.5px]",
            selected || openTeam ? "hidden" : "flex",
          )}
          aria-label="All messages"
        >
          {roster && team?.scope ? (
            <TeamList
              data={roster}
              shopId={team.scope.shopId}
              selectedTeam={openTeam}
              selectedClient={selected?.kind === "client" ? selected.orderId : undefined}
              offline={teamOffline}
              onRetry={team.reload}
              onTeam={selectTeam}
              onClient={(orderId) => select({ kind: "client", orderId })}
            >
              {ordinaryList}
            </TeamList>
          ) : useOrdinary ? (
            ordinaryList
          ) : (
            <p role="status" className="p-4">
              Loading conversations…
            </p>
          )}
        </aside>

        <section
          className={cn(
            "border-outline min-h-0 min-w-0 flex-col lg:border-r-[1.5px]",
            selected || openTeam ? "flex" : "hidden md:flex",
          )}
          aria-label="Conversation"
        >
          {middle}
        </section>

        <aside
          className={cn(
            "hidden min-h-0 min-w-0 flex-col",
            (!roster || selected) && "lg:flex",
          )}
          aria-label={selected?.kind === "gridgo" ? "Conversation details" : "The ticket"}
        >
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-3 p-3.5">{right}</div>
          </ScrollArea>
        </aside>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Are you sure you want to delete this chat?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This conversation and its photos are removed for everyone in it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={support.deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={support.deleting}
              onClick={() =>
                void support.remove().then((gone) => {
                  if (gone) setConfirmDelete(false);
                })
              }
            >
              Delete chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function SupplierChatPage() {
  const team = useTeam();
  return (
    <Suspense fallback={null}>
      <SupplierMessages key={team?.scope?.key ?? "ordinary"} />
    </Suspense>
  );
}
