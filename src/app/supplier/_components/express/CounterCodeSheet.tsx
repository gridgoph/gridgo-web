"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { enterExpressPickupCode } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import {
  ALREADY_PAID,
  COUNTER_CODE_LENGTH,
  alreadyPaidAtCounter,
  counterCashMinor,
  counterCodeDigits,
  pickupPinLockedByGridgo,
  counterCodeOutcome,
  workLine,
} from "@/lib/express-shop";
import { formatClock, formatPhp } from "@/lib/format";
import { orderReference } from "@/lib/order-reference";
import { cn } from "@/lib/utils";

/**
 * Hand over: the client shows six numbers on their phone and the shop types
 * them here. It hands over by itself on the sixth digit; there is nothing else
 * to press. A wrong code clears the boxes and says so, and the words stay
 * until the next attempt is answered.
 *
 * Cash at the counter is the exception (`expressOrder.counterCollection`, the
 * amount exactly as GRIDGO sends it): the shop ticks "Collect ₱X cash" and
 * presses the hand-over button, which tells GRIDGO the cash was taken
 * (`cashReceived`), as the phone app's PIN hand-over does. Without that field
 * nothing changes.
 */
const PIN_LOCKED =
  "Too many wrong codes. Don't hand over. GRIDGO will send the client a new code.";

