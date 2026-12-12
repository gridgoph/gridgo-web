"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import * as pickupApi from "@/lib/api/supplier-pickup";
import {
  PICKUP_CHAT_IMAGE_MAX_COUNT,
  PICKUP_CHAT_POLL_MS,
  pickupChatUnavailable,
  pickupSendError,
  validatePickupImage,
  type PickupChatMessage,
  type PickupChatSummary,
  type PickupChatUnavailable,
} from "@/lib/pickup-chat";

/**
 * One job's rider chat: the read (which marks the rider's messages read),
 * the poll, photos waiting to go, and the send. The job page and Messages
 * draw it their own way from this one hook.
 */
export function usePickupChat(
  orderId: string,
  fallback: PickupChatSummary,
  options: { onRead?: () => void } = {},
) {
  const [chat, setChat] = useState<PickupChatSummary | null>(fallback);
  const [messages, setMessages] = useState<PickupChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<PickupChatUnavailable | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const onRead = useRef(options.onRead);
  onRead.current = options.onRead;
  // The list's unread count came from the job; the first read clears it.
  const unreadAtOpen = useRef(fallback.unread);

  const load = useCallback(async () => {
    try {
      const result = await pickupApi.getPickupChat(orderId);
      setUnavailable(null);
      setLoadError(null);
      if (result.chat) setChat(result.chat);
      setMessages(result.messages);
      if (unreadAtOpen.current > 0) {
        unreadAtOpen.current = 0;
        onRead.current?.();
      }
    } catch (error) {
      const closed = pickupChatUnavailable(error);
      if (closed) {
        setUnavailable(closed);
        setChat(null);
        setMessages([]);
      } else {
        setLoadError(
          "Could not load your messages. Check your connection and try again.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    let gone = false;
    const run = () => {
      if (!gone) void load();
    };
    run();
    const timer = setInterval(run, PICKUP_CHAT_POLL_MS);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [load]);

  const open = chat?.status === "open";

  /** Adds photos one by one, stopping at the first that cannot go. */
  const addFiles = (files: Iterable<File>) => {
    const next = [...pending];
    for (const file of files) {
      const problem = validatePickupImage(file);
      if (problem) {
        setSendError(problem);
        return;
      }
      if (next.length >= PICKUP_CHAT_IMAGE_MAX_COUNT) {
        setSendError(
          `A message can include up to ${PICKUP_CHAT_IMAGE_MAX_COUNT} photos.`,
        );
        return;
      }
      next.push(file);
    }
    setSendError(null);
    setPending(next);
  };

  const removeFile = (index: number) =>
    setPending((current) => current.filter((_, at) => at !== index));

  const send = async () => {
    const body = draft.trim();
    if ((!body && pending.length === 0) || sending || !open) return;
    setSending(true);
    setSendError(null);
    try {
      const fileIds: string[] = [];
      for (const file of pending) {
        const stored = await pickupApi.uploadPickupChatImage(file);
        fileIds.push(stored.fileId);
      }
      const posted = fileIds.length
        ? await pickupApi.sendPickupMessage(orderId, body, { attachmentFileIds: fileIds })
        : await pickupApi.sendPickupMessage(orderId, body);
      setDraft("");
      setPending([]);
      if (posted.chat) setChat(posted.chat);
      setMessages((current) =>
        current.some((row) => row.id === posted.message.id)
          ? current
          : [...current, posted.message],
      );
    } catch (error) {
      setSendError(pickupSendError(error));
      void load();
    } finally {
      setSending(false);
    }
  };

  return {
    chat,
    messages,
    loading,
    loadError,
    unavailable,
    open,
    draft,
    setDraft,
    pending,
    addFiles,
    removeFile,
    sending,
    sendError,
    setSendError,
    send,
    reload: load,
  };
}

export type PickupChatState = ReturnType<typeof usePickupChat>;
