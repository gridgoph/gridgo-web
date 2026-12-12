"use client";

import { useEffect, useState } from "react";

import { ChatAttachButton } from "@/components/chat/ChatAttachButton";
import { ChatImage } from "@/components/chat/ChatImage";
import { chatDayKey, chatDayLabel } from "@/components/chat/groupChatRuns";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SUPPORT_CHAT_IMAGE_MAX_COUNT, validateSupportChatImage } from "@/lib/chatImages";
import { formatDateTime } from "@/lib/format";

import {
  Composer,
  DayChip,
  IconTip,
  MessageBubble,
  ThreadHeader,
  Transcript,
} from "./ThreadParts";
import type { SupportChat } from "./useSupportChat";

/**
 * The open GRIDGO conversation: the same transcript, photos and send as
 * before, in the Messages page's middle pane.
 */
export function SupportThread({
  support,
  threadId,
  onBack,
  aside,
}: {
  support: SupportChat;
  threadId: string;
  onBack: () => void;
  /** The details control, below the wide layout where the right pane shows them. */
  aside?: React.ReactNode;
}) {
  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const { messages, threadLoading, error, sending, selected } = support;
  let lastDay: string | null = null;

  useEffect(() => {
    setDraft("");
    setPendingFiles([]);
  }, [threadId]);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next = [...pendingFiles];
    for (const file of Array.from(list)) {
      const problem = validateSupportChatImage(file);
      if (problem) {
        support.setError(problem);
        return;
      }
      if (next.length >= SUPPORT_CHAT_IMAGE_MAX_COUNT) {
        support.setError(
          `A message can include up to ${SUPPORT_CHAT_IMAGE_MAX_COUNT} photos.`,
        );
        return;
      }
      next.push(file);
    }
    support.setError(null);
    setPendingFiles(next);
  }

  async function send() {
    const sent = await support.send(draft.trim(), pendingFiles);
    if (sent) {
      setDraft("");
      setPendingFiles([]);
    }
  }

  return (
    <>
      <ThreadHeader
        title="GRIDGO Operations"
        subtitle={
          selected?.lastMessageAt
            ? `Support, last message ${formatDateTime(selected.lastMessageAt)}`
            : "Support"
        }
        onBack={onBack}
        aside={aside}
      />
      <Transcript
        key={threadId}
        label="Messages with GRIDGO Operations"
        count={messages.length}
      >
        {threadLoading && messages.length === 0 ? (
          <p className="text-body text-text-muted m-0">Loading messages…</p>
        ) : messages.length === 0 && !error ? (
          <EmptyState
            title="No messages yet"
            body="Ask about a job, a payout, or anything the desk needs to settle. They write back here."
          />
        ) : (
          messages.flatMap((message) => {
            const day = chatDayKey(message.createdAt);
            const chip =
              day !== lastDay ? (
                <DayChip key={`day-${day}`} label={chatDayLabel(message.createdAt)} />
              ) : null;
            lastDay = day;
            return [
              chip,
              <MessageBubble
                key={message.id}
                side={message.mine ? "mine" : "theirs"}
                srName={message.mine ? undefined : "GRIDGO Operations"}
                time={message.createdAt}
              >
                {message.body ? (
                  <span className="m-0 whitespace-pre-wrap break-words">
                    {message.body}
                  </span>
                ) : null}
                {message.attachments?.map((attachment) => (
                  <ChatImage key={attachment.fileId} attachment={attachment} />
                ))}
              </MessageBubble>,
            ];
          })
        )}
      </Transcript>
      {error && support.threads ? (
        <div
          role="alert"
          className="border-outline flex shrink-0 flex-wrap items-center gap-3 border-t px-4 py-2"
        >
          <p className="text-body text-error m-0">{error}</p>
          <Button variant="secondary" onClick={support.retry}>
            Retry
          </Button>
        </div>
      ) : null}
      <Composer
        value={draft}
        onChange={setDraft}
        onSend={() => void send()}
        sending={sending}
        canSend={Boolean(draft.trim() || pendingFiles.length)}
        placeholder="Write to GRIDGO Operations"
        label="Message GRIDGO Operations"
        maxLength={4000}
        attach={
          <IconTip label="Add photos">
            <ChatAttachButton disabled={sending} onFiles={addFiles} />
          </IconTip>
        }
        pending={
          pendingFiles.length
            ? pendingFiles.length === 1
              ? pendingFiles[0].name
              : `${pendingFiles.length} photos ready to send`
            : null
        }
      />
    </>
  );
}
