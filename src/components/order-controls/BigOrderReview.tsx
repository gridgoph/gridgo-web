"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/StatusChip";
import { Textarea } from "@/components/ui/textarea";
import {
  ApiError,
  getBigOrder,
  getBigOrderRequest,
  isApiError,
  listUsers,
  updateBigOrder,
} from "@/lib/api/client";
import type { BigOrderAction, BigOrderDetail, BigOrderStatus } from "@/lib/api/types";
import { useTestOperations } from "@/lib/auth/test-operations";
import { formatDateTime } from "@/lib/format";
import {
  requestClosure,
  requestReference,
  requestStatusLabel,
  useReadRequestSettings,
} from "./requestSettings";
import { RequestPanel } from "./RequestPanel";
import { BigOrderSummary, stages } from "./BigOrders";
import { Choice, linkStyle, useDesk, useSave, type Tree } from "./shared";

async function readReview(
  id: string,
  readSettings: ReturnType<typeof useReadRequestSettings>,
) {
  let row: BigOrderDetail | undefined;
  try {
    row = (await getBigOrder(id)).bigOrder;
  } catch (error) {
    // Checkout moves the queue entry to the order ID. The original request
    // URL still has the authoritative handoff, even after a page refresh.
    if (!isApiError(error) || error.status !== 404) throw error;
  }
  if (row && row.orderId !== null) return { row };
  // Only requests depend on the switches. Keep both reads in one load so
  // Refresh retries settings and a slow settings response cannot fake a 404.
  const { enabled, officePickup } = await readSettings();
  if (!enabled) throw new ApiError(404, {});
  const detail = await getBigOrderRequest(id);
  if (detail.deal.orderId) return { orderId: detail.deal.orderId };
  if (!row || row.requestId !== detail.deal.id) throw new ApiError(404, {});
  return { row, detail, officePickup };
}

export function BigOrderReview({ tree, id }: { tree: Tree; id: string }) {
  const readSettings = useReadRequestSettings();
  const { data, fallback, reload } = useDesk(
    useCallback(() => readReview(id, readSettings), [id, readSettings]),
    (review) =>
      review?.detail ? ["orders", "settings", "notifications"] : ["orders", "settings"],
  );
  const [message, setMessage] = useState("");
  const row = data?.row;
  if (data?.orderId) {
    const orderId = encodeURIComponent(data.orderId);
    return (
      <section className="gg-card flex flex-col items-start gap-2 p-4">
        <h2 className="text-h3">Order placed</h2>
        <p>Check payment and delivery in the order workspace.</p>
        <Link className={linkStyle} href={`/${tree}/orders/${orderId}`}>
          Order workspace
        </Link>
        <Link className={linkStyle} href={`/${tree}/big-orders/${orderId}`}>
          Continue review
        </Link>
      </section>
    );
  }
  if (!row) return fallback;
  const b = row.bigOrder;
  const closure = requestClosure(row);
  const closed = b.status === "closed";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap justify-between gap-2">
        <Link className={linkStyle} href={`/${tree}/big-orders`}>
          Back to big orders
        </Link>
        {row.orderId !== null ? (
          <Link
            className={linkStyle}
            href={`/${tree}/orders/${encodeURIComponent(row.orderId)}`}
          >
            Order workspace
          </Link>
        ) : (
          <Button variant="outline" onClick={() => void reload()}>
            Refresh request
          </Button>
        )}
      </div>
      <section className="gg-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-h3">
            {row.orderId === null
              ? requestReference(row.requestId)
              : row.invoiceNumber || row.orderId}{" "}
            {row.order && <TestOrderChip order={row.order} />}
          </h2>
          <p>
            {row.client.name || row.client.id} ·{" "}
            {row.supplier?.shopName || row.supplier?.id || "No shop assigned"}
          </p>
          <p className="text-caption text-text-secondary">
            {row.orderId === null ? "Before checkout · " : "Flagged "}
            {formatDateTime(b.flaggedAt)}
          </p>
        </div>
        <BigOrderSummary row={row} />
        <div className="flex flex-col items-start gap-1">
          <StatusChip label={stages[b.status]} tone="info" icon="circle-dot" />
          <span>{b.assignedAdmin?.name || b.assignedAdmin?.id || "Unassigned"}</span>
        </div>
      </section>
      {data.detail && (
        <RequestPanel
          key={"request-" + id}
          {...data.detail}
          assigned={b.assignedAdmin?.id}
          officePickup={data.officePickup}
          closedLabel={
            closure && row.orderId === null ? requestStatusLabel(row) : undefined
          }
          reload={reload}
        />
      )}
      {message && <p role="status">{message}</p>}
      {closed && (
        <p role="status">
          {closure === "client"
            ? "The client cancelled this request. No work is needed."
            : "This review is closed."}
        </p>
      )}
      {/* Mounted through a close, so a note typed before it is still here. */}
      <ReviewActions
        key={id}
        row={row}
        closed={closed}
        refresh={async (text) => {
          setMessage(text);
          await reload();
        }}
      />
      <section className="gg-card flex flex-col gap-2 p-4">
        <h2 className="text-h3">Notes and review history</h2>
        {!b.notes.length && !b.history.length && <p>No updates yet.</p>}
        {[...b.notes, ...b.history]
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((entry, index) => (
            <div key={index} className="break-words border-t border-outline pt-2">
              <p className="text-caption text-text-secondary">
                {entry.actor?.name || entry.actor?.id || "GRIDGO"} ·{" "}
                {formatDateTime(entry.at)}
              </p>
              <p className="whitespace-pre-wrap">
                {"note" in entry
                  ? entry.note
                  : `${stages[entry.from]} → ${stages[entry.to]}${entry.reason ? " · " + entry.reason : ""}`}
              </p>
            </div>
          ))}
      </section>
    </div>
  );
}

