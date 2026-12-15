"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SkeletonLines } from "@/components/ui/loading";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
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
import {
  deliverTopShopSticker,
  listTopShopStickers,
  type TopShopSticker,
  type TopShopStickerList,
} from "@/lib/api/top-shop-stickers";
import { isApiError } from "@/lib/api/client";
import { formatManilaDateTime } from "@/lib/early-access";
import {
  STICKER_REASON_MAX,
  monthWords,
  printerWords,
  sortStickers,
  stickerErrorText,
  stickerListCopy,
  stickerReason,
} from "@/lib/top-shop-stickers";

function failureText(err: unknown, fallback: string): string {
  if (isApiError(err)) return stickerErrorText(err.code) ?? fallback;
  return fallback;
}

/**
 * The monthly Top Shop door stickers.
 *
 * The API freezes a closed month's badges. This desk only marks the sticker
 * delivered, with a reason that lands in the audit log.
 */
export function StickersDesk({ tree }: { tree: "ops" | "admin" }) {
  const [month, setMonth] = useState("");
  const [data, setData] = useState<TopShopStickerList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<TopShopSticker | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const next = await listTopShopStickers(month || undefined);
      if (token !== request.current) return;
      setData(next);
    } catch (err) {
      if (token !== request.current) return;
      setData(null);
      setError(failureText(err, "Could not load Top Shop stickers. Try again."));
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data ? sortStickers(data.stickers) : [];
  const copy = data ? stickerListCopy(data.closedAt, data.stickers.length) : null;
  const shownMonth = data?.month ?? month;

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-body text-text-secondary">
        Each closed month&apos;s Top Shops get a door sticker. Mark it done when the
        sticker is on the door. That record does not change the badge.
      </p>
      <label className="flex max-w-xs flex-col gap-2 text-caption text-text-muted">
        Month
        <Input
          type="month"
          value={month || shownMonth}
          onChange={(event) => setMonth(event.target.value)}
        />
      </label>
      {error ? (
        <ErrorState
          body={error}
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : loading && !data ? (
        <SkeletonLines lines={4} />
      ) : copy ? (
        <EmptyState title={monthWords(shownMonth)} body={copy} />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 max-w-prose text-body text-text-secondary">
            Mark each door sticker for {monthWords(shownMonth)} when it is on the door.
          </p>
          <div className="gg-card p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Shop</TableHead>
                  <TableHead>Printer</TableHead>
                  <TableHead>Sticker</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.supplierId}>
                    <TableCell className="pl-4">
                      <Link
                        href={`/${tree}/shop-performance/${encodeURIComponent(row.supplierId)}`}
                        className="text-body font-medium text-text-primary underline-offset-2 hover:underline"
                      >
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell>{printerWords(row.printerType)}</TableCell>
                    <TableCell>
                      {row.status === "delivered"
                        ? `Delivered ${formatManilaDateTime(row.deliveredAt)}`
                        : "Pending"}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.status === "pending" ? (
                        <Button variant="secondary" onClick={() => setTarget(row)}>
                          Mark delivered
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
      <DeliverDialog
        sticker={target}
        month={shownMonth}
        onClose={() => setTarget(null)}
        onConfirm={async (reason) => {
          if (!target || !shownMonth) return;
          try {
            await deliverTopShopSticker(shownMonth, target.supplierId, reason);
          } catch (err) {
            throw new Error(
              failureText(err, "Could not mark this sticker delivered. Try again."),
            );
          }
          setTarget(null);
          await load();
        }}
      />
    </div>
  );
}

function DeliverDialog({
  sticker,
  month,
  onConfirm,
  onClose,
}: {
  sticker: TopShopSticker | null;
  month: string;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (busy) return;
    const written = stickerReason(reason);
    if (!written) {
      setError(
        reason.trim().length > STICKER_REASON_MAX
          ? "Keep the reason within 2,000 characters."
          : "Write why, for the audit log.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(written);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark this sticker delivered.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={sticker !== null}
      onOpenChange={(next) => {
        if (next || busy) return;
        setError(null);
        setReason("");
        onClose();
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Mark the sticker delivered</AlertDialogTitle>
          <AlertDialogDescription>
            {sticker
              ? `This records that ${sticker.name}'s ${monthWords(month)} door sticker was delivered. The month's Top Shop badge stays as it was.`
              : "This records a sticker delivery."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field data-invalid={error && !stickerReason(reason) ? true : undefined}>
          <FieldLabel htmlFor={id}>Why</FieldLabel>
          <Textarea
            id={id}
            rows={3}
            maxLength={STICKER_REASON_MAX}
            value={reason}
            disabled={busy}
            aria-describedby={`${id}-help`}
            onChange={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
          <FieldDescription id={`${id}-help`}>
            Kept in the audit log with this delivery. The shop does not see it.
          </FieldDescription>
        </Field>
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={busy}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="primary"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {busy ? "Saving…" : "Mark delivered"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
