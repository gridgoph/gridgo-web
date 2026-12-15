"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  saveMonthlyPerk,
  type OrganizationPartner,
} from "@/lib/api/organization-partners";
import { formatPhp, minorToPesosInput, pesosToMinor } from "@/lib/format";
import { isDay, lastPerkDay, perkEndsAt } from "@/lib/organization-partners";
import type { PartnerActions } from "./PartnershipPanel";
import { ReasonDialog } from "./ReasonDialog";

// The PUT contract accepts exactly this pair on first setup. Never treat a
// draft as an active perk, or substitute it for a member's returned terms.
const initialTerms = { rateBps: 1000, maxOrdersPerMonth: 4 };

function Fact({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Input aria-label={label} value={value} readOnly />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}

export function MonthlyPerkForm({
  partner,
  admin,
  onSaved,
  onStale,
}: PartnerActions & { partner: OrganizationPartner }) {
  const perk = partner.monthlyPerk;
  const editable = admin && partner.live;
  const [day, setDay] = useState(perk ? lastPerkDay(perk.endsAt) : "");
  const [cap, setCap] = useState(perk ? minorToPesosInput(perk.budgetCapMinor) : "");
  const [editingCap, setEditingCap] = useState(false);
  const [enabled, setEnabled] = useState(perk?.enabled ?? false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const terms = perk ?? (editable ? initialTerms : null);
  const endsAt =
    perk && day === lastPerkDay(perk.endsAt)
      ? perk.endsAt
      : isDay(day)
        ? perkEndsAt(day)
        : null;
  const budgetCapMinor = pesosToMinor(cap);
  const state = !perk
    ? "Not configured"
    : !perk.enabled
      ? "Off"
      : !partner.live
        ? "On hold"
        : Date.parse(perk.endsAt) <= Date.now()
          ? "Ended"
          : "Enabled";
  return (
    <section className="gg-card flex flex-col gap-3 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="text-xs font-bold tracking-[0.16em] uppercase text-text-secondary">
          Member perk
        </h3>
        <span className="text-caption">Monthly perk · {state}</span>
      </div>
      {terms && (
        <>
          <FieldGroup className="grid gap-4 @min-[400px]:grid-cols-2 @min-[750px]:grid-cols-4">
            <Fact label="Discount type" value="Percentage" />
            <Fact
              label="Discount"
              value={terms.rateBps / 100 + "%"}
              hint="On printing + GRIDGO fee, excluding delivery"
            />
            <Fact
              label="Orders per member"
              value={terms.maxOrdersPerMonth + " per month"}
              hint="Resets on the 1st"
            />
            <Field>
              <FieldLabel htmlFor="perk-end">Ends on</FieldLabel>
              <Input
                type="date"
                id="perk-end"
                value={day}
                readOnly={!editable}
                onChange={(e) => setDay(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="perk-budget">Budget cap (internal)</FieldLabel>
              <Input
                inputMode="decimal"
                id="perk-budget"
                value={
                  editingCap || budgetCapMinor === null
                    ? cap
                    : formatPhp(budgetCapMinor).replace(/\.00$/, "")
                }
                onFocus={() => setEditingCap(true)}
                onBlur={() => setEditingCap(false)}
                readOnly={!editable}
                placeholder="₱"
                onChange={(e) => setCap(e.target.value.replace(/^₱/, ""))}
              />
              <FieldDescription>Members never see this</FieldDescription>
            </Field>
            <Fact
              label="Spent so far"
              value={
                formatPhp(partner.budgetUsedMinor) +
                (perk ? " of " + formatPhp(perk.budgetCapMinor) : "")
              }
              hint={
                partner.monthlyBudgetLeftMinor != null
                  ? formatPhp(partner.monthlyBudgetLeftMinor) + " left"
                  : undefined
              }
            />
            <Fact label="Join methods" value="Not reported" />
            <Fact label="Auto-approve list matches" value="Not reported" />
          </FieldGroup>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-text-secondary flex-1 min-w-48">
              One discount per order. The app applies the perk that saves the member the
              most. Vouchers do not stack with monthly perks.
            </p>
            {editable && (
              <Button
                variant="default"
                className="rounded-full"
                onClick={() => {
                  if (!budgetCapMinor)
                    return setError("Enter a positive peso cap with up to two decimals.");
                  if (!endsAt) return setError("Pick the last day of the perk.");
                  setError("");
                  setEnabled(perk?.enabled ?? false);
                  setOpen(true);
                }}
              >
                Save perk
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="text-error text-body">
              {error}
            </p>
          )}
          {open && endsAt && budgetCapMinor !== null && (
            <ReasonDialog
              open
              title={`Save monthly perk for ${partner.label}?`}
              description={`${terms.rateBps / 100}% for up to ${terms.maxOrdersPerMonth} orders each month through ${day} (Manila). Internal cap ${formatPhp(budgetCapMinor)}. Existing orders keep their amounts.`}
              confirmLabel={enabled ? "Save and enable" : "Save with perk off"}
              onClose={() => setOpen(false)}
              onStale={onStale}
              disabled={enabled && Date.parse(endsAt) <= Date.now()}
              onConfirm={async (reason) =>
                onSaved(
                  await saveMonthlyPerk(partner.userId, {
                    enabled,
                    rateBps: terms.rateBps,
                    maxOrdersPerMonth: terms.maxOrdersPerMonth,
                    endsAt,
                    budgetCapMinor,
                    expectedVersion: partner.version,
                    reason,
                  }),
                )
              }
            >
              <Field orientation="horizontal">
                <Switch id="monthly" checked={enabled} onCheckedChange={setEnabled} />
                <FieldLabel htmlFor="monthly">Enable monthly perk</FieldLabel>
              </Field>
              {enabled && Date.parse(endsAt) <= Date.now() && (
                <p role="alert">Pick a later end date to enable the perk.</p>
              )}
              {budgetCapMinor <= partner.budgetUsedMinor && (
                <p role="status">Spending has already reached this cap.</p>
              )}
            </ReasonDialog>
          )}
        </>
      )}
      {partner.perk && (
        <p className="text-caption text-text-secondary">
          Fixed terms · Up to {formatPhp(partner.perk.amountMinor)} per order ·{" "}
          {partner.perk.maxOrdersPerTerm} per school year
        </p>
      )}
    </section>
  );
}
