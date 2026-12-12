"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";

import { ChatAttachButton } from "@/components/chat/ChatAttachButton";
import { ChatImage } from "@/components/chat/ChatImage";
import { chatDayKey, chatDayLabel } from "@/components/chat/groupChatRuns";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonDetail } from "@/components/ui/loading";
import {
  getFileDownloadUrl,
  getSettings,
  isApiError,
  uploadClientShopChatAttachment,
} from "@/lib/api/client";
import {
  getShopClientChat,
  postShopClientChat,
  type ShopClientChat,
} from "@/lib/api/shop-chats";
import type { Order } from "@/lib/api/types";
import {
  CLIENT_SHOP_CHAT_ATTACHMENT_MAX_COUNT,
  CLIENT_SHOP_CHAT_BODY_MAX,
  validateClientShopChatAttachment,
} from "@/lib/client-shop-chat";
import {
  parsePriceTalk,
  priceBarState,
  priceLoweringSwitchedOn,
} from "@/lib/express-price-bar";
import { formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { hasSpecialInstructions } from "@/lib/order-changes";
import {
  closedLine,
  mergeShopMessages,
  senderName,
  systemLine,
  type ShopChatAttachment,
  type ShopChatMessage,
} from "@/lib/shop-inbox";
import { uploadErrorMessage } from "@/lib/upload-errors";

import { PriceBar, PriceLockedLine } from "./PriceBar";
import {
  Composer,
  DayChip,
  IconTip,
  MessageBubble,
  ThreadHeader,
  Transcript,
  type BubbleSide,
} from "./ThreadParts";

const ATTACH_ACCEPT =
  "image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf";
/** A fallback while the chat is in front; the live stream is the main signal. */
export const CLIENT_CHAT_POLL_MS = 10_000;

function sendErrorMessage(err: unknown): string {
  if (!isApiError(err))
    return "The connection dropped, so the message was not sent. Try again.";
  switch (err.code) {
    case "client_shop_chat_read_only":
      return "The chat closed before this was sent. It is read only now.";
    case "client_shop_chat_not_available":
      return "This chat opens when the order is accepted.";
    case "too_many_requests":
      return "Too many messages in a short time. Wait a few minutes, then send again.";
    case "invalid_chat_attachment":
    case "file_already_attached":
      return "One of the files could not be sent with this message. Remove it and attach it again.";
    case "invalid_request":
      return `Write up to ${CLIENT_SHOP_CHAT_BODY_MAX.toLocaleString("en-PH")} characters, or attach a file.`;
    default:
      if (err.kind === "forbidden") return "This account cannot write in this chat.";
      return "The message was not sent. Try again.";
  }
}

function loadErrorMessage(err: unknown): string {
  if (isApiError(err) && (err.kind === "forbidden" || err.kind === "not_found")) {
    return "This chat is not open to your shop.";
  }
  return "The chat could not be loaded. Check your connection and try again.";
}

function fileSize(bytes: number | null): string {
  if (!bytes) return "PDF";
  if (bytes >= 1024 * 1024) return `PDF, ${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `PDF, ${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** A sent PDF opens through a short-lived signed link, fetched on the click. */
function ChatPdf({ attachment }: { attachment: ShopChatAttachment }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex flex-col gap-1">
      <Button
        type="button"
        variant="secondary"
        className="justify-start"
        onClick={() => {
          setFailed(false);
          const tab = window.open("", "_blank");
          void getFileDownloadUrl(attachment.fileId)
            .then((url) => {
              if (tab) tab.location.href = url;
              else window.location.assign(url);
            })
            .catch(() => {
              tab?.close();
              setFailed(true);
            });
        }}
      >
        <FileText aria-hidden />
        {fileSize(attachment.size)}
      </Button>
      {failed ? (
        <span className="text-caption text-error" role="alert">
          The PDF could not be opened. Try again.
        </span>
      ) : null}
    </span>
  );
}

function Bubble({
  message,
  showMoney,
}: {
  message: ShopChatMessage;
  showMoney: boolean;
}) {
  if (message.systemEvent) {
    const line = systemLine(
      showMoney ? message : { ...message, priceOffer: null, priceChange: null },
      formatPhp,
    );
    return (
      <p
        className="text-text-muted bg-surface-variant m-0 self-center rounded-pill px-3 py-1 text-center text-xs"
        data-testid="chat-system"
      >
        {line}
      </p>
    );
  }
  const side: BubbleSide = message.mine
    ? "mine"
    : message.senderLabel === "Print shop"
      ? "team"
      : "theirs";
  return (
    <MessageBubble
      side={side}
      name={
        side === "theirs" && message.senderLabel === "Client" ? null : senderName(message)
      }
      srName={side === "theirs" ? "The client" : undefined}
      time={message.createdAt}
    >
      {message.body ? (
        <span className="m-0 whitespace-pre-wrap break-words">{message.body}</span>
      ) : null}
      {message.attachments.map((attachment) =>
        attachment.contentType === "application/pdf" ? (
          <ChatPdf key={attachment.fileId} attachment={attachment} />
        ) : (
          <ChatImage
            key={attachment.fileId}
            attachment={{
              fileId: attachment.fileId,
              originalFilename: "Photo sent in the chat",
            }}
          />
        ),
      )}
      {message.hiddenAttachments ? (
        <span className="text-xs opacity-80">
          {message.hiddenAttachments === 1
            ? "GRIDGO hid a file that showed a number."
            : `GRIDGO hid ${message.hiddenAttachments} files that showed a number.`}
        </span>
      ) : null}
    </MessageBubble>
  );
}

/**
 * One order's conversation with the client, as the shop reads it: masked
 * text as GRIDGO sends it, teammates by first name, GRIDGO's own lines
 * centred, and the composer while the chat is open. On an Express order the
 * Owner gets the price bar where GRIDGO takes a new price.
 */
export function ClientThread({
  orderId,
  job,
  title,
  subtitle,
  owner,
  onBack,
  onRead,
  onJobChanged,
  aside,
}: {
  orderId: string;
  /** The job from the shop's list, for the price bar; null while unknown. */
  job: Order | null;
  title: string;
  subtitle: string;
  /** The Owner: money and the price bar. Never Staff or Managers. */
  owner: boolean;
  onBack: () => void;
  /** The thread was read, so the list's unread count can refresh. */
  onRead?: () => void;
  /** A new price went through: the job list should read again. */
  onJobChanged?: () => void;
  aside?: React.ReactNode;
}) {
  const [read, setRead] = useState<ShopClientChat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [barOpen, setBarOpen] = useState(false);
  const [locked, setLocked] = useState<string | null>(null);
  const [switchOn, setSwitchOn] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        const next = await getShopClientChat(orderId);
        setRead(next);
        setError(null);
        if (next.chat?.unread) onReadRef.current?.();
      } catch (err) {
        setError(loadErrorMessage(err));
      }
    }, [orderId]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  useLiveReload(["chat", "jobs"], load, { matchId: orderId });

  const open = read?.chat?.status === "open";
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      setNow(new Date());
      void load();
    }, CLIENT_CHAT_POLL_MS);
    return () => clearInterval(timer);
  }, [open, load]);

  // GRIDGO's rollout switch for a lower price; the Owner's only.
  const express = job?.orderType === "express";
  useEffect(() => {
    if (!owner || !express) return;
    let live = true;
    void getSettings()
      .then((settings) => {
        if (live) setSwitchOn(priceLoweringSwitchedOn(settings));
      })
      .catch(() => {
        if (live) setSwitchOn(false);
      });
    return () => {
      live = false;
    };
  }, [owner, express]);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next = [...files];
    for (const file of Array.from(list)) {
      const problem = validateClientShopChatAttachment(file);
      if (problem) {
        setSendError(problem);
        return;
      }
      if (next.length >= CLIENT_SHOP_CHAT_ATTACHMENT_MAX_COUNT) {
        setSendError(
          `A message can carry up to ${CLIENT_SHOP_CHAT_ATTACHMENT_MAX_COUNT} files.`,
        );
        return;
      }
      next.push(file);
    }
    setSendError(null);
    setFiles(next);
  }

  async function send() {
    if (!read || sending) return;
    const body = draft.trim();
    if (!body && !files.length) return;
    setSending(true);
    setSendError(null);
    try {
      const ids: string[] = [];
      for (const file of files) {
        try {
          ids.push((await uploadClientShopChatAttachment(file)).fileId);
        } catch (err) {
          setSendError(uploadErrorMessage(err, { what: "this file" }));
          return;
        }
      }
      const posted = await postShopClientChat(orderId, body, ids);
      setDraft("");
      setFiles([]);
      setRead((current) =>
        current
          ? {
              chat: posted.chat ?? current.chat,
              messages: posted.message
                ? mergeShopMessages(current.messages, [posted.message])
                : current.messages,
            }
          : current,
      );
    } catch (err) {
      setSendError(sendErrorMessage(err));
      if (
        isApiError(err) &&
        (err.code === "client_shop_chat_read_only" ||
          err.code === "client_shop_chat_not_available")
      ) {
        void load();
      }
    } finally {
      setSending(false);
    }
  }

  const header = (
    <ThreadHeader title={title} subtitle={subtitle} onBack={onBack} aside={aside} />
  );

  if (error && !read) {
    return (
      <>
        {header}
        <div className="p-4">
          <ErrorState
            body={error}
            action={
              <Button variant="secondary" onClick={() => void load()}>
                Retry
              </Button>
            }
          />
        </div>
      </>
    );
  }
  if (!read) {
    return (
      <>
        {header}
        <div className="p-4">
          <SkeletonDetail label="Loading the chat…" />
        </div>
      </>
    );
  }

  const chat = read.chat;
  const talk = parsePriceTalk(chat?.priceDiscussion) ?? undefined;
  const bar = open
    ? priceBarState(job, { owner, switchOn, locked, talk, now })
    : locked
      ? ({ kind: "locked", line: locked } as const)
      : null;
  const typing = chat?.typing ?? [];
  let lastDay: string | null = null;

  return (
    <>
      {header}
      <Transcript
        label="Chat with the client"
        count={read.messages.length}
        testId="client-chat-transcript"
      >
        {read.messages.length === 0 ? (
          <p className="text-body text-text-muted m-0">
            {open
              ? "No messages yet. Ask the client about the job here. GRIDGO hides phone numbers and links for both of you."
              : "Nobody wrote in this chat."}
          </p>
        ) : (
          read.messages.flatMap((message) => {
            const day = chatDayKey(message.createdAt);
            const chip =
              day !== lastDay ? (
                <DayChip key={`day-${day}`} label={chatDayLabel(message.createdAt)} />
              ) : null;
            lastDay = day;
            return [
              chip,
              <Bubble key={message.id} message={message} showMoney={owner} />,
            ];
          })
        )}
        {typing.length ? (
          <p className="text-caption text-text-muted m-0" aria-live="polite">
            {typing[0].role === "client" ? "The client" : typing[0].firstName} is writing…
          </p>
        ) : null}
      </Transcript>

      {chat?.warning ? (
        <p
          className="text-caption text-warning border-outline m-0 border-t px-4 py-2"
          role="status"
        >
          {chat.warning}
        </p>
      ) : null}
      {sendError ? (
        <p className="text-body text-error m-0 px-4 pt-2" role="alert">
          {sendError}
        </p>
      ) : null}

      {bar?.kind === "locked" ? <PriceLockedLine line={bar.line} /> : null}
      {bar?.kind === "open" && barOpen && job ? (
        <PriceBar
          orderId={orderId}
          state={bar}
          needsNotesTick={bar.window === "discussion" && hasSpecialInstructions(job)}
          onClose={() => setBarOpen(false)}
          onSent={() => {
            setBarOpen(false);
            void load();
            onJobChanged?.();
          }}
          onLocked={(line) => {
            setLocked(line);
            setBarOpen(false);
            onJobChanged?.();
          }}
        />
      ) : null}

      {open ? (
        <Composer
          value={draft}
          onChange={setDraft}
          onSend={() => void send()}
          sending={sending}
          canSend={Boolean(draft.trim() || files.length)}
          placeholder="Write to the client"
          label="Message the client"
          maxLength={CLIENT_SHOP_CHAT_BODY_MAX}
          attach={
            <IconTip label="Attach photos or a PDF">
              <ChatAttachButton
                disabled={sending}
                onFiles={addFiles}
                accept={ATTACH_ACCEPT}
                label="Attach photos or a PDF"
              />
            </IconTip>
          }
          extra={
            bar?.kind === "open" && !barOpen ? (
              <Button
                type="button"
                variant="secondary"
                className="rounded-pill"
                onClick={() => setBarOpen(true)}
              >
                Change price
              </Button>
            ) : null
          }
          pending={
            files.length ? (
              <span className="flex flex-wrap items-center gap-2">
                {files.length === 1
                  ? files[0].name
                  : `${files.length} files ready to send`}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setFiles([])}
                  disabled={sending}
                >
                  Remove
                </Button>
              </span>
            ) : chat?.reminder ? (
              chat.reminder
            ) : null
          }
        />
      ) : (
        <p className="text-caption text-text-muted border-outline m-0 border-t px-4 py-3">
          {closedLine(chat?.status ?? "unavailable")}
        </p>
      )}
    </>
  );
}
