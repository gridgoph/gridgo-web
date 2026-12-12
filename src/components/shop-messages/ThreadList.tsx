"use client";

import type { ReactNode } from "react";

import { ScrollArea } from "@/components/ui/scroll-area";
import type { MessageRow, MessageSection, MessageThreadKey } from "@/lib/shop-messages";
import { sameThread } from "@/lib/shop-messages";
import { cn } from "@/lib/utils";

function rowLabel(row: MessageRow): string {
  return [
    row.title,
    row.subtitle,
    row.preview,
    row.unread > 0 ? `${row.unread} unread` : null,
    row.waiting,
  ]
    .filter(Boolean)
    .join(", ");
}

/** One conversation in the list, as the prototype's thread row. */
export function ThreadRow({
  row,
  active,
  onSelect,
}: {
  row: MessageRow;
  active: boolean;
  onSelect: (key: MessageThreadKey) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(row.key)}
        aria-current={active ? "true" : undefined}
        aria-label={rowLabel(row)}
        data-testid="message-row"
        className={cn(
          "border-outline-subtle flex w-full flex-col items-start gap-0.5 border-b px-3.5 py-2.5 text-left",
          active
            ? "bg-action-yellow/30 dark:bg-action-yellow/18"
            : "hover:bg-overlay-hover",
        )}
      >
        <span className="flex w-full items-baseline gap-2">
          <span
            className="text-text-primary min-w-0 flex-1 truncate text-[14px] leading-5"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {row.title}
          </span>
          {row.unread > 0 ? (
            <span
              className="bg-primary text-primary-foreground gg-shop-num inline-flex min-w-5 shrink-0 items-center justify-center rounded-pill px-1.5 text-[11px] leading-5"
              aria-hidden
              data-testid="message-unread"
            >
              {row.unread > 99 ? "99+" : row.unread}
            </span>
          ) : null}
        </span>
        <span className="text-text-muted block w-full truncate text-[12.5px] leading-4">
          {row.subtitle}
        </span>
        {row.preview ? (
          <span
            className={cn(
              "line-clamp-2 block w-full text-[12.5px] leading-4",
              row.unread > 0 ? "text-text-primary" : "text-text-muted",
            )}
          >
            {row.preview}
          </span>
        ) : null}
        {row.waiting ? (
          <span
            className="text-text-primary block text-[12px] leading-4"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {row.waiting}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/**
 * The left pane: each section's small heading, then its rows. A section
 * with nothing in it says where that kind of chat comes from.
 */
export function ThreadList({
  sections,
  selected,
  onSelect,
  empty,
  headerAction,
  footer,
  status,
}: {
  sections: MessageSection[];
  selected: MessageThreadKey | null;
  onSelect: (key: MessageThreadKey) => void;
  empty: Record<MessageSection["id"], ReactNode>;
  /** Beside a section heading (GRIDGO's New chat). */
  headerAction?: Partial<Record<MessageSection["id"], ReactNode>>;
  /** Under a section's rows (GRIDGO's pages). */
  footer?: Partial<Record<MessageSection["id"], ReactNode>>;
  /** Loading or a failed read, in place of a section's rows. */
  status?: Partial<Record<MessageSection["id"], ReactNode>>;
}) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <nav className="flex flex-col" aria-label="Conversations">
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`messages-${section.id}`}>
            <div className="flex min-h-9 items-center justify-between gap-2 px-3.5 pt-2 pb-1">
              <h2
                id={`messages-${section.id}`}
                className="text-text-muted m-0 text-[11.5px] leading-4"
                style={{ fontFamily: "var(--font-bold)" }}
              >
                {section.heading}
              </h2>
              {headerAction?.[section.id] ?? null}
            </div>
            {status?.[section.id] ? (
              <div className="border-outline-subtle border-b px-3.5 pb-3">
                {status[section.id]}
              </div>
            ) : section.rows.length ? (
              <ul className="m-0 list-none p-0">
                {section.rows.map((row) => (
                  <ThreadRow
                    key={`${row.key.kind}:${row.key.kind === "gridgo" ? row.key.threadId : row.key.orderId}`}
                    row={row}
                    active={sameThread(row.key, selected)}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            ) : (
              <div className="text-text-muted border-outline-subtle border-b px-3.5 pb-3 text-[12.5px] leading-4">
                {empty[section.id]}
              </div>
            )}
            {footer?.[section.id] ? (
              <div className="px-3.5 py-2">{footer[section.id]}</div>
            ) : null}
          </section>
        ))}
      </nav>
    </ScrollArea>
  );
}
