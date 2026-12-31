"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "@/lib/api/client";
import {
  markTeamRead,
  sendTeamMessage,
  teamMessages,
  type TeamMessage,
  type Peer,
} from "@/lib/api/team-chats";
import { Button } from "@/components/ui/button";
import { accessLost, useTeam } from "./TeamProvider";
import { Composer, MessageBubble, ThreadHeader, Transcript } from "./ThreadParts";

// Mounted with a fresh key for every person, shop, role and conversation.
// Only a GET advances the cursor. A send can race with another person's reply.
export function TeamThread({
  id,
  shopId,
  peer,
  onBack,
}: {
  id: string;
  shopId: string;
  peer?: Peer;
  onBack: () => void;
}) {
  const { reload, recheck, revoke } = useTeam()!;
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [readError, setReadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const refresh = useRef(() => {});
  const controller = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const latest = messages.at(-1)?.id;
  const deny = useCallback(
    (err: unknown) => {
      if (!accessLost(err)) return false;
      // A single direct chat returning 404 may mean only that peer left; clear
      // immediately and recheck team access before restoring other chats.
      if (isApiError(err) && err.status === 404 && id !== "group") recheck();
      else revoke();
      return true;
    },
    [id, recheck, revoke],
  );

  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    const { signal } = current;
    let after: string | undefined;
    let reading = false;
    let pending = false;
    const load = async () => {
      if (signal.aborted || document.hidden) return;
      if (reading) {
        pending = true;
        return;
      }
      reading = true;
      try {
        const next = await teamMessages({ shopId, signal }, id, after);
        if (signal.aborted) return;
        if (next.length) {
          after = next.at(-1)?.id;
          setMessages((old) => [...old, ...next]);
        }
        setError("");
      } catch (err) {
        if (!signal.aborted && !deny(err))
          setError("Couldn’t refresh this conversation.");
      } finally {
        reading = false;
        if (!signal.aborted) {
          setLoading(false);
          if (pending) {
            pending = false;
            void load();
          }
        }
      }
    };
    refresh.current = load;
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      current.abort();
      clearInterval(timer);
    };
  }, [shopId, id, deny]);

  // A reader scrolled up in the transcript has not seen a new message yet.
  // Never infer read position from the inbox preview or from a POST result.
  useEffect(() => {
    const marker = end.current;
    if (!marker || !latest) return;
    const current = new AbortController();
    const { signal } = current;
    let sent = false;
    const acknowledge = () => {
      if (sent || document.hidden || signal.aborted) return;
      sent = true;
      void markTeamRead({ shopId, signal }, id, latest)
        .then(() => {
          if (!signal.aborted) {
            setReadError(false);
            reload();
          }
        })
        .catch((err) => {
          if (!signal.aborted && !deny(err)) setReadError(true);
        });
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) acknowledge();
    });
    observer.observe(marker);
    return () => {
      observer.disconnect();
      current.abort();
    };
  }, [shopId, id, latest, retry, reload, deny]);

  async function send() {
    const signal = controller.current?.signal;
    const text = draft.trim();
    if (
      !signal ||
      signal.aborted ||
      document.hidden ||
      sendingRef.current ||
      !text ||
      text.length > 1000
    )
      return;
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    try {
      await sendTeamMessage({ shopId, signal }, id, text);
      if (signal.aborted) return;
      setDraft("");
      refresh.current();
      reload();
    } catch (err) {
      if (!signal.aborted && !deny(err)) {
        setSendError(
          isApiError(err) && err.status === 429
            ? "Too many messages. Wait a few minutes and try again."
            : "Couldn’t confirm delivery. Check the chat before trying again.",
        );
        refresh.current();
      }
    } finally {
      if (!signal.aborted) {
        sendingRef.current = false;
        setSending(false);
      }
    }
  }
  return (
    <>
      <ThreadHeader
        title={peer?.firstName ?? "Team"}
        subtitle={peer ? "Private message · " + peer.role : "Group chat · Your shop only"}
        onBack={onBack}
      />
      <Transcript
        label={peer ? "Direct messages" : "Team messages"}
        count={messages.length}
      >
        {!messages.length && !error && (
          <p className="text-text-muted text-sm">
            {loading
              ? "Loading messages…"
              : peer
                ? "Only you two see this chat."
                : "Send a message to your team."}
          </p>
        )}
        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            side={m.mine ? "mine" : "theirs"}
            time={m.createdAt}
            name={m.mine ? null : m.senderFirstName}
          >
            <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {m.body}
            </p>
          </MessageBubble>
        ))}
        <div ref={end} className="h-px" />
      </Transcript>
      {(error || readError) && (
        <p role="alert" className="p-2 text-sm">
          {error || "Couldn’t mark as read."}{" "}
          <Button
            variant="ghost"
            onClick={() => {
              refresh.current();
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </Button>
        </p>
      )}
      {sendError && (
        <p role="alert" className="p-2 text-sm">
          {sendError}
        </p>
      )}
      <Composer
        value={draft}
        onChange={setDraft}
        onSend={send}
        sending={sending}
        canSend={!!draft.trim() && !loading && !error}
        maxLength={1000}
        placeholder="Write a message"
        label="Team message"
      />
    </>
  );
}
