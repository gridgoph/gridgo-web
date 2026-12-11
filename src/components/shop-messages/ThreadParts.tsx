"use client";

import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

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
      <Button
        variant="ghost"
        size="icon"
        className="-ml-2 shrink-0 md:hidden"
        aria-label="All messages"
        onClick={onBack}
      >
        <ChevronLeft aria-hidden />
      </Button>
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