export function CounterCodeSheet({
  order,
  open,
  onOpenChange,
  onHandedOver,
}: {
  order: Order;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onHandedOver: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const reference = orderReference(order.id);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto data-[side=right]:w-full sm:max-w-md"
        initialFocus={input}
      >
        <SheetHeader className="p-4 pr-14">
          <p className="text-caption text-text-muted m-0">
            {[reference ? `#${reference}` : null, "Express", workLine(order)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <SheetTitle>
            {/* Type size on a plain span: tailwind-merge drops it on SheetTitle. */}
            <span className="text-h2 text-text-primary">
              Type the client&rsquo;s code
            </span>
          </SheetTitle>
          <SheetDescription>
            The client shows 6 numbers on their phone. Type them on your keyboard.
          </SheetDescription>
        </SheetHeader>
        {/* The sheet's portal unmounts once it has closed, so every opening
            starts with empty boxes, and the form stays while it slides out. */}
        <CounterCodeForm
          order={order}
          onHandedOver={onHandedOver}
          inputRef={input}
          className="px-4 pb-4"
        />
      </SheetContent>
    </Sheet>
  );
}

/**
 * The code boxes, the cash tick and the hand-over itself: the one counter
 * hand-over the sheet above and the ticket drawer both use. `inline` draws
 * its own heading for a place without the sheet's header (the drawer).
 */
export function CounterCodeForm({
  order,
  onHandedOver,
  inputRef,
  inline = false,
  className,
}: {
  order: Order;
  onHandedOver: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  inline?: boolean;
  className?: string;
}) {
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<Date | null>(null);
  const [noCode, setNoCode] = useState(false);
  const [cashTaken, setCashTaken] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);
  // Counts answers, so the same refusal twice is a new alert, said again.
  const [answers, setAnswers] = useState(0);
  const ownInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownInput;
  const sent = useRef<string | null>(null);
  const inFlight = useRef(false);
  const collectMinor = counterCashMinor(order);
  const cash = collectMinor != null && collectMinor > 0;

  // A fresh order from GRIDGO says whether the PIN is still locked: after
  // Operations resets it the sheet opens again without a reload.
  useEffect(() => {
    setPinLocked(false);
  }, [order]);

  // In the drawer there is no sheet to focus the boxes: the code is the next
  // thing a shop at the counter types, so start there.
  useEffect(() => {
    if (!inline) return;
    const frame = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
    // Once, when the form first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(
    (code: string, cashReceived: boolean) => {
      // One request at a time: a second press before the first answers is dropped.
      if (inFlight.current) return;
      inFlight.current = true;
      sent.current = code;
      setBusy(true);
      // The last refusal stays on screen until this attempt is answered, so
      // a slow answer never leaves the counter with no words at all.
      void (
        cashReceived
          ? enterExpressPickupCode(order.id, code, { cashReceived: true })
          : enterExpressPickupCode(order.id, code)
      )
        .then(() => onHandedOver())
        .catch((error: unknown) => {
          const outcome = counterCodeOutcome(error);
          setAnswers((count) => count + 1);
          setDigits("");
          sent.current = null;
          if (outcome.kind === "wrong") {
            setMessage("That code doesn't match. Ask the client to read it again.");
          } else if (outcome.kind === "locked") {
            setLockedUntil(outcome.until);
            setMessage(
              outcome.until
                ? `Too many wrong codes. Try again after ${formatClock(outcome.until)}, or message GRIDGO.`
                : "Too many wrong codes. Wait a few minutes, or message GRIDGO.",
            );
          } else if (outcome.kind === "unpaid") {
            setMessage(
              "GRIDGO has not confirmed the client's payment yet. Keep the prints and message GRIDGO.",
            );
          } else if (outcome.kind === "pin_locked") {
            setPinLocked(true);
          } else if (outcome.kind === "cash_required") {
            setMessage(
              "GRIDGO needs the cash confirmed with this hand-over. Keep the prints and message GRIDGO.",
            );
          } else {
            setMessage(
              "The code did not reach GRIDGO. Check this PC's connection and type it again.",
            );
          }
          requestAnimationFrame(() => input.current?.focus());
        })
        .finally(() => {
          inFlight.current = false;
          setBusy(false);
        });
    },
    [order.id, onHandedOver, input],
  );

  // No cash to take: it hands over by itself on the sixth digit.
  useEffect(() => {
    if (cash || digits.length !== COUNTER_CODE_LENGTH || busy || sent.current === digits)
      return;
    send(digits, false);
  }, [cash, digits, busy, send]);

  // Unlock at GRIDGO's retry time: a render on its own never comes.
  useEffect(() => {
    if (!lockedUntil) return;
    const unlock = () => {
      setLockedUntil(null);
      setMessage(null);
      requestAnimationFrame(() => input.current?.focus());
    };
    const wait = lockedUntil.getTime() - Date.now();
    if (wait <= 0) {
      unlock();
      return;
    }
    const timer = window.setTimeout(unlock, wait);
    return () => window.clearTimeout(timer);
  }, [lockedUntil, input]);

  const pinHeld = pinLocked || pickupPinLockedByGridgo(order);
  const locked = pinHeld || (lockedUntil != null && lockedUntil.getTime() > Date.now());
  const complete = digits.length === COUNTER_CODE_LENGTH;
  const canHandOver = cash && complete && cashTaken && !busy && !locked;

  return (
    <form
      className={cn("flex flex-col gap-4", className)}
      aria-label={inline ? "Hand it over" : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (canHandOver) send(digits, true);
      }}
    >
      {inline ? (
        <div className="flex flex-col gap-0.5">
          <h3 className="text-h3 text-text-primary m-0">Type the client&rsquo;s code</h3>
          <p className="text-caption text-text-secondary m-0 max-w-prose">
            The client shows 6 numbers on their phone. Give the order only when it
            matches.
          </p>
        </div>
      ) : null}
      <div className="relative w-fit">
        <div className="flex gap-2" aria-hidden>
          {Array.from({ length: COUNTER_CODE_LENGTH }, (_, index) => {
            const filled = digits[index];
            const current = index === digits.length && !busy && !locked;
            return (
              <span
                key={index}
                className={cn(
                  "flex h-14 w-11 items-center justify-center rounded-field border-2 sm:w-12",
                  filled ? "border-text-primary" : "border-outline",
                  current && "border-[var(--color-action-yellow)]",
                )}
              >
                {/*
                  Size and colour on a plain string: inside cn() tailwind-merge
                  reads text-h2 as a colour and drops it (AGENTS.md).
                */}
                <span className="gg-shop-num text-h2 text-text-primary leading-none">
                  {filled ?? ""}
                </span>
              </span>
            );
          })}
        </div>
        <input
          ref={input}
          aria-label="Client's code, 6 numbers"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={COUNTER_CODE_LENGTH}
          value={digits}
          disabled={busy || locked}
          onChange={(event) => setDigits(counterCodeDigits(event.target.value))}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
      {alreadyPaidAtCounter(order) ? (
        <p
          className="text-body m-0 flex items-center gap-2"
          style={{ color: "var(--color-success)", fontFamily: "var(--font-medium)" }}
        >
          <Check className="size-4" aria-hidden />
          {ALREADY_PAID}
        </p>
      ) : null}
      {cash ? (
        <label
          className={cn(
            "flex min-h-11 cursor-pointer items-start gap-3 rounded-card border-2 p-3",
            cashTaken ? "border-text-primary" : "border-outline",
          )}
        >
          <Checkbox
            className="mt-0.5"
            checked={cashTaken}
            disabled={busy || pinHeld}
            onCheckedChange={(checked) => setCashTaken(Boolean(checked))}
          />
          <span className="flex flex-col gap-0.5">
            <span
              className="text-body text-text-primary"
              style={{ fontFamily: "var(--font-bold)" }}
            >
              Collect <span className="gg-shop-num">{formatPhp(collectMinor)}</span> cash
            </span>
            <span className="text-caption text-text-secondary">
              The client&rsquo;s price plus the GRIDGO fee, as GRIDGO sent it. Tick it
              once the cash is in your drawer.
            </span>
          </span>
        </label>
      ) : null}
      <p className="text-body text-text-secondary m-0" aria-live="polite">
        {busy
          ? "Checking the code…"
          : cash
            ? "Type the code, take the cash and tick it, then hand it over."
            : "It hands over by itself when the 6th number is in. Nothing else to click."}
      </p>
      {pinHeld || message ? (
        <p key={answers} className="text-body text-error m-0" role="alert">
          {pinHeld ? PIN_LOCKED : message}
        </p>
      ) : null}
      {cash ? (
        <Button
          type="submit"
          variant="primary"
          className="h-auto min-h-11 py-2"
          disabled={!canHandOver}
        >
          <span className="flex flex-col items-center leading-tight">
            <span>{busy ? "Checking…" : "Code matches. Hand it over"}</span>
            <span className="text-caption opacity-75" lang="ceb">
              Tugma ang code
            </span>
          </span>
        </Button>
      ) : null}
      <div className="border-outline-subtle mt-4 border-t pt-3">
        <Button
          type="button"
          variant="link"
          className="text-text-primary px-0 underline"
          aria-expanded={noCode}
          onClick={() => setNoCode((value) => !value)}
        >
          Client has no code
        </Button>
        {noCode ? (
          <p className="text-body text-text-secondary m-0 max-w-prose">
            The code is on the client&rsquo;s order in the GRIDGO app once it says Ready.
            Without it the job cannot be handed over, so don&rsquo;t give the prints away.
            If the client still can&rsquo;t see it, message GRIDGO.
          </p>
        ) : null}
      </div>
    </form>
  );
}
