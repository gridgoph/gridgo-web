"use client";

import { useEffect, useRef, useState } from "react";

import { ApiError, uploadSupportChatImage } from "@/lib/api/client";
import { openSupportChatStream } from "@/lib/api/support-chat";
import {
  deleteSupportChatThread,
  getSupportChatMe,
  getSupportChatThread,
  markSupportChatRead,
  openSupportChatThread,
  sendSupportChatMessage,
} from "@/lib/api/support-chat-party";
import type {
  SupportChatAttachment,
  SupportChatMessage,
  SupportChatThread,
} from "@/lib/api/types";

/**
 * The shop's GRIDGO support conversations, exactly as the Messages page had
 * them before the three panes: the history, a new chat, one open thread,
 * send with photos, mark read on open and on each live reply, search,
 * shared photos, delete, and the live stream. Only the layout moved.
 */

export function supportErrorCopy(error: unknown, action: string): string {
  if (error instanceof ApiError && error.status === 403) {
    return "This chat is only available to shop accounts.";
  }
  if (error instanceof ApiError) {
    return `Could not ${action}. Check the API and try again.`;
  }
  return `Could not ${action}. Try again.`;
}

function replaceThread(
  current: SupportChatThread[] | null,
  thread: SupportChatThread,
): SupportChatThread[] {
  const rows = current ?? [];
  if (!rows.some((row) => row.id === thread.id)) return [thread, ...rows];
  return rows.map((row) => (row.id === thread.id ? thread : row));
}

function prependThread(
  current: SupportChatThread[] | null,
  thread: SupportChatThread,
): SupportChatThread[] {
  const rows = current ?? [];
  return [thread, ...rows.filter((row) => row.id !== thread.id)];
}

export type SupportChat = ReturnType<typeof useSupportChat>;

