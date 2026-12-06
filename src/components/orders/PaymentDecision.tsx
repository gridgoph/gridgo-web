"use client";

import { useEffect, useState } from "react";

import { PaymentSummary } from "@/components/orders/PaymentSummary";
import { RejectPaymentDialog, rejectPaymentCopy } from "@/components/orders/RejectPaymentDialog";
import { Button } from "@/components/ui/button";
import type { Order, PaymentInstallment } from "@/lib/api/types";
import { paymentOf } from "@/lib/payments";

/** A cancelled order's receipt that was never decided: Confirm or Reject would revive it. */
export const CANCELLED_RECEIPT_UNDECIDED =
  "This order is cancelled. Its receipt was never decided, so it cannot be confirmed or rejected here.";

/**
 * An order's own payment, with Confirm and Reject beside the installment that
 * is waiting on a decision. The QR proof and the reference the client sent sit
 * on the same card, so the transfer is checked where it is decided. The order
 * workspace's Payment step and the queue's Confirm payment sheet both draw this.
 */
export function PaymentDecision({
  order,
  busy,
  rejectError,
  onConfirm,
  onReject,
  onRejectOpen,
}: {
  order: Order;
  busy: boolean;
  rejectError?: string | null;
  onConfirm: (installment: PaymentInstallment) => void;
  onReject: (
    installment: PaymentInstallment,
    reason: string,
  ) => Promise<boolean | void> | boolean | void;
  onRejectOpen?: () => void;
}) {
  const [rejecting, setRejecting] = useState<PaymentInstallment | null>(null);
  const cancelled = order.state === "cancelled";

  useEffect(() => {
    setRejecting(null);
  }, [order.id]);

  useEffect(() => {
    if (rejecting && paymentOf(order, rejecting)?.status !== "pending_confirmation") {
      setRejecting(null);
    }
  }, [order, rejecting]);

  const activePayment = rejecting ? paymentOf(order, rejecting) : undefined;
  const copy = rejecting
    ? rejectPaymentCopy({
        order,
        installment: rejecting,
        amountMinor: activePayment?.amountMinor,
      })
    : null;

  async function confirmReject(reason: string) {
    if (!rejecting) return;
    const outcome = await onReject(rejecting, reason);
    if (outcome !== false) setRejecting(null);
  }

  return (
    <>
      <PaymentSummary
        order={order}
        renderActions={(installment) =>
          paymentOf(order, installment)?.status !== "pending_confirmation" ? null : cancelled ? (
            // Confirm or Reject would bring a cancelled order back (the API
            // does not check the state), so a cancelled order offers neither.
            <p className="text-caption text-text-secondary m-0 mt-3">
              {CANCELLED_RECEIPT_UNDECIDED}
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-caption text-text-secondary m-0">
                Check the transfer against the amount and receipt before confirming.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  onClick={() => onConfirm(installment)}
                  disabled={busy}
                >
                  {installment === "balance"
                    ? "Confirm balance payment"
                    : "Confirm this payment"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    onRejectOpen?.();
                    setRejecting(installment);
                  }}
                >
                  {installment === "balance" ? "Reject balance" : "Reject"}
                </Button>
              </div>
            </div>
          )
        }
      />

      {copy && !cancelled ? (
        <RejectPaymentDialog
          open={rejecting !== null}
          title={copy.title}
          description={copy.description}
          confirmLabel={copy.confirmLabel}
          busy={busy}
          error={rejectError}
          onCancel={() => setRejecting(null)}
          onConfirm={(reason) => void confirmReject(reason)}
        />
      ) : null}
    </>
  );
}
