"use client";

/**
 * Confirm or reject a client's payment from the order queue, without opening
 * the order.
 *
 * The sheet draws the same decision the order workspace's Payment step draws
 * -- the amount, the reference the client sent, the QR proof, and the same
 * Confirm and Reject -- over a fresh read of the order, and sends the same
 * request. A grouped order's payment is the basket's, decided once for every
 * group, exactly as on the workspace. Nothing here is a shortcut past a check:
 * the API refuses whatever it refused before, and the reason is shown.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { BasketPayment } from "@/components/orders/BasketPayment";
import { PaymentDecision } from "@/components/orders/PaymentDecision";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { SkeletonLines } from "@/components/ui/loading";
import { toast } from "@/components/ui/toast";
import {
  confirmBasketPayment,
  confirmPayment,
  getBasket,
  getOrder,
  isApiError,
  rejectBasketPayment,
  rejectPayment,
} from "@/lib/api/client";
import type { Basket, Order, Role } from "@/lib/api/types";
import { clientLabel } from "@/lib/client-name";
import { paymentDecisionErrorMessage } from "@/lib/order-cancel";

type Props = {
  /** The queue's row; the sheet re-reads it before anything is decided. */
  order: Order | null;
  onClose: () => void;
  /** A decision went through: re-read the queue. */
  onDecided: () => void;
  /** Which tree "Open the whole order" stays in. */
  tree?: "ops" | "admin";
  /** Active portal role; defaults from `tree`. */
  role?: Role;
};

const FAILED = "That did not go through. Refresh the order and try again.";

export function ConfirmPaymentSheet({ order, onClose, onDecided, tree = "ops", role }: Props) {
  const [fresh, setFresh] = useState<Order | null>(null);
  const [basket, setBasket] = useState<Basket | null>(null);
  const [basketError, setBasketError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const rejectErrorRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const activeRole: Role = role ?? (tree === "admin" ? "super_admin" : "ops_admin");

  const orderId = order?.id ?? null;

  const reloadFresh = useCallback(async (id: string) => {
    try {
      const next = await getOrder(id);
      setFresh(next);
      if (next.basketId) {
        try {
          setBasket(await getBasket(next.basketId));
          setBasketError(null);
        } catch {
          setBasketError(
            "That payment could not be loaded, so it cannot be confirmed from here. Refresh the order to try again.",
          );
        }
      } else {
        setBasket(null);
        setBasketError(null);
      }
    } catch {
      /* Keep the existing snapshot and error visible if reload fails. */
    }
  }, []);

  const promoteRejectError = useCallback(() => {
    if (!rejectErrorRef.current) return;
    setActionError(rejectErrorRef.current);
    rejectErrorRef.current = null;
    setRejectError(null);
  }, []);

  useEffect(() => {
    setFresh(null);
    setBasket(null);
    setBasketError(null);
    setLoadError(null);
    setActionError(null);
    rejectErrorRef.current = null;
    setRejectError(null);
    if (!orderId) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await getOrder(orderId);
        if (cancelled) return;
        setFresh(next);
        if (next.basketId) {
          try {
            const read = await getBasket(next.basketId);
            if (!cancelled) setBasket(read);
          } catch {
            if (!cancelled) {
              setBasketError(
                "That payment could not be loaded, so it cannot be confirmed from here. Refresh the order to try again.",
              );
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            opsErrorMessage(err, "This order could not be loaded. Try again."),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  async function decide(
    done: string,
    action: () => Promise<unknown>,
    mode: "confirm" | "reject" = "confirm",
  ): Promise<boolean> {
    if (!fresh) return false;
    setBusy(true);
    setActionError(null);
    rejectErrorRef.current = null;
    setRejectError(null);
    try {
      await action();
      toast.add({
        type: "success",
        title: done,
        description: fresh.title || `Order ${fresh.id}`,
      });
      onDecided();
      onClose();
      return true;
    } catch (err) {
      const message = paymentDecisionErrorMessage(err, FAILED);
      if (mode === "reject") {
        rejectErrorRef.current = message;
        setRejectError(message);
      } else {
        setActionError(message);
      }
      if (!isApiError(err) || err.code !== "payment_rejection_reason_required") {
        void reloadFresh(fresh.id);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={order !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="gap-1 border-b border-border p-4 pr-14">
          <SheetTitle>Confirm payment</SheetTitle>
          <SheetDescription render={<div />}>
            <span className="text-body text-text-primary block">
              {order?.title || "Untitled order"}
            </span>
            <span className="text-caption text-text-secondary block">
              {order ? `${clientLabel(order)} · Order ${order.id}` : null}
            </span>
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 p-4">
          {loadError ? (
            <p className="text-body text-text-primary m-0" role="alert">
              {loadError}
            </p>
          ) : !fresh ? (
            <SkeletonLines lines={4} />
          ) : fresh.basketId ? (
            <BasketPayment
              order={fresh}
              basket={basket}
              basketError={basketError}
              tree={tree}
              role={activeRole}
              busy={busy}
              rejectError={rejectError}
              onRejectOpen={() => {
                rejectErrorRef.current = null;
                setRejectError(null);
              }}
              onRejectForceClosed={promoteRejectError}
              onConfirm={() =>
                void decide("Payment confirmed", () =>
                  confirmBasketPayment(fresh.basketId as string),
                )
              }
              onReject={(reason) =>
                decide(
                  "Payment sent back",
                  () => rejectBasketPayment(fresh.basketId as string, { reason }),
                  "reject",
                )
              }
            />
          ) : (
            <PaymentDecision
              order={fresh}
              role={activeRole}
              busy={busy}
              rejectError={rejectError}
              onRejectOpen={() => {
                rejectErrorRef.current = null;
                setRejectError(null);
              }}
              onRejectForceClosed={promoteRejectError}
              onConfirm={(installment) =>
                void decide("Payment confirmed", () =>
                  confirmPayment(fresh.id, installment),
                )
              }
              onReject={(installment, reason) =>
                decide(
                  "Payment sent back",
                  () => rejectPayment(fresh.id, installment, { reason }),
                  "reject",
                )
              }
            />
          )}
          {actionError ? (
            <p className="text-body text-text-primary m-0" role="alert">
              {actionError}
            </p>
          ) : null}
          {order ? (
            <Link
              href={`/${tree}/orders/${order.id}`}
              className={buttonVariants({ variant: "ghost" })}
            >
              Open the whole order
            </Link>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