export function useSupportChat({
  enabled,
  selectedId,
  onSelect,
}: {
  /** The Owner only: GRIDGO refuses support chat to Staff and Managers. */
  enabled: boolean;
  /** The open GRIDGO thread, or null when another chat (or none) is open. */
  selectedId: string | null;
  onSelect: (threadId: string | null) => void;
}) {
  const [threads, setThreads] = useState<SupportChatThread[] | null>(null);
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [threadLoading, setThreadLoading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inboxNonce, setInboxNonce] = useState(0);
  const [threadNonce, setThreadNonce] = useState(0);
  const [messageQuery, setMessageQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SupportChatMessage[]>([]);
  const [photos, setPhotos] = useState<SupportChatAttachment[]>([]);
  const [deleting, setDeleting] = useState(false);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void getSupportChatMe()
      .then((me) => {
        if (cancelled) return;
        setThreads(me.threads ?? (me.thread ? [me.thread] : []));
      })
      .catch((err) => {
        if (cancelled) return;
        setThreads(null);
        setError(supportErrorCopy(err, "open Operations"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, inboxNonce]);

  useEffect(() => {
    if (!enabled || !selectedId) {
      setMessages([]);
      setThreadLoading(false);
      return;
    }
    let cancelled = false;
    setThreadLoading(true);
    setError(null);
    setMessages([]);
    void (async () => {
      try {
        const detail = await getSupportChatThread(selectedId);
        if (cancelled) return;
        setMessages((current) => {
          const fromServer = detail.messages ?? [];
          const known = new Set(fromServer.map((row) => row.id));
          return [...fromServer, ...current.filter((row) => !known.has(row.id))];
        });
        setThreads((current) => replaceThread(current, detail.thread));
        const read = await markSupportChatRead(detail.thread.id);
        if (cancelled) return;
        const fresh = read.thread;
        if (fresh) setThreads((current) => replaceThread(current, fresh));
      } catch (err) {
        if (!cancelled) setError(supportErrorCopy(err, "open this conversation"));
      } finally {
        if (!cancelled) setThreadLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, selectedId, threadNonce]);

  useEffect(() => {
    if (!enabled || !selectedId) {
      setPhotos([]);
      return;
    }
    let cancelled = false;
    void getSupportChatThread(selectedId, { media: true })
      .then((detail) => {
        if (!cancelled) {
          setPhotos(detail.messages.flatMap((message) => message.attachments ?? []));
        }
      })
      .catch(() => {
        if (!cancelled) setPhotos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, selectedId, threadNonce]);

  useEffect(() => {
    if (!enabled || !selectedId || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    void getSupportChatThread(selectedId, { q: searchQuery })
      .then((detail) => {
        if (!cancelled) setSearchResults(detail.messages);
      })
      .catch(() => {
        if (!cancelled) setSearchResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, searchQuery, selectedId]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(messageQuery), 250);
    return () => clearTimeout(timer);
  }, [messageQuery]);

  useEffect(() => {
    setMessageQuery("");
    setSearchQuery("");
    setSearchResults([]);
    setPhotos([]);
  }, [selectedId]);

  useEffect(() => {
    if (!enabled) return;
    const stream = openSupportChatStream({
      onEvent: (event) => {
        setThreads((current) => prependThread(current, event.thread));
        const openId = selectedIdRef.current;
        if (!openId || event.thread.id !== openId) return;
        setMessages((current) =>
          current.some((row) => row.id === event.message.id)
            ? current
            : [...current, event.message],
        );
        if (event.message.mine) return;
        void markSupportChatRead(event.thread.id)
          .then((result) => {
            const fresh = result.thread;
            if (fresh) setThreads((current) => replaceThread(current, fresh));
          })
          .catch(() => {});
      },
    });
    return () => stream.close();
  }, [enabled]);

  async function openNew() {
    if (opening) return;
    setOpening(true);
    setError(null);
    try {
      const opened = await openSupportChatThread();
      setThreads((current) => replaceThread(current, opened.thread));
      onSelectRef.current(opened.thread.id);
    } catch (err) {
      setError(supportErrorCopy(err, "start a new chat"));
    } finally {
      setOpening(false);
    }
  }

  /** Resolves true when the message went out, so the composer can clear. */
  async function send(body: string, files: File[]): Promise<boolean> {
    if (!selectedId || sending) return false;
    if (!body && !files.length) return false;
    setSending(true);
    setError(null);
    try {
      const uploadedIds: string[] = [];
      for (const file of files) {
        const stored = await uploadSupportChatImage(file);
        uploadedIds.push(stored.fileId);
      }
      const posted = uploadedIds.length
        ? await sendSupportChatMessage(body, selectedId, uploadedIds)
        : await sendSupportChatMessage(body, selectedId);
      if (posted.thread.id !== selectedIdRef.current)
        onSelectRef.current(posted.thread.id);
      setMessages((current) =>
        current.some((row) => row.id === posted.message.id)
          ? current
          : [...current, posted.message],
      );
      setThreads((current) => prependThread(current, posted.thread));
      return true;
    } catch (err) {
      setError(supportErrorCopy(err, "send that message"));
      return false;
    } finally {
      setSending(false);
    }
  }

  /** Resolves true when the chat is gone. */
  async function remove(): Promise<boolean> {
    if (!selectedId || deleting) return false;
    setDeleting(true);
    try {
      const id = selectedId;
      await deleteSupportChatThread(id);
      setThreads((current) => (current ?? []).filter((row) => row.id !== id));
      if (selectedIdRef.current === id) onSelectRef.current(null);
      setMessages([]);
      return true;
    } catch (err) {
      setError(supportErrorCopy(err, "delete this chat"));
      return false;
    } finally {
      setDeleting(false);
    }
  }

  function retry() {
    if (!threads) {
      setInboxNonce((n) => n + 1);
      return;
    }
    if (selectedId) setThreadNonce((n) => n + 1);
    else setInboxNonce((n) => n + 1);
  }

  return {
    threads,
    messages,
    loading,
    threadLoading,
    opening,
    sending,
    deleting,
    error,
    setError,
    messageQuery,
    setMessageQuery,
    searchResults,
    photos,
    selected: threads?.find((thread) => thread.id === selectedId) ?? null,
    openNew,
    send,
    remove,
    retry,
  };
}
