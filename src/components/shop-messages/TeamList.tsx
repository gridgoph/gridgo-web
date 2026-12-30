"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFileDownloadUrl } from "@/lib/api/client";
import type { TeamInbox, Peer } from "@/lib/api/team-chats";
import { formatRelativeTime } from "@/lib/format";
import { lastMessageLine, threadReference } from "@/lib/shop-inbox";
import { shopRoleLabel } from "@/lib/shop-team";
import { cn } from "@/lib/utils";

function Photo({ shopId, fileId }: { shopId: string; fileId: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void getFileDownloadUrl(fileId, { scope: { shopId, signal } })
      .then((link) => {
        if (!signal.aborted) setUrl(link);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [shopId, fileId]);
  // Short-lived, authenticated team photo. Keep the initial if loading fails.
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="absolute inset-0 size-full rounded-full object-cover"
      alt=""
      src={url}
      onError={() => setUrl("")}
    />
  ) : null;
}
function Unread({ count }: { count: number }) {
  return count > 0 ? (
    <span
      className="gg-shop-num bg-action-yellow text-action-yellow-on min-w-5 rounded-full px-1 text-center text-xs leading-5 ring-2 ring-surface"
      aria-label={count + " unread"}
    >
      {count > 99 ? "99+" : count}
    </span>
  ) : null;
}
function Bubble({
  shopId,
  peer,
  unread,
  offline,
  onClick,
  active,
}: {
  shopId: string;
  peer?: Peer;
  unread: number;
  offline?: boolean;
  onClick: () => void;
  active: boolean;
}) {
  const name = peer?.firstName ?? "Team";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="flex w-[70px] shrink-0 flex-col items-center gap-1 rounded-lg pb-1"
    >
      <span
        className={cn(
          "relative grid size-14 place-items-center rounded-full text-xl font-bold",
          peer ? "bg-surface-variant" : "bg-black text-action-yellow",
          active && "ring-2 ring-action-yellow ring-offset-2 ring-offset-surface",
        )}
      >
        <span aria-hidden>{peer ? name[0]?.toUpperCase() : <Users />}</span>
        {peer?.photoFileId && (
          <Photo key={peer.photoFileId} shopId={shopId} fileId={peer.photoFileId} />
        )}
        {!offline && peer?.online && peer.lastActiveAt && (
          <span
            aria-label="Online"
            role="img"
            className="absolute bottom-0 right-0 size-3 rounded-full bg-success ring-2 ring-surface"
          />
        )}
        <span className="absolute -right-1 -top-1 flex">
          <Unread count={unread} />
        </span>
      </span>
      <strong className="w-full truncate text-sm">{name}</strong>
      <span className="text-text-muted text-xs">
        {peer ? shopRoleLabel(peer.role) : "Group"}
      </span>
    </button>
  );
}

