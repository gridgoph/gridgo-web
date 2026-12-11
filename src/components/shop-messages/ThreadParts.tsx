"use client";

import { useEffect, useRef, type ReactElement, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

import { formatChatTime } from "@/components/chat/groupChatRuns";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A small icon action with its name in a tooltip, as everywhere in the web
 * app. The child keeps its own `aria-label`; the tooltip is for the eye.
 */
export function IconTip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Whose line a bubble is: yours, a teammate's (still the shop's side), or theirs. */
export type BubbleSide = "mine" | "team" | "theirs";

/**
 * The one chat bubble on Messages, as the prototype's `.bub`: the shop's
 * side on the right (yours in yellow, a teammate's in a quiet yellow tint
 * with their first name), the other side on the left in grey, the time
 * under the words. Client, GRIDGO and rider chats all draw with it.
 */
export function MessageBubble({
  side,
  name,
  srName,
  time,
  children,
}: {
  side: BubbleSide;
  /** Shown above the words for a teammate or a named other party. */
  name?: string | null;
  /** Who wrote it, for a screen reader, when no name shows. */
  srName?: string;
  time: string;
  children: ReactNode;
}) {
  const shop = side !== "theirs";
  return (
    <div
      className={cn(
        "flex max-w-[75%] flex-col gap-1 rounded-2xl px-3.5 py-2 text-[14px] leading-snug",
        shop ? "self-end rounded-br-md" : "self-start rounded-bl-md",
        side === "mine" && "bg-action-yellow text-action-yellow-on",
        side === "team" &&
          "bg-action-yellow/25 text-text-primary dark:bg-action-yellow/15",
        side === "theirs" && "bg-surface-variant text-text-primary",
      )}
      data-testid="chat-bubble"
      data-side={side}
      data-mine={side === "mine" ? "true" : undefined}
    >
      {name ? (
        <span
          className="text-[11.5px] leading-4"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {name}
        </span>
      ) : (
        <span className="sr-only">{srName ?? (side === "mine" ? "You" : "")}</span>
      )}
      {children}
      <span
        className={cn(
          "text-[11px] leading-3",
          side === "mine" ? "opacity-70" : "text-text-muted",
          shop && "self-end",
        )}
      >
        {formatChatTime(time)}
      </span>
    </div>
  );
}

/** A day between messages ("Today", "Mon 9 Dec"). */
export function DayChip({ label }: { label: string }) {
  return (
    <p className="text-caption text-text-muted m-0 self-center" data-testid="chat-day">
      {label}
    </p>
  );
}

/**
 * The scrolling transcript of the middle pane, in the shadcn ScrollArea.
 * It keeps to the newest line while the reader is at the bottom and leaves
 * them where they are when they scrolled up to read.
 */
export function Transcript({
  label,
  count,
  testId,
  children,
}: {
  label: string;
  /** How many lines there are; a new one scrolls down if the reader is at the end. */
  count: number;
  testId?: string;
  children: ReactNode;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const pinned = useRef(true);

  useEffect(() => {
    if (!pinned.current) return;
    const end = endRef.current;
    const viewport = end?.closest<HTMLElement>("[data-slot=scroll-area-viewport]");
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [count]);

  return (
    <ScrollArea
      className="min-h-0 flex-1"
      onScrollCapture={(event) => {
        const box = event.target as HTMLElement;
        if (box.dataset?.slot !== "scroll-area-viewport") return;
        pinned.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      }}
    >
      <div
        className="flex flex-col gap-2 px-4 py-4"
        role="log"
        aria-label={label}
        data-testid={testId}
      >
        {children}
        <div ref={endRef} aria-hidden />
      </div>
    </ScrollArea>
  );
}

/**
 * The middle pane's head: who the chat is with and what it is about, as the
 * prototype's thread header. Below 768px the list and the chat take turns,
 * so the head carries the way back.
 */
export function ThreadHeader({
  title,
  subtitle,
  onBack,
  aside,
}: {
  title: string;
  subtitle?: string | null;
  onBack: () => void;
  aside?: ReactNode;
}) {
  return (
    <header className="border-outline flex shrink-0 items-center gap-2 border-b px-4 py-3">
      <span className="-ml-2 inline-flex md:hidden">
        <IconTip label="All messages">
          <Button variant="ghost" size="icon" aria-label="All messages" onClick={onBack}>
            <ChevronLeft aria-hidden />
          </Button>
        </IconTip>
      </span>
      <div className="min-w-0 flex-1">
        <h2
          className="text-text-primary m-0 truncate text-[15px] leading-5"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {title}
        </h2>
        {subtitle ? (
          <p className="text-text-muted m-0 truncate text-xs leading-4">{subtitle}</p>
        ) : null}
      </div>
      {aside ? <div className="flex shrink-0 items-center gap-2">{aside}</div> : null}
    </header>
  );
}

/**
 * The composer: a round field, an optional extra (attach, Change price) and
 * the pane's one yellow Send. Enter sends; Shift+Enter starts a new line.
 */
export function Composer({
  value,
  onChange,
  onSend,
  sending,
  canSend,
  placeholder,
  label,
  maxLength,
  attach,
  extra,
  pending,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sending: boolean;
  canSend: boolean;
  placeholder: string;
  label: string;
  maxLength: number;
  attach?: ReactNode;
  extra?: ReactNode;
  /** "2 photos ready to send". */
  pending?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <form
      className="border-outline flex shrink-0 flex-col gap-2 border-t px-3 py-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !sending) onSend();
      }}
    >
      {pending ? <div className="text-caption text-text-muted m-0">{pending}</div> : null}
      <div className="flex items-end gap-2">
        {attach}
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (canSend && !sending) onSend();
            }
          }}
          placeholder={placeholder}
          aria-label={label}
          rows={1}
          maxLength={maxLength}
          disabled={sending || disabled}
          className="bg-canvas border-outline max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[22px] border-[1.5px] px-4 py-2.5 text-base md:text-[15px]"
        />
        {extra}
        <Button
          type="submit"
          variant="primary"
          className="min-w-[5.5rem] rounded-pill"
          disabled={sending || disabled || !canSend}
          aria-busy={sending}
        >
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
