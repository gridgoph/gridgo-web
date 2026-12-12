"use client";

import { useState, type ReactNode } from "react";

import { acceptExpressJob, declineExpressJob, getOrder } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import {
  expressStage,
  expressView,
  offerSecondsLeft,
  type ExpressStage,
  type ExpressView,
} from "@/lib/express-shop";
import { hasSpecialInstructions, itemInstructions } from "@/lib/order-changes";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { useShortcut } from "@/lib/use-shortcut";

import { CounterCodeSheet } from "./CounterCodeSheet";
import { ExpressDeclineDialog } from "./ExpressDeclineDialog";
import { acceptErrorMessage, markExpressReady } from "./express-actions";

export type ExpressJobActions = {
  stage: ExpressStage | null;
  view: ExpressView | null;
  /** The offer's clock; the time of the last render for any other stage. */
  now: Date;
  expired: boolean;
  busy: "accept" | "ready" | "decline" | null;
  error: string | null;
  /** Ready was refused because the job still has a Regular step to finish. */
  needsStep: boolean;
  /** The client's notes, each once. */
  notes: string[];
  /** Accept waits for "I've read the client's note". */
  needsTick: boolean;
  noteRead: boolean;
  setNoteRead: (read: boolean) => void;
  /** Accept was pressed before the note was ticked. */
  tickMissing: boolean;
  accept: () => Promise<void>;
  ready: () => Promise<void>;
  openDecline: () => void;
  openCode: () => void;
  /** The decline dialog and the counter code sheet: render once, anywhere. */
  dialogs: ReactNode;
};

/**
 * Every step an Express job's card takes: accept (A), it's ready (R), can't
 * do it, and the client's counter code. `ExpressJobCard` and Today's "Do this
 * first" card draw the same steps from here, so a refusal reads the same and
 * a second press is dropped the same way in both.
 *
 * `shortcuts` is true for one card on a page, so A and R press one job only.
 * `codeSheet` false leaves the code sheet out of `dialogs`, for a card that
 * takes the code in place.
 */
export function useExpressJobActions({
  order,
  shortcuts,
  onChanged,
  onHandedOver,
  codeSheet = true,
}: {
  order: Order;
  shortcuts: boolean;
  onChanged: (order: Order | null) => void;
  onHandedOver: (order: Order) => void;
  /** False when the caller takes the client's code in place (the ticket drawer). */
  codeSheet?: boolean;
}): ExpressJobActions {
  const stage = expressStage(order);
  const now = useAcceptClock(stage === "offer" ? order : null);
  const [busy, setBusy] = useState<"accept" | "ready" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsStep, setNeedsStep] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [noteRead, setNoteReadState] = useState(false);
  const [tickMissing, setTickMissing] = useState(false);

  const view = expressView(order);
  const notes = [
    ...itemInstructions(order).map((note) => note.text),
    ...(view?.prints.map((print) => print.note) ?? []),
  ].filter((text, index, all) => text && all.indexOf(text) === index);
  const needsTick = hasSpecialInstructions(order) || notes.length > 0;
  const seconds = stage === "offer" ? offerSecondsLeft(order, now) : null;
  const expired = seconds === 0;

  async function accept() {
    if (busy || expired) return;
    if (needsTick && !noteRead) {
      setTickMissing(true);
      return;
    }
    setBusy("accept");
    setError(null);
    try {
      await acceptExpressJob(order.id, needsTick);
      onChanged(await getOrder(order.id).catch(() => null));
    } catch (caught) {
      setError(acceptErrorMessage(caught, order.expressOrder?.fromKnock));
      onChanged(await getOrder(order.id).catch(() => null));
    } finally {
      setBusy(null);
    }
  }

  async function ready() {
    if (busy) return;
    setBusy("ready");
    setError(null);
    setNeedsStep(false);
    const result = await markExpressReady(order);
    setBusy(null);
    if (result.kind === "ready") {
      onChanged(result.order);
      return;
    }
    setError(result.message);
    setNeedsStep(result.kind === "needs_step");
    onChanged(await getOrder(order.id).catch(() => null));
  }

  async function decline(reason: string) {
    setBusy("decline");
    setDeclineError(null);
    try {
      await declineExpressJob(order.id, reason);
      setDeclineOpen(false);
      onChanged(null);
    } catch (caught) {
      setDeclineError(acceptErrorMessage(caught, order.expressOrder?.fromKnock).replace("Accept", "Your answer"));
    } finally {
      setBusy(null);
    }
  }

  useShortcut("a", () => void accept(), shortcuts && stage === "offer" && !expired);
  useShortcut("r", () => void ready(), shortcuts && stage === "working");

  const dialogs = (
    <>
      <ExpressDeclineDialog
        fromKnock={order.expressOrder?.fromKnock}
        open={declineOpen}
        busy={busy === "decline"}
        error={declineError}
        onCancel={() => setDeclineOpen(false)}
        onDecline={(reason) => void decline(reason)}
      />
      {stage === "counter" && codeSheet ? (
        <CounterCodeSheet
          order={order}
          open={codeOpen}
          onOpenChange={setCodeOpen}
          onHandedOver={() => {
            setCodeOpen(false);
            void getOrder(order.id)
              .catch(() => order)
              .then((fresh) => onHandedOver(fresh));
          }}
        />
      ) : null}
    </>
  );

  return {
    stage,
    view,
    now,
    expired,
    busy,
    error,
    needsStep,
    notes,
    needsTick,
    noteRead,
    setNoteRead: (read) => {
      setNoteReadState(read);
      setTickMissing(false);
    },
    tickMissing,
    accept,
    ready,
    openDecline: () => {
      setDeclineError(null);
      setDeclineOpen(true);
    },
    openCode: () => setCodeOpen(true),
    dialogs,
  };
}
