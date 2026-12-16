"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listBigOrderLimits, updateBigOrderLimit } from "@/lib/api/client";
import type { ProductLimit } from "@/lib/api/types";
import { useTestOperations } from "@/lib/auth/test-operations";
import { useRequestSettings } from "./requestSettings";
import { linkStyle, useDesk, useSave, type Tree } from "./shared";

function limitText(limit: ProductLimit["bigOrderLimit"]) {
  return limit ? `${limit.quantity.toLocaleString("en-PH")} ${limit.unit}` : "No limit";
}

export function BigOrderLimits({ tree }: { tree: Tree }) {
  const { data, reload, fallback } = useDesk(listBigOrderLimits, ["catalog", "settings"]);
  const { enabled } = useRequestSettings();
  const test = useTestOperations();
  const [editing, setEditing] = useState<ProductLimit>();
  const [message, setMessage] = useState("");
  if (!data) return fallback;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body text-text-secondary max-w-prose">
          {enabled && data.enabled
            ? "At or above the limit, clients can request a quote before checkout. Open requests are checked again when quoted and at checkout. Fixed-price Express uses these limits independently."
            : `The queue is ${data.enabled ? "on" : "off"}. When on, it includes orders at or above each product’s limit. Fixed-price Express uses these limits independently. Changes apply to new orders only.`}
        </p>
        {tree === "admin" && (
          <Link className={linkStyle} href="/admin/settings#order-rules">
            New order rules
          </Link>
        )}
        {data.enabled && (
          <Link className={linkStyle} href={`/${tree}/big-orders`}>
            Big orders
          </Link>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      <DataTable
        caption="Big order limits"
        data={data.limits}
        getRowId={(item) => item.serviceId}
        filterPlaceholder="Search products"
        itemLabel="products"
        pageSize={25}
        keepPageOnRefresh
        columns={[
          {
            id: "name",
            header: "Product",
            primary: true,
            sortValue: (item) => item.name,
            cell: (item) => <span className="whitespace-normal">{item.name}</span>,
          },
          {
            id: "availability",
            header: "Availability",
            cell: (item) =>
              !item.active
                ? "Inactive"
                : item.status === "soon"
                  ? "Coming soon"
                  : "Active",
          },
          {
            id: "limit",
            header: "Big order starts at",
            cell: (item) => limitText(item.bigOrderLimit),
          },
        ]}
        rowActions={
          test
            ? undefined
            : (item) => (
                <Button
                  variant="secondary"
                  aria-label={`Edit limit for ${item.name}`}
                  onClick={() => {
                    setMessage("");
                    setEditing(item);
                  }}
                >
                  Edit limit
                </Button>
              )
        }
        empty={
          <EmptyState title="No products" body="Refresh once products are available." />
        }
      />
      {editing && (
        <EditLimit
          item={editing}
          close={() => setEditing(undefined)}
          finish={(text) => {
            setMessage(text);
            setEditing(undefined);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function EditLimit({
  item,
  close,
  finish,
}: {
  item: ProductLimit;
  close: () => void;
  finish: (text: string) => void;
}) {
  const before = item.bigOrderLimit;
  const [quantity, setQuantity] = useState(String(before?.quantity ?? ""));
  const [unit, setUnit] = useState(before?.unit ?? "");
  const [reason, setReason] = useState("");
  const [clear, setClear] = useState(false);
  const { busy, save, alert } = useSave();
  const valid =
    /^\d+$/.test(quantity) && Number(quantity) >= 1 && Number(quantity) <= 1000000;
  const next = clear ? null : { quantity: Number(quantity), unit: unit.trim() };
  const changed =
    clear ||
    (valid &&
      unit.trim() &&
      (Number(quantity) !== before?.quantity || unit.trim() !== before?.unit));
  function submit() {
    if (!changed || !reason.trim()) return;
    void save(
      async () => {
        const { limit } = await updateBigOrderLimit(item, next, reason.trim());
        finish(`${limit.name} · ${limitText(limit.bigOrderLimit)} saved.`);
      },
      () => finish("This product changed. Review the latest limit and try again."),
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>
            Current setting · {limitText(before)}.{" "}
            {clear
              ? "New orders will have no big order limit for this product."
              : "Enter a whole number from 1 to 1,000,000."}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          {!clear && (
            <div className="flex gap-3">
              <Field data-invalid={!!quantity && !valid}>
                <FieldLabel htmlFor="quantity">Quantity</FieldLabel>
                <Input
                  id="quantity"
                  inputMode="numeric"
                  disabled={busy}
                  value={quantity}
                  aria-invalid={!!quantity && !valid}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="unit">Unit</FieldLabel>
                <Input
                  id="unit"
                  maxLength={20}
                  disabled={busy}
                  value={unit}
                  placeholder="e.g. pages"
                  onChange={(e) => setUnit(e.target.value)}
                />
              </Field>
            </div>
          )}
          {before && (
            <Button variant="outline" disabled={busy} onClick={() => setClear(!clear)}>
              {clear ? "Keep a limit" : "Clear limit"}
            </Button>
          )}
          <Field>
            <FieldLabel htmlFor="reason">Reason for the audit log</FieldLabel>
            <Textarea
              id="reason"
              maxLength={500}
              disabled={busy}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </FieldGroup>
        {alert}
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant={clear ? "destructive" : "primary"}
            disabled={busy || !changed || !reason.trim()}
            onClick={submit}
          >
            {busy ? "Saving…" : clear ? "Confirm removal" : "Save limit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
