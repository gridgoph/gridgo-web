"use client";

import { useEffect, useRef, useState } from "react";

import { ChatAttachButton } from "@/components/chat/ChatAttachButton";
import { ChatTranscript } from "@/components/chat/ChatTranscript";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SUPPORT_CHAT_IMAGE_MAX_COUNT, validateSupportChatImage } from "@/lib/chatImages";
import { formatDateTime } from "@/lib/format";

import { Composer, ThreadHeader } from "./ThreadParts";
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
  const endRef = useRef<HTMLDivElement | null>(null);
  const { messages, threadLoading, error, sending, selected } = support;

  useEffect(() => {
    setDraft("");
    setPendingFiles([]);
  }, [threadId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, threadId]);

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
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        {threadLoading && messages.length === 0 ? (
          <p className="text-body text-text-muted m-0">Loading messages…</p>
        ) : messages.length === 0 && !error ? (
          <EmptyState
            title="No messages yet"
            body="Ask about a job, a payout, or anything the desk needs to settle. They write back here."
          />
        ) : (
          <ChatTranscript
            messages={messages}
            party={{ kind: "operations" }}
            otherName={() => "Operations"}
          />
        )}
        <div ref={endRef} />
      </div>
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
        attach={<ChatAttachButton disabled={sending} onFiles={addFiles} />}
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