export function TeamList({
  data,
  shopId,
  selectedTeam,
  selectedClient,
  offline = false,
  onRetry,
  onTeam,
  onClient,
  children,
}: {
  data: TeamInbox;
  shopId: string;
  selectedTeam: string | null;
  selectedClient?: string;
  offline?: boolean;
  onRetry?: () => void;
  onTeam: (id: string) => void;
  onClient: (id: string) => void;
  children: ReactNode;
}) {
  const [filter, setFilter] = useState("All");
  const [choosing, setChoosing] = useState(false);
  const peers = new Map(data.members.map((p) => [p.threadId, p]));
  // The API merges before pagination, with unanswered clients first. Filtering
  // this complete list keeps server ties and the accepting worker unchanged.
  const rows = data.threads.filter(
    (t) => filter === "All" || t.type === (filter === "Team" ? "team" : "client"),
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {offline && (
        <div
          role="alert"
          className="border-outline-subtle bg-surface-variant flex items-center justify-between gap-2 border-b px-3 py-2 text-xs text-text-secondary"
        >
          <span>Offline — couldn’t refresh team messages.</span>
          {onRetry && (
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      )}
      <div
        className="flex gap-2 overflow-x-auto px-3 py-4"
        aria-label="Team conversations"
        role="group"
      >
        <Bubble
          shopId={shopId}
          unread={data.group.unread}
          offline={offline}
          active={selectedTeam === "group"}
          onClick={() => onTeam("group")}
        />
        {data.members.map((peer) => (
          <Bubble
            key={peer.threadId}
            shopId={shopId}
            peer={peer}
            unread={peer.unread}
            offline={offline}
            active={peer.threadId === selectedTeam}
            onClick={() => onTeam(peer.threadId)}
          />
        ))}
      </div>
      <div role="group" aria-label="Filter messages" className="flex gap-1 px-3 pb-3">
        {["All", "Clients", "Team"].map((name) => (
          <Button
            key={name}
            className="min-w-0 flex-1 rounded-full px-2"
            variant={name === filter ? "primary" : "secondary"}
            aria-pressed={filter === name}
            onClick={() => {
              setFilter(name);
              setChoosing(false);
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      {rows.map((row) => {
        const client = row.type === "client";
        const name = client
          ? row.clientFirstName
          : (peers.get(row.threadId)?.firstName ?? "Team");
        const text = client
          ? lastMessageLine(row.lastMessage)
          : (row.lastMessage.mine ? "You" : row.lastMessage.senderFirstName) +
            ": " +
            row.lastMessage.body;
        const active = client
          ? row.orderId === selectedClient
          : row.threadId === selectedTeam;
        return (
          <button
            key={client ? "client:" + row.orderId : "team:" + row.threadId}
            aria-current={active || undefined}
            className={cn(
              "flex w-full items-center gap-3 border-t border-outline-subtle px-3 py-3 text-left hover:bg-overlay-hover",
              active && "bg-action-yellow/15",
            )}
            onClick={() => (client ? onClient(row.orderId) : onTeam(row.threadId))}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-full font-bold",
                client ? "bg-action-yellow/30" : "bg-surface-variant",
              )}
            >
              {!client && row.kind === "group" ? (
                <Users size={20} />
              ) : (
                name[0]?.toUpperCase()
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center gap-1.5">
                <strong className="truncate text-sm">{name}</strong>
                <span className="text-text-secondary rounded bg-surface-variant px-1 text-[10px] font-bold">
                  {client ? "CLIENT" : "TEAM"}
                </span>
                {client && row.needsReply && (
                  <span
                    role="img"
                    aria-label="Needs reply"
                    className="size-2.5 shrink-0 rounded-full bg-action-yellow ring-1 ring-black/20"
                  />
                )}
                {!offline && (
                  <span className="text-text-muted ml-auto shrink-0 text-[11px]">
                    {formatRelativeTime(row.updatedAt)}
                  </span>
                )}
              </span>
              {client && (
                <span className="truncate text-xs text-text-secondary">
                  {threadReference(row)}
                  {row.owner &&
                    " · Accepted by " + (row.owner.mine ? "you" : row.owner.firstName)}
                </span>
              )}
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-sm",
                    row.unread ? "font-bold" : "text-text-secondary",
                  )}
                >
                  {text}
                </span>
                <Unread count={row.unread} />
              </span>
            </span>
          </button>
        );
      })}
      {!rows.length && (
        <p className="p-4 text-sm text-text-secondary">No messages yet.</p>
      )}
      {filter === "Team" && (
        <div className="flex flex-col gap-2 p-3">
          <Button
            className="h-auto whitespace-normal"
            variant="secondary"
            aria-expanded={choosing}
            onClick={() => setChoosing(!choosing)}
          >
            <Plus aria-hidden />
            New message to a team member
          </Button>
          {choosing &&
            (data.members.length ? (
              data.members.map((p) => (
                <Button
                  key={p.threadId}
                  variant="ghost"
                  onClick={() => {
                    onTeam(p.threadId);
                    setChoosing(false);
                  }}
                >
                  {p.firstName} · {shopRoleLabel(p.role)}
                </Button>
              ))
            ) : (
              <p className="text-sm">No teammates available.</p>
            ))}
          <p className="text-text-muted text-xs">
            Only your shop’s team can see these chats.
          </p>
        </div>
      )}
      {filter === "All" && children}
    </div>
  );
}
