import { TicketPercent, Zap } from "lucide-react";

import type { Order } from "@/lib/api/types";
import {
  NOT_CHOSEN_WORDS,
  ORDER_TYPES,
  PAYMENT_LABELS,
  orderTypeLabel,
  orderTypeOf,
  paymentLabel,
  paymentNotChosen,
  paymentOf,
  type ShopLabelForm,
  type ShopOrderType,
  type ShopPaymentLabel,
} from "@/lib/shop-labels";
import { cn } from "@/lib/utils";

/*
 * The shop ticket's two labels: order type, then how the shop gets paid
 * (`src/lib/shop-labels.ts`). Tags, not statuses: each carries its meaning in
 * words, so colour is never the only signal. The look comes only from the
 * `gg-shop-label-*` tokens; this file adds no colour of its own.
 *
 * A voucher has no label token yet, so it takes the neutral outline with a
 * ticket glyph, and reads differently from Regular by its word and glyph.
 */

const TYPE_CLASS: Record<ShopOrderType, string> = {
  express: "gg-shop-label gg-shop-label-express",
  regular: "gg-shop-label gg-shop-label-regular",
  big: "gg-shop-label gg-shop-label-big",
};

const PAYMENT_CLASS: Record<ShopPaymentLabel, string> = {
  qr: "gg-shop-label gg-shop-label-qr",
  cash: "gg-shop-label gg-shop-label-cash",
  voucher: "gg-shop-label gg-shop-label-regular",
};

export function OrderTypeLabel({ type }: { type: ShopOrderType }) {
  return (
    <span className={TYPE_CLASS[type]} data-label={`type-${type}`}>
      {type === "express" ? <Zap size={11} strokeWidth={2.5} aria-hidden /> : null}
      <span>{orderTypeLabel(type)}</span>
    </span>
  );
}

/**
 * The short form shows "QR" or "Cash" but is read aloud in full, so a screen
 * reader never hears a bare abbreviation.
 */
export function PaymentLabel({
  payment,
  form = "long",
}: {
  payment: ShopPaymentLabel;
  form?: ShopLabelForm;
}) {
  const long = paymentLabel(payment, "long");
  const shown = paymentLabel(payment, form);
  return (
    <span
      className={PAYMENT_CLASS[payment]}
      data-label={`payment-${payment}`}
      title={form === "short" ? long : undefined}
    >
      {payment === "voucher" ? (
        <TicketPercent size={11} strokeWidth={2.5} aria-hidden />
      ) : null}
      {shown === long ? (
        <span>{long}</span>
      ) : (
        <>
          <span aria-hidden>{shown}</span>
          <span className="sr-only">{long}</span>
        </>
      )}
    </span>
  );
}

/**
 * An accept-first Express offer before the client has paid: a quiet dashed
 * outline in muted ink, so it reads as "not yet" beside the coloured labels.
 */
export function PaymentNotChosenLabel({ form = "long" }: { form?: ShopLabelForm }) {
  const long = NOT_CHOSEN_WORDS.long;
  const shown = NOT_CHOSEN_WORDS[form];
  return (
    <span
      className="gg-shop-label text-text-muted"
      // Inline: the label utility's own border shorthand would win the cascade.
      style={{ borderStyle: "dashed", borderColor: "var(--color-text-muted)" }}
      data-label="payment-not-chosen"
      title={form === "short" ? long : undefined}
    >
      {shown === long ? (
        <span>{long}</span>
      ) : (
        <>
          <span aria-hidden>{shown}</span>
          <span className="sr-only">{long}</span>
        </>
      )}
    </span>
  );
}

type LabelFields = Partial<
  Pick<
    Order,
    | "orderType"
    | "bigOrder"
    | "clientPayment"
    | "paymentClassification"
    | "paymentMethod"
    | "payments"
    | "expressOrder"
    | "state"
  >
>;

/**
 * Both labels for one order. The payment label is left out when no payment
 * fact is known (an older API), never guessed.
 */
export function OrderLabels({
  order,
  form = "long",
  className,
}: {
  order: LabelFields;
  form?: ShopLabelForm;
  className?: string;
}) {
  const payment = paymentOf(order);
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <OrderTypeLabel type={orderTypeOf(order)} />
      {payment ? (
        <PaymentLabel payment={payment} form={form} />
      ) : paymentNotChosen(order) ? (
        <PaymentNotChosenLabel form={form} />
      ) : null}
    </span>
  );
}

/** Every label a ticket can carry, the board's key. */
export function OrderLabelsLegend({
  form = "long",
  className,
}: {
  form?: ShopLabelForm;
  className?: string;
}) {
  return (
    <ul
      aria-label="Label key"
      className={cn("flex flex-wrap items-center gap-1.5", className)}
    >
      {ORDER_TYPES.map((type) => (
        <li key={type}>
          <OrderTypeLabel type={type} />
        </li>
      ))}
      {PAYMENT_LABELS.map((payment) => (
        <li key={payment}>
          <PaymentLabel payment={payment} form={form} />
        </li>
      ))}
    </ul>
  );
}
