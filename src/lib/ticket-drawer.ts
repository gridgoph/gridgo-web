/**
 * What the shop's ticket drawer says (shop redesign, plan PR 7): the lane
 * steps across its top, the facts list, and the pay box. Pure: the drawer
 * itself is `src/app/supplier/_components/ticket/TicketDrawer.tsx`, and every
 * step it offers is the job page's own (`useJobWork`).
 *
 * The pay box follows the order's own settlement as the API reads it
 * (default D4-A): the daily cash-out for an order GRIDGO settles daily, its
 * stages for a staged one, the counter for cash. Nothing here writes a
 * percentage, a time or a fee: the stages come from `payoutMilestones`, the
 * cash-out time from GRIDGO's setting, and the cash to collect from
 * `expressOrder.counterCollection`.
 */
import type { Order } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import {
  ALREADY_PAID,
  counterCashMinor,
  expressPaymentNotChosen,
  expressView,
  fulfilmentLine,
  isExpressDocumentOrder,
  settingsLine,
  workLine,
} from "@/lib/express-shop";
import { BOARD_LANES, PAYMENT_WAIT, boardHome, type BoardLaneId } from "@/lib/shop-board";
import { orderSelectionSummary } from "@/lib/product-selection";
import { ticketQuantity } from "@/lib/shop-board-ticket";
import { presentOrderState, type StatePresentation } from "@/lib/order-state";
import { ridersPack, shopFinishedStep } from "@/lib/shop-handover";
import { paymentOf, type ShopPaymentLabel } from "@/lib/shop-labels";
import { clockLabel } from "@/lib/supplier-money";

/* -------------------------------------------------------------------------- */
/* Lane steps                                                                  */

export type TicketStep = {
  id: BoardLaneId;
  name: string;
  /** Passed, the one the ticket is in, or still ahead. */
  at: "done" | "now" | "next";
};

/**
 * The lanes this ticket passes through, with where it is now. GRIDGO checks
 * is drawn only for an order whose finished photos GRIDGO reviews (a
 * rider-packs handover) or that is in that lane now (default D2-A). Express
 * skips it: the API projects the rider-packs flow on Express orders too, but
 * an Express job goes New, Printing, Ready, Done. An approved review marks
 * GRIDGO checks done while the job waits there for the shop's Ready. Empty when the job is off the board (let
 * go, timed out, moved or cancelled): the status says where it stands.
 */
export function ticketSteps(order: Order, now: Date = new Date()): TicketStep[] {
  const home = boardHome(order, now);
  if (home === "off") return [];
  const checks =
    home === "checks" ||
    (!isExpressDocumentOrder(order) && (ridersPack(order) || shopFinishedStep(order) != null));
  const lanes = BOARD_LANES.filter((lane) => lane.id !== "checks" || checks);
  const index = lanes.findIndex((lane) => lane.id === home);
  // GRIDGO approved the finished photos: its checks are passed, and the
  // shop's Ready move is next. The ticket stays in that lane on the board.
  const checked = home === "checks" && shopFinishedStep(order)?.stage === "approved";
  return lanes.map((lane, position) => ({
    id: lane.id,
    name: lane.name,
    // Done is the end: a ticket there has passed it.
    at:
      position < index || (home === "done" && lane.id === "done") || (checked && lane.id === "checks")
        ? "done"
        : position === index
          ? "now"
          : "next",
  }));
}

/* -------------------------------------------------------------------------- */
/* Facts                                                                       */

/** "25 pages · B&W · A4, one side" for Express; the size and material otherwise. */
export function whatToMake(order: Order): string {
  if (isExpressDocumentOrder(order)) {
    return [workLine(order), settingsLine(order)].filter(Boolean).join(" · ");
  }
  const selection = orderSelectionSummary(order);
  if (selection) return selection;
  // The board ticket's own words for the unit ("200 packs of 100").
  const count = ticketQuantity(order);
  const quantity = count ? `${count.count} ${count.unit}` : null;
  return [quantity, order.size, order.material, order.finish].filter(Boolean).join(" · ") || order.title;
}

/**
 * Where the work goes once it leaves the shop. An Express order says pickup
 * or delivery; every other order is collected by a GRIDGO rider.
 */
export function goesTo(order: Order): string {
  if (expressView(order)) {
    return fulfilmentLine(order) === "Client picks up"
      ? "The client picks it up at your counter"
      : "A GRIDGO rider takes it to the client";
  }
  return "A GRIDGO rider collects it from your shop";
}

/* -------------------------------------------------------------------------- */
/* Pay box                                                                     */

export type TicketPay =
  /** GRIDGO pays the shop's price in the daily cash-out. */
  | { kind: "daily"; payment: ShopPaymentLabel | null; amountMinor: number | null }
  /** An accept-first offer: the client chooses how to pay after the shop accepts. */
  | { kind: "not_chosen"; amountMinor: number | null; offer: boolean }
  /** The client pays at the counter. */
  | { kind: "cash"; amountMinor: number | null; collectMinor: number | null }
  /** Cash on delivery: the GRIDGO rider pays the shop in cash at pickup. */
  | { kind: "rider_cash"; amountMinor: number | null }
  /** GRIDGO releases the shop's price in parts, by the order's own stages. */
  | { kind: "staged"; amountMinor: number | null; stages: number }
  /** Nothing known about how it is paid: only what the shop earns, if that. */
  | { kind: "unknown"; amountMinor: number | null };

/**
 * How this ticket pays the shop, read from the order. `staff` hides the
 * shop's own price (Money is the Owner's; the API also strips it for Staff).
 */
