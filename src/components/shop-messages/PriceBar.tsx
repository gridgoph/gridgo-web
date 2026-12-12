"use client";

import { useState } from "react";
import { Lock } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sendExpressPriceOffer } from "@/lib/api/shop-chats";
import {
  PRICE_NOTE_MAX,
  PRICE_REASONS,
  lowerPriceConfirm,
  locksPrice,
  priceBarError,
  priceBarHint,
  readPriceDraft,
  type PriceBarState,
  type PriceReason,
} from "@/lib/express-price-bar";
import { formatPhp } from "@/lib/format";

type OpenState = Extract<PriceBarState, { kind: "open" }>;

/** The line that replaces Change price once the price can no longer move. */
export function PriceLockedLine({ line }: { line: string }) {
  return (
    <p
      className="text-caption text-text-secondary border-outline m-0 flex items-center gap-2 border-t px-4 py-2"
      data-testid="price-locked"
    >
      <Lock className="size-3.5 shrink-0" aria-hidden />
      {line}
    </p>
  );
}

/**
 * The prototype's price bar, above the composer: a total printing price,
 * Send new price and Cancel. A lower price asks once, then applies at once;
 * a higher one is the one card, with a reason. GRIDGO decides and its
 * refusal is said in the shop's words; one that closes the price for good
 * locks the bar (`onLocked`).
 */
export function PriceBar({
  orderId,
  state,
  needsNotesTick,
  onClose,
  onSent,
  onLocked,
}: {
  orderId: string;
  state: OpenState;
  /** Inside a price talk the client's notes must be read first, as on accept. */
  needsNotesTick: boolean;
  onClose: () => void;
  onSent: () => void;
  onLocked: (line: string) => void;
}) {
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState<PriceReason | null>(null);
  const [note, setNote] = useState("");
  const [read, setRead] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);

  const draft = readPriceDraft(price, state);
  const raising = draft.ok && !draft.lower;
  const missingReason = raising && !reason;
  const missingTick = needsNotesTick && !read;
  const priceError = tried && !draft.ok ? draft.error : null;

  async function send(minor: number, lower: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const trimmed = note.trim();
    try {
      await sendExpressPriceOffer(orderId, {
        printingMinor: minor,
        ...(!lower && reason ? { reason } : {}),
        ...(trimmed ? { note: trimmed } : {}),
        ...(needsNotesTick ? { specialInstructionsRead: true } : {}),
      });
      onSent();
    } catch (err) {
      const why = priceBarError(err, lower);
      if (locksPrice(err)) onLocked(why);
      else setError(why);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  function submit() {
    setTried(true);
    if (!draft.ok || missingReason || missingTick) return;
    if (draft.lower) {
      setConfirm(draft.minor);
      return;
    }
    void send(draft.minor, false);
  }

  const words =
    confirm != null ? lowerPriceConfirm(state.currentMinor, confirm, state.window) : null;

  return (
    <form
      className="border-outline bg-action-yellow/18 dark:bg-action-yellow/10 flex shrink-0 flex-col gap-2.5 border-t px-4 py-3"
      aria-label="Change price"
      data-testid="price-bar"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex items-center gap-3">
        <p
          className="text-body text-text-primary m-0 flex-1"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          New total printing price
        </p>
        <Button
          type="button"
          variant="ghost"
          className="text-text-primary -mr-2 underline underline-offset-2"
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
      <p className="text-caption text-text-secondary -mt-1.5 m-0 max-w-prose">
        {priceBarHint(state)} Your price now is{" "}
        <span className="gg-shop-num">{formatPhp(state.currentMinor)}</span>.
      </p>

      <Field data-invalid={priceError ? true : undefined}>
        <FieldLabel htmlFor={`price-${orderId}`} className="sr-only">
          New total printing price, in pesos
        </FieldLabel>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-40">
            <span className="text-text-muted gg-shop-num pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2">
              ₱
            </span>
            <Input
              id={`price-${orderId}`}
              inputMode="decimal"
              autoComplete="off"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-invalid={priceError ? true : undefined}
              className="gg-shop-num bg-surface h-11 pl-8"
              placeholder={(state.currentMinor / 100).toFixed(2)}
            />
          </div>
          <Button type="submit" variant="default" disabled={busy} aria-busy={busy}>
            {busy ? "Sending…" : "Send new price"}
          </Button>
        </div>
        {priceError ? <FieldError>{priceError}</FieldError> : null}
      </Field>

      {raising ? (
        <Field data-invalid={tried && missingReason ? true : undefined}>
          <FieldLabel>Why it costs more</FieldLabel>
          <ToggleGroup
            value={reason ? [reason] : []}
            onValueChange={(values) =>
              setReason((values[0] as PriceReason | undefined) ?? null)
            }
            variant="outline"
            spacing={2}
            className="flex-wrap"
            aria-label="Why it costs more"
          >
            {PRICE_REASONS.map((item) => (
              <ToggleGroupItem key={item.value} value={item.value} className="bg-surface">
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {tried && missingReason ? (
            <FieldError>Pick why it costs more.</FieldError>
          ) : null}
        </Field>
      ) : null}

      {draft.ok ? (
        <Field>
          <FieldLabel htmlFor={`price-note-${orderId}`}>
            A note for the client (optional)
          </FieldLabel>
          <Input
            id={`price-note-${orderId}`}
            value={note}
            maxLength={PRICE_NOTE_MAX}
            onChange={(event) => setNote(event.target.value)}
            className="bg-surface h-11"
          />
        </Field>
      ) : null}

      {needsNotesTick ? (
        <Field
          orientation="horizontal"
          data-invalid={tried && missingTick ? true : undefined}
        >
          <Checkbox
            id={`price-read-${orderId}`}
            checked={read}
            onCheckedChange={(checked) => setRead(checked === true)}
          />
          <FieldLabel htmlFor={`price-read-${orderId}`}>
            I read the client&apos;s notes on the ticket
          </FieldLabel>
        </Field>
      ) : null}

      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}

      <AlertDialog
        open={confirm != null}
        onOpenChange={(open) => (!open ? setConfirm(null) : null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{words?.question}</AlertDialogTitle>
            <AlertDialogDescription>{words?.consequence}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{words?.cancelLabel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={() => (confirm != null ? void send(confirm, true) : undefined)}
            >
              {words?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
