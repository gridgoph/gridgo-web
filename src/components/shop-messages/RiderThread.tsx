"use client";

import { Lock, X } from "lucide-react";

import { ChatPhoto } from "@/app/supplier/_components/ShopPickup";
import { usePickupChat } from "@/app/supplier/_components/usePickupChat";
import { ChatAttachButton } from "@/components/chat/ChatAttachButton";
import { chatDayKey, chatDayLabel } from "@/components/chat/groupChatRuns";
import { Button } from "@/components/ui/button";
import {
  PICKUP_CHAT_IMAGE_MAX_COUNT,
  PICKUP_MESSAGE_MAX,
  pickupChatNotice,
  riderNameOf,
  type PickupChatSummary,
} from "@/lib/pickup-chat";

import { Composer, DayChip, IconTip, MessageBubble, Transcript } from "./ThreadParts";

const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

/**
 * One job's chat with its rider, drawn like the client and GRIDGO chats:
 * the same bubbles, the same composer, the privacy line above. The pane's
 * own head already names the rider, so this draws none.
 */
export function RiderThread({
  orderId,
  fallback,
  onRead,
}: {
  orderId: string;
  fallback: PickupChatSummary;
  /** The rider's messages were read, so the list's count can refresh. */
  onRead?: () => void;
}) {
  const rider = usePickupChat(orderId, fallback, { onRead });
  const { chat, messages, loading, loadError, unavailable, open, pending, sending } =
    rider;
  const name = riderNameOf(chat);
  let lastDay: string | null = null;

  if (unavailable) {
    return (
      <div className="flex flex-col gap-1 p-4">
        <p
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {unavailable.title}
        </p>
        <p className="text-body text-text-secondary m-0 max-w-prose">
          {unavailable.body}
        </p>
      </div>
    );
  }

  return (
    <>
      {chat ? (
        <p className="bg-surface-variant text-caption text-text-secondary m-0 mx-4 mt-3 flex shrink-0 items-start gap-2 rounded-field px-3 py-2">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{pickupChatNotice(chat)}</span>
        </p>
      ) : null}
      {loadError ? (
        <p
          className="text-caption text-error m-0 flex shrink-0 flex-wrap items-center gap-2 px-4 pt-2"
          role="alert"
        >
          {loadError}
          <Button variant="secondary" onClick={() => void rider.reload()}>
            Try again
          </Button>
        </p>
      ) : null}
      <Transcript
        label="Messages with the rider"
        count={messages.length}
        testId="pickup-chat-transcript"
      >
        {loading && messages.length === 0 ? (
          <p className="text-body text-text-muted m-0">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="text-body text-text-secondary m-0">
            {open
              ? `No messages yet. Ask ${name} where they are, or tell them which door to use and what to look for.`
              : "Nobody wrote during this pickup."}
          </p>
        ) : (
          messages.flatMap((message) => {
            const day = chatDayKey(message.createdAt);
            const chip =
              day !== lastDay ? (
                <DayChip key={`day-${day}`} label={chatDayLabel(message.createdAt)} />
              ) : null;
            lastDay = day;
            const side = message.mine
              ? "mine"
              : message.senderRole === "supplier"
                ? "team"
                : "theirs";
            return [
              chip,
              <MessageBubble
                key={message.id}
                side={side}
                name={side === "team" ? "Your shop" : null}
                srName={side === "theirs" ? name : undefined}
                time={message.createdAt}
              >
                {message.body ? (
                  <span className="m-0 whitespace-pre-wrap break-words">
                    {message.body}
                  </span>
                ) : null}
                {message.attachments?.map((attachment) => (
                  <ChatPhoto
                    key={attachment.fileId}
                    fileId={attachment.fileId}
                    name={attachment.originalFilename}
                  />
                ))}
              </MessageBubble>,
            ];
          })
        )}
      </Transcript>
      {rider.sendError ? (
        <p className="text-body text-error m-0 shrink-0 px-4 pt-2" role="alert">
          {rider.sendError}
        </p>
      ) : null}
      {open ? (
        <Composer
          value={rider.draft}
          onChange={rider.setDraft}
          onSend={() => void rider.send()}
          sending={sending}
          canSend={Boolean(rider.draft.trim() || pending.length)}
          placeholder={`Write to ${name}`}
          label={`Message ${name}`}
          maxLength={PICKUP_MESSAGE_MAX}
          attach={
            <IconTip label="Add photos">
              <ChatAttachButton
                disabled={sending || pending.length >= PICKUP_CHAT_IMAGE_MAX_COUNT}
                onFiles={(list) => {
                  if (list?.length) rider.addFiles(Array.from(list));
                }}
                accept={PHOTO_ACCEPT}
                label="Add photos"
              />
            </IconTip>
          }
          pending={
            pending.length ? (
              <ul
                className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0"
                aria-label={`${pending.length} photos ready to send`}
              >
                {pending.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex items-center gap-1">
                    <span>{file.name}</span>
                    <IconTip label={`Remove ${file.name}`}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${file.name}`}
                        disabled={sending}
                        onClick={() => rider.removeFile(index)}
                      >
                        <X aria-hidden />
                      </Button>
                    </IconTip>
                  </li>
                ))}
              </ul>
            ) : null
          }
        />
      ) : null}
    </>
  );
}