function ReviewActions({
  row,
  closed,
  refresh,
}: {
  row: BigOrderDetail;
  /** A closed review takes notes only: no assignment and no status. */
  closed: boolean;
  refresh: (message: string) => Promise<void>;
}) {
  const test = useTestOperations();
  const [people, setPeople] = useState<Record<string, string>>({});
  const [assignee, setAssignee] = useState("self");
  const { busy, save, alert, setError } = useSave({
    big_order_closed: "This review is closed and can no longer be changed.",
  });
  const [original, setOriginal] = useState(row.bigOrder);
  const [status, setStatus] = useState<BigOrderStatus>(original.status);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [shop, setShop] = useState(original.shopNotes ?? "");
  const stale = original.version !== row.bigOrder.version;
  const needsReason =
    status === "ready_for_standard_flow" ||
    status === "closed" ||
    original.status === "ready_for_standard_flow";
  const changed = (shop.trim() || null) !== original.shopNotes;
  const full = original.notes.length >= 100;
  // Someone else rewrote Shop coordination while this draft was open.
  const shopClash = changed && row.bigOrder.shopNotes !== original.shopNotes;

  useEffect(() => {
    // The directory only feeds the assignee list, which a closed review hides.
    if (test || closed) return;
    let active = true;
    Promise.all([listUsers("ops_admin"), listUsers("super_admin")])
      .then((groups) => {
        if (active)
          setPeople(
            Object.fromEntries(
              groups
                .flat()
                .filter((u) => !u.accountStatus || u.accountStatus === "active")
                .map((u) => [u.id, u.name || u.id]),
            ),
          );
      })
      .catch(() => {
        /* Self-assignment remains available. */
      });
    return () => {
      active = false;
    };
  }, [test, closed]);

  function reset(b: BigOrderDetail["bigOrder"]) {
    setError("");
    setOriginal(b);
    setStatus(b.status);
    setReason("");
    setNote("");
    setShop(b.shopNotes ?? "");
    setAssignee("self");
  }

  // Take the latest review and keep what was typed under Staff notes. Only a
  // Shop coordination edit that someone else also changed gives way.
  function rebase(b: BigOrderDetail["bigOrder"]) {
    setError("");
    setOriginal(b);
    setStatus(b.status);
    setReason("");
    setAssignee("self");
    if (b.shopNotes !== original.shopNotes) setShop(b.shopNotes ?? "");
  }

  function submit(action: BigOrderAction) {
    if (stale || busy) return;
    void save(
      async () => {
        const result = await updateBigOrder(
          row.orderId ?? row.requestId,
          original.version,
          action,
        );
        reset(result.bigOrder.bigOrder);
        await refresh("Review saved.");
      },
      () => void refresh("This review changed. Check the latest status."),
    );
  }
  const editingNotes = !!note.trim() || changed;
  const editingStatus = status !== original.status;
  return (
    <>
      {alert}
      {stale && !busy && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            This review changed.{" "}
            {shopClash
              ? "Shop coordination now has someone else's text, which replaces yours."
              : editingNotes
                ? "Your notes are kept."
                : ""}
          </span>
          <Button variant="secondary" onClick={() => rebase(row.bigOrder)}>
            Show latest
          </Button>
        </div>
      )}
      <fieldset
        disabled={busy || stale}
        className={closed ? "grid min-w-0 gap-3" : "grid min-w-0 gap-3 lg:grid-cols-2"}
      >
        {!closed && (
          <div className="flex min-w-0 flex-col gap-3">
            <section className="gg-card flex flex-col gap-3 p-4">
              <h2 className="text-h3">Assignment</h2>
              <div className="flex flex-wrap gap-2">
                <Choice<string>
                  label="Assignee"
                  value={assignee}
                  change={setAssignee}
                  options={{
                    self: "Assign to me",
                    ...people,
                    ...(original.assignedAdmin ? { none: "Unassign" } : {}),
                  }}
                />
                <Button
                  variant="secondary"
                  disabled={editingNotes || editingStatus}
                  onClick={() =>
                    submit({
                      action: "assign",
                      assigneeId:
                        assignee === "self"
                          ? undefined
                          : assignee === "none"
                            ? null
                            : assignee,
                    })
                  }
                >
                  Save assignment
                </Button>
              </div>
            </section>
            <section className="gg-card flex flex-col items-start gap-3 p-4">
              <h2 className="text-h3">Review status</h2>
              <p className="text-caption text-text-secondary">
                {row.orderId === null
                  ? "Closing ends the request and tells the client. This is final."
                  : "Only this queue changes. Closing a review is final."}
              </p>
              <Choice
                label="New status"
                value={status}
                options={stages}
                change={setStatus}
              />
              {editingStatus && (
                <Field>
                  <FieldLabel htmlFor="reason">
                    Reason {needsReason ? "(required)" : "(optional)"}
                  </FieldLabel>
                  <Textarea
                    id="reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={500}
                  />
                </Field>
              )}
              <Button
                variant={status === "closed" ? "destructive" : "secondary"}
                disabled={
                  !editingStatus || editingNotes || (needsReason && !reason.trim())
                }
                onClick={() =>
                  submit({ action: "status", status, reason: reason.trim() || undefined })
                }
              >
                {status === "closed"
                  ? row.orderId === null
                    ? "Close client request"
                    : "Close review permanently"
                  : "Save status"}
              </Button>
            </section>
          </div>
        )}
        <section className="gg-card flex min-w-0 flex-col items-start gap-3 p-4">
          <h2 className="text-h3">Staff notes</h2>
          <p className="text-caption text-text-secondary">
            Only Operations and Super Admin see these notes. No message goes to the shop.
          </p>
          <Field>
            <FieldLabel htmlFor="shop">Shop coordination</FieldLabel>
            <Textarea
              id="shop"
              value={shop}
              onChange={(e) => setShop(e.target.value)}
              maxLength={1000}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="note">
              {full ? "100 notes reached" : "Add internal note"}
            </FieldLabel>
            <Textarea
              id="note"
              disabled={full}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
            />
          </Field>
          <Button
            variant="secondary"
            disabled={!editingNotes || editingStatus}
            onClick={() =>
              submit({
                action: "notes",
                note: note.trim() || undefined,
                shopNotes: changed ? shop.trim() || null : undefined,
              })
            }
          >
            Save notes
          </Button>
          {editingNotes && editingStatus && (
            <p role="alert">
              Save one change at a time. Reset the status or clear the note edits first.
            </p>
          )}
        </section>
      </fieldset>
    </>
  );
}