export function ticketPayOf(order: Order, { staff }: { staff: boolean }): TicketPay {
  const own = order.supplierSubtotalMinor ?? order.supplierPriceMinor;
  const amountMinor = !staff && typeof own === "number" ? own : null;
  if (expressPaymentNotChosen(order)) {
    // Still an offer, or accepted and waiting while the client chooses.
    return { kind: "not_chosen", amountMinor, offer: order.state === "supplier_assigned" };
  }
  const payment = paymentOf(order);
  if (payment === "cash") {
    return { kind: "cash", amountMinor, collectMinor: counterCashMinor(order) };
  }
  if (riderPaysCash(order)) {
    // The stage carries the frozen amount the rider pays; the shop's price otherwise.
    const stage = order.payoutMilestones?.find((m) => m.code === "cash_shop")?.amountMinor;
    const cashMinor = typeof stage === "number" && Number.isFinite(stage) ? stage : own;
    return { kind: "rider_cash", amountMinor: !staff && typeof cashMinor === "number" ? cashMinor : null };
  }
  const settlement = order.clientPayment?.settlement;
  const stages = order.payoutMilestones?.length ?? 0;
  if (settlement === "daily") return { kind: "daily", payment, amountMinor };
  if (settlement === "staged" || stages > 0) return { kind: "staged", amountMinor, stages };
  return { kind: "unknown", amountMinor };
}

/**
 * Cash on delivery (`CASH_ON_DELIVERY_API.md`, payout plan 3): the client
 * pays the rider, and the rider pays the shop in cash before pickup. Read
 * from the client's method, the order's cash block, or the plan's one
 * `cash_shop` stage, whichever the API sent.
 */
function riderPaysCash(order: Order): boolean {
  return (
    order.clientPayment?.methods?.includes("cash_to_rider") === true ||
    order.cash?.method === "cash" ||
    order.payoutMilestones?.some((m) => m.code === "cash_shop") === true
  );
}

export type PayBoxWords = { title: string; body: string } | null;

/**
 * The pay box's heading and sentence. `payoutTime` is GRIDGO's cash-out
 * setting ("16:00"), or null when it could not be read: the sentence then
 * names no time rather than a guessed one.
 */
export function payBoxWords(
  pay: TicketPay,
  { payoutTime, owner }: { payoutTime: string | null; owner: boolean },
): PayBoxWords {
  const amount = pay.amountMinor != null ? formatPhp(pay.amountMinor) : null;
  const priced = (lead: string) => (amount ? `${lead} · ${amount}` : lead);
  switch (pay.kind) {
    case "daily": {
      const when = payoutTime
        ? `in the daily cash-out at ${clockLabel(payoutTime)}, set by GRIDGO,`
        : "in GRIDGO's daily cash-out";
      return {
        title: priced(pay.payment === "qr" ? "GRIDGO pays you by QR" : "GRIDGO pays you"),
        body: `${amount ?? "Your price"} goes out ${when} once the order is done.`,
      };
    }
    case "not_chosen":
      // On an offer the card already shows what the shop earns: said once.
      // Accepted, the card is gone while the client pays, so the box says it.
      return pay.offer
        ? {
            title: "How you get paid",
            body: "The client chooses how to pay after you accept. This box shows how you get paid once they have.",
          }
        : {
            title: priced("How you get paid"),
            body: "You accepted. The client is choosing how to pay now; this box shows how you get paid once they have.",
          };
    case "cash": {
      if (pay.collectMinor === 0) {
        return { title: priced("Cash on counter"), body: ALREADY_PAID };
      }
      const collect = pay.collectMinor != null ? formatPhp(pay.collectMinor) : null;
      const lead = collect
        ? `The client pays ${collect} at your counter.`
        : "The client pays at your counter when they pick it up. The amount to collect shows here once GRIDGO sends it.";
      const keep = amount ? ` You keep ${amount}.` : "";
      const fee = owner ? " GRIDGO's fee is settled with Pay GRIDGO on your Money page." : "";
      return { title: priced("Cash on counter"), body: `${lead}${keep}${fee}` };
    }
    case "rider_cash":
      return {
        title: priced("The rider pays you in cash"),
        body: amount
          ? `The GRIDGO rider pays you ${amount} in cash at pickup.`
          : "The GRIDGO rider pays you in cash at pickup.",
      };
    case "staged":
      return {
        title: priced("GRIDGO pays you in parts"),
        // Counted, not asserted: older orders have four stages, newer three.
        body:
          pay.stages === 1
            ? "One release of your own price, paid by Operations once they have seen the proof."
            : pay.stages > 1
              ? `${pay.stages} parts of your own price, each released by Operations once they have seen the proof for that stage.`
              : "Parts of your own price, each released by Operations once they have seen the proof for that stage.",
      };
    case "unknown":
      return amount ? { title: `You earn ${amount} on this job`, body: "" } : null;
  }
}

/* -------------------------------------------------------------------------- */
/* Status chip                                                                 */

/**
 * The drawer's status chip. An Express job waiting on the client's payment
 * says so in the board's words: the regular chip for that state names a
 * downpayment, and Express is paid in full. Any other chip (a refund, a
 * recovery, a pause) is left as it is.
 */
export function drawerStatusOf(order: Order, status: StatePresentation): StatePresentation {
  if (!isExpressDocumentOrder(order)) return status;
  const wait = PAYMENT_WAIT[order.state];
  if (!wait) return status;
  const plain = [presentOrderState(order.state).label, presentOrderState(order.state, order).label];
  if (!plain.includes(status.label)) return status;
  return { label: wait, tone: "info", icon: "clock" };
}
