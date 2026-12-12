"use client";

import { BoardTicketCard } from "@/components/shop/BoardTicketCard";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { Button } from "@/components/ui/button";
import type { Order } from "@/lib/api/types";
import { orderReference } from "@/lib/order-reference";
import { boardTicket } from "@/lib/shop-board";
import { ticketName } from "@/lib/shop-board-ticket";

/**
 * The right pane of a job's chat: the ticket the chat is about, drawn as the
 * Board draws it, opening the ticket drawer. A job off the Board (let go,
 * cancelled) still shows its name and opens.
 */
export function LinkedTicket({
  job,
  orderId,
  showMoney,
  now,
  onOpen,
}: {
  job: Order | null;
  orderId: string;
  /** The Owner only, as on the Board. */
  showMoney: boolean;
  now: Date;
  onOpen: (orderId: string) => void;
}) {
  const ticket = job ? boardTicket(job, now) : null;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="linked-ticket-heading">
      <h2
        id="linked-ticket-heading"
        className="text-text-primary m-0 text-[17px] leading-6"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        The ticket
      </h2>
      {ticket ? (
        <BoardTicketCard
          ticket={ticket}
          showMoney={showMoney}
          now={now}
          onOpen={onOpen}
        />
      ) : (
        <div className="gg-shop-ticket flex flex-col gap-1.5 px-3 pt-2.5 pb-3">
          {job ? <OrderLabels order={job} /> : null}
          <span
            className="text-[14.5px] leading-snug"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {job ? ticketName(job) : "This job"}
          </span>
          <span className="gg-shop-num text-text-muted text-[11.5px]">
            {orderReference(orderId) ?? orderId}
          </span>
          <Button
            variant="secondary"
            className="mt-1 self-start"
            onClick={() => onOpen(orderId)}
          >
            Open the ticket
          </Button>
        </div>
      )}
      <p className="text-caption text-text-muted m-0">
        Open the ticket to see the files, the steps and what happened.
      </p>
    </section>
  );
}
