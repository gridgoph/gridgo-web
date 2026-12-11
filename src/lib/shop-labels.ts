/**
 * The two labels every shop ticket carries (shop redesign, plan PR 2): what
 * kind of order it is, and how the shop gets paid. Pure: the words live here,
 * the look in `src/components/shop/OrderLabels.tsx` over the `gg-shop-label-*`
 * tokens in `globals.css`.
 *
 * Older-server safe. A field the API did not send reads as "not known" and
 * changes nothing: no `bigOrder` is never a Big order, and no payment facts
 * draw no payment label (never a guessed "Cash", which could cost the shop the
 * job's money).
 */
import type { Order, ShopClientPaymentMethod } from "@/lib/api/types";
import {
  PAYMENT_NOT_CHOSEN,
  expressPaymentNotChosen,
  isExpressDocumentOrder,
  paymentKind,
} from "@/lib/express-shop";
import { EXPRESS_LABEL } from "@/lib/express";

export type ShopOrderType = "express" | "regular" | "big";
export type ShopPaymentLabel = "qr" | "cash" | "voucher";
export type ShopLabelForm = "long" | "short";

type TypeFields = Partial<Pick<Order, "orderType" | "bigOrder">>;
type PaymentFields = Partial<
  Pick<
    Order,
    | "orderType"
    | "clientPayment"
    | "paymentClassification"
    | "paymentMethod"
    | "payments"
    | "expressOrder"
    | "state"
  >
>;

/**
 * Express from Express's document flow (`orderType`, never the older
 * `express: true` scheduling tag); Big order only when the API says
 * `bigOrder.isBigOrder`; everything else Regular. Express wins over Big order:
 * it decides the one-minute answer and the daily cash-out.
 */
export function orderTypeOf(order: TypeFields | null | undefined): ShopOrderType {
  if (isExpressDocumentOrder(order)) return "express";
  if (order?.bigOrder?.isBigOrder === true) return "big";
  return "regular";
}

const KNOWN_METHODS: ReadonlySet<ShopClientPaymentMethod> = new Set([
  "in_app_qr",
  "cash_to_rider",
  "voucher",
  "counter_cash",
]);

/**
 * From the shop-money snapshot (`clientPayment.methods`), the most specific
 * fact: it alone tells counter cash from cash on delivery (cash to a rider). A
 * voucher beside another method only covered part of the price, so the other
 * method says how the rest was paid. `undefined` means the snapshot is absent
 * or names nothing this portal knows; `null` means it is known and has no
 * shop label (cash to a rider is collected by the rider, not at the counter).
 */
function fromClientPayment(order: PaymentFields): ShopPaymentLabel | null | undefined {
  const raw = order.clientPayment?.methods;
  if (!Array.isArray(raw)) return undefined;
  const methods = raw.filter((m): m is ShopClientPaymentMethod => KNOWN_METHODS.has(m));
  if (methods.length === 0) return undefined;
  if (methods.includes("counter_cash")) return "cash";
  if (methods.includes("in_app_qr")) return "qr";
  if (methods.includes("cash_to_rider")) return null;
  return "voucher";
}

/**
 * How the shop gets paid: QR (the client paid GRIDGO, GRIDGO pays the shop),
 * Cash on counter, or Voucher. `clientPayment.methods` first, then an
 * owner-view `paymentMethod: "counter_cash"`, then `paymentKind`'s reading of
 * `paymentClassification` and the payment method. Null when none is known.
 *
 * Without the snapshot, a plain "cash" method or classification is shared by
 * Express counter cash and cash on delivery (the Staff projection maps both to
 * `cash`). Only Express cash is always taken at the counter, so "cash" draws
 * Cash on counter on an Express order and no label on any other order.
 */
export function paymentOf(
  order: PaymentFields | null | undefined,
): ShopPaymentLabel | null {
  if (!order) return null;
  // An accept-first offer has a default QR installment before the client has
  // chosen anything: no label until they do (`paymentNotChosen`).
  if (expressPaymentNotChosen(order)) return null;
  const snapshot = fromClientPayment(order);
  if (snapshot !== undefined) return snapshot;
  if (order.paymentMethod === "counter_cash") return "cash";
  const kind = paymentKind(order);
  if (kind === "in_app") return "qr";
  if (kind === "cash") return isExpressDocumentOrder(order) ? "cash" : null;
  return kind;
}

const TYPE_WORDS: Record<ShopOrderType, string> = {
  express: EXPRESS_LABEL,
  regular: "Regular",
  big: "Big order",
};

const PAYMENT_WORDS: Record<ShopPaymentLabel, Record<ShopLabelForm, string>> = {
  qr: { long: "QR · GRIDGO pays you", short: "QR" },
  cash: { long: "Cash on counter", short: "Cash" },
  voucher: { long: "Voucher · GRIDGO pays you", short: "Voucher" },
};

/**
 * True while an accept-first Express offer waits for the client to choose how
 * to pay (`expressPaymentNotChosen`): the ticket says so instead of a payment
 * label it cannot know yet.
 */
export function paymentNotChosen(order: PaymentFields | null | undefined): boolean {
  return expressPaymentNotChosen(order);
}

export const NOT_CHOSEN_WORDS: Record<ShopLabelForm, string> = {
  long: PAYMENT_NOT_CHOSEN,
  short: "Not paid yet",
};

/** The order-type words; the same in both forms. */
export function orderTypeLabel(type: ShopOrderType): string {
  return TYPE_WORDS[type];
}

/** "QR · GRIDGO pays you" on a ticket, "QR" on a mini ticket. */
export function paymentLabel(
  payment: ShopPaymentLabel,
  form: ShopLabelForm = "long",
): string {
  return PAYMENT_WORDS[payment][form];
}

/** Every label in legend order: the three order types, then the payments. */
export const ORDER_TYPES: readonly ShopOrderType[] = ["express", "regular", "big"];
export const PAYMENT_LABELS: readonly ShopPaymentLabel[] = ["qr", "cash", "voucher"];
