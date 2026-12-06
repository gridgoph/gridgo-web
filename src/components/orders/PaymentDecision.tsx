"use client";

import { useEffect, useState } from "react";

import { PaymentSummary } from "@/components/orders/PaymentSummary";
import { RejectPaymentDialog, rejectPaymentCopy } from "@/components/orders/RejectPaymentDialog";
import { Button } from "@/components/ui/button";
import type { Order, PaymentInstallment, Role } from "@/lib/api/types";
import { useTestOperations } from "@/lib/auth/test-operations";
import {
  CANCELLED_RECEIPT_BLOCKED_BY_CASE,
  CANCELLED_RECEIPT_DECIDABLE_COPY,
  CANCELLED_RECEIPT_RECONCILE_BY_HAND,
  canDecidePaymentReceipt,
  cancelledReceiptPolicy,
} from "@/lib/order-cancel";
import { paymentOf } from "@/lib/payments";

export { CANCELLED_RECEIPT_RECONCILE_BY_HAND };

/**
 * An order's own payment, with Confirm and Reject beside the installment that
 * is waiting on a decision. The QR proof and the reference the client sent sit
 * on the same card, so the transfer is checked where it is decided. The order
 * workspace's Payment step and the queue's Confirm payment sheet both draw this.
 *
 * On a cancelled order, only the receipts the server still decides without
 * reopening the order (`balance`/`final_online`, or an Express instant receipt
 * with non-null `expressOrder.payment.release`) offer Confirm and Reject; the
 * rest stay read-only to reconcile by hand (`409 payment_order_cancelled`).
 */
export function PaymentDecision({
  order,
  busy,
  role,
  testOperations,
  rejectError,
  onConfirm,
  onReject,
  onRejectOpen,
  onRejectForceClosed,
}: {
  order: Order;
  busy: boolean;
  role?: Role;
  testOperations?: boolean;
  rejectError?: string | null;
  onConfirm: (installment: PaymentInstallment) => void;
  onReject: (
    installment: PaymentInstallment,
    reason: string,
  ) => Promise<boolean | void> | boolean | void;
  onRejectOpen?: () => void;
  /** Called when a reloaded order stops allowing rejection while the dialog was open. */
  onRejectForceClosed?: () => void;
}) {
  const [rejecting, setRejecting] = useState<PaymentInstallment | null>(null);
  const contextTestOperations = useTestOperations();
  const effectiveTestOperations = testOperations ?? contextTestOperations;

  useEffect(() => {
    setRejecting(null);
  }, [order.id]);

  useEffect(() => {
    if (
      rejecting &&
      !canDecidePaymentReceipt(order, rejecting, {
        role,
        testOperations: effectiveTestOperations,
      })
    ) {
      setRejecting(null);
      onRejectForceClosed?.();
    }
  }, [order, rejecting, role, effectiveTestOperations, onRejectForceClosed]);

  const activePayment = rejecting ? paymentOf(order, rejecting) : undefined;
  const canRejectActive =
    rejecting !== null &&
    canDecidePaymentReceipt(order, rejecting, {
      role,
      testOperations: effectiveTestOperations,
    });
  const copy =
    rejecting && canRejectActive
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
        renderActions={(installment) => {
          if (paymentOf(order, installment)?.status !== "pending_confirmation") return null;
          const policy = cancelledReceiptPolicy(order, installment, {
            role,
            testOperations: effectiveTestOperations,
          });
          if (policy === "forbidden" || policy === "cash_route") return null;
          if (policy === "reconcile_by_hand") {
            return (
              <p className="text-caption text-text-secondary m-0 mt-3">
                {CANCELLED_RECEIPT_RECONCILE_BY_HAND}
              </p>
            );
          }
          if (policy === "blocked_by_case") {
            return (
              <p className="text-caption text-text-secondary m-0 mt-3">
                {CANCELLED_RECEIPT_BLOCKED_BY_CASE}
              </p>
            );
          }
          const isCancelledDecidable = policy === "decidable";
          return (
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-caption text-text-secondary m-0">
                {isCancelledDecidable
                  ? CANCELLED_RECEIPT_DECIDABLE_COPY
                  : "Check the transfer against the amount and receipt before confirming."}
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
          );
        }}
      />

      {copy ? (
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
