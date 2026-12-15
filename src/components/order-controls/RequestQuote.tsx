"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listShopHours } from "@/lib/api/client";
import type { BigOrderDeal, BigOrderRequest, RequestReply } from "@/lib/api/types";
import { pesosToMinor } from "@/lib/format";
import { manilaLocalToIso } from "@/lib/vouchers";
import { Choice, useDesk } from "./shared";

export function RequestQuote({
  request,
  deal,
  busy,
  officePickup,
  send,
}: {
  request: BigOrderRequest;
  deal: BigOrderDeal;
  busy: boolean;
  officePickup: boolean;
  send: (reply: RequestReply) => void;
}) {
  const { data, fallback } = useDesk(listShopHours, ["availability"]);
  const previous = request.selection;
  const [supplierId, setSupplier] = useState(previous?.supplierId ?? "");
  const [destination, setDestination] = useState(
    previous ? (previous.addressId ?? "pickup") : "",
  );
  const [ready, setReady] = useState("");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState<string>();
  const [rate, setRate] = useState("listed");
  if (!data) return fallback;
  const shops = Object.fromEntries(
    data.map((s) => [s.supplierId, s.shopName]).sort((a, b) => a[1].localeCompare(b[1])),
  );
  const express = !!request.job.service.express;
  const places: Record<string, string> = Object.fromEntries(
    (request.destinations ?? []).map((a) => [a.addressId, "Delivery · " + a.label]),
  );
  if (express || officePickup)
    places.pickup = express ? "Pickup at shop" : "Pickup at GRIDGO Office";
  const addressId = destination === "pickup" ? null : destination;
  const sameShop =
    previous?.supplierId === supplierId && previous.addressId === addressId;
  const rates: Record<string, string> = {
    listed: "Shop’s listed rate",
    custom: "Confirmed shop cost",
  };
  if (sameShop) rates.schedule = "Keep previous rate and change time";
  const readyAt = manilaLocalToIso(ready);
  const future = readyAt && Date.parse(readyAt) > Date.now();
  const minor = cost.includes(",") ? null : pesosToMinor(cost);
  const valid = !!(
    Object.hasOwn(shops, supplierId) &&
    Object.hasOwn(places, destination) &&
    Object.hasOwn(rates, rate) &&
    future &&
    (rate !== "custom" || minor)
  );
  // A new counter, destination label or edit needs fresh confirmation.
  const terms = JSON.stringify([
    deal.version,
    supplierId,
    shops[supplierId],
    destination,
    places[destination],
    readyAt,
    rate,
    minor,
    note,
  ]);
  const checked = confirmed === terms && valid;
  function submit() {
    if (busy || !checked || !readyAt) return;
    if (Date.parse(readyAt) <= Date.now()) {
      // Revalidate on click even if the form has been idle since confirmation.
      setConfirmed(undefined);
      return;
    }
    send({
      action: rate === "schedule" ? "schedule" : "offer",
      supplierId,
      addressId,
      readyAt,
      shopConfirmed: true,
      ...(rate === "custom" && minor ? { unitMinor: minor } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }
  return (
    <FieldGroup className="gap-3">
      <Field>
        <FieldLabel>Shop</FieldLabel>
        <Choice<string>
          label="Shop"
          value={shops[supplierId] ? supplierId : "choose"}
          options={{ choose: "Choose shop", ...shops }}
          disabled={busy}
          change={(v) => {
            setSupplier(v);
            setRate("listed");
            setCost("");
          }}
        />
      </Field>
      <Field>
        <FieldLabel>Destination</FieldLabel>
        <Choice<string>
          label="Destination"
          value={places[destination] ? destination : "choose"}
          options={{ choose: "Choose destination", ...places }}
          disabled={busy}
          change={(v) => {
            setDestination(v);
            if (rate === "schedule") setRate("listed");
          }}
        />
        {!Object.keys(places).length && (
          <FieldDescription>
            Ask the client to save a delivery address, then refresh.
          </FieldDescription>
        )}
      </Field>
      <Field data-invalid={!!ready && !future}>
        <FieldLabel htmlFor="ready">Ready by (Manila)</FieldLabel>
        <Input
          id="ready"
          type="datetime-local"
          value={ready}
          disabled={busy}
          aria-invalid={!!ready && !future}
          onChange={(e) => setReady(e.target.value)}
        />
        {!!ready && !future && <FieldDescription>Choose a future time.</FieldDescription>}
      </Field>
      <Field>
        <FieldLabel>Shop rate</FieldLabel>
        <Choice<string>
          label="Shop rate"
          options={rates}
          value={rate}
          change={setRate}
          disabled={busy}
        />
      </Field>
      {rate === "custom" && (
        <Field data-invalid={!!cost && !minor}>
          <FieldLabel htmlFor="cost">
            Shop cost per {express ? "printed page or sheet" : "listed unit or pack"} (₱)
          </FieldLabel>
          <Input
            id="cost"
            inputMode="decimal"
            value={cost}
            aria-invalid={!!cost && !minor}
            disabled={busy}
            onChange={(e) => setCost(e.target.value)}
          />
          {!!cost && !minor && (
            <FieldDescription>
              Enter a positive amount with up to two decimals and no commas.
            </FieldDescription>
          )}
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="quote-note">Note to client (optional)</FieldLabel>
        <Textarea
          id="quote-note"
          value={note}
          maxLength={300}
          disabled={busy}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <Field orientation="horizontal">
        <Checkbox
          id="confirmed"
          checked={checked}
          disabled={!valid || busy}
          onCheckedChange={(v) => setConfirmed(v ? terms : undefined)}
        />
        <FieldLabel className="min-h-11" htmlFor="confirmed">
          I confirmed the job, rate, destination and time with the shop.
        </FieldLabel>
      </Field>
      <FieldDescription>
        GRIDGO calculates the client total when you send. This replaces any open quote.
      </FieldDescription>
      <Button variant="primary" disabled={busy || !checked} onClick={submit}>
        {rate === "schedule" ? "Send new time" : "Send quote"}
      </Button>
    </FieldGroup>
  );
}
