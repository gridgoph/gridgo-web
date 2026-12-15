"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { isApiError } from "@/lib/api/client";
import {
  getOrganizationDiscount,
  getOrganizationPartner,
  reviewOrganizationLogo,
  saveOrganizationDiscount,
  saveOrganizationPartner,
  type OrganizationDiscount,
  type OrganizationPartner,
} from "@/lib/api/organization-partners";
import type { OrganizationAccount } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import {
  canBePartner,
  isNotAvailable,
  manilaDay,
  partnerDraft,
  partnerInput,
  partnerErrorText,
} from "@/lib/organization-partners";
import { MonthlyPerkForm } from "./MonthlyPerkForm";
import { OrganizationLogo } from "./OrganizationLogo";
import { PartnerForm } from "./PartnerForm";
import { ReasonDialog } from "./ReasonDialog";
import { StaleFigures } from "./states";
import { usePartnerData } from "./usePartnerData";

const heading = "text-xs font-bold tracking-[0.16em] uppercase text-text-secondary";
export type PartnerActions = {
  admin: boolean;
  onSaved: (partner: OrganizationPartner) => void;
  onStale: (message: string) => void;
};

export function PartnershipPanel({
  tree,
  organization,
}: {
  tree: "ops" | "admin";
  organization: OrganizationAccount;
}) {
  const id = organization.userId;
  const read = useCallback(async () => {
    try {
      const discount = await getOrganizationDiscount();
      const partner = await getOrganizationPartner(id).catch((err) => {
        if (isApiError(err) && err.code === "organization_partner_not_found") return null;
        throw err;
      });
      return { discount, partner };
    } catch (err) {
      if (isNotAvailable(err)) return null;
      throw err;
    }
  }, [id]);
  const { data, loadError, refreshError, put, retry } = usePartnerData(read, false);
  const [message, setMessage] = useState("");
  const [changing, setChanging] = useState(false);
  const error = loadError ?? refreshError;
  if (error || !data)
    return (
      <>
        <h2 className="text-h2 text-text-primary m-0 break-words">
          {organization.name || "Organization"}
        </h2>
        {error ? (
          <StaleFigures message={partnerErrorText(error, "load")} onRetry={retry} />
        ) : null}
      </>
    );
  const { partner, discount } = data;
  const active = partner?.status === "active";
  const name = organization.name || partner?.label || "Organization";
  const actions: PartnerActions = {
    admin: tree === "admin",
    onSaved: (next) => {
      put((current) => current && { ...current, partner: next });
      setChanging(false);
      setMessage("Partnership updated.");
    },
    onStale: (text) => {
      put(() => null);
      setMessage(text);
      setChanging(false);
      retry();
    },
  };
  return (
    <section aria-label="Organization partnership" className="@container flex flex-col gap-4">
      <div className="text-body text-text-secondary">
        <Link href={`/${tree}/organizations`}>Organizations</Link> › {name}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <OrganizationLogo
            key={partner?.logoFileId}
            name={name}
            fileId={partner?.logoFileId}
          />
          <div className="min-w-0">
            <h2 className="text-h2 break-words">{name}</h2>
            <p className="text-body text-text-secondary">
              {[
                "Organization account",
                organization.school,
                partner && partner.results.memberCount + " active members",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <div className="gg-card flex items-center gap-4 px-4 py-2">
          <span className="text-body font-bold">
            GRIDGO Partner
            <span className="text-caption text-text-secondary block font-normal">
              {active && !partner.live
                ? "On hold until verification is restored."
                : "Shows Members, Invite and Partnership in the app"}
            </span>
          </span>
          <Switch
            aria-label="GRIDGO Partner"
            checked={active}
            disabled={!actions.admin || (!active && !canBePartner(organization))}
            onCheckedChange={() => setChanging(true)}
          />
        </div>
      </div>
      {message && (
        <p role="status" className="text-body">
          {message}
        </p>
      )}
      {changing &&
        actions.admin &&
        (active ? (
          <ReasonDialog
            open
            destructive
            title={`End the partnership with ${name}?`}
            description="Members lose access to perks and new invitations stop. Open list entries close. Past orders keep their amounts."
            confirmLabel="End partnership"
            onClose={() => setChanging(false)}
            onStale={actions.onStale}
            onConfirm={async (reason) =>
              actions.onSaved(
                await saveOrganizationPartner(id, {
                  ...partnerInput(partnerDraft(partner, manilaDay()), "ended"),
                  expectedVersion: partner.version,
                  reason,
                }),
              )
            }
          />
        ) : (
          <PartnerForm
            partner={partner}
            organizationName={name}
            userId={id}
            onSaved={actions.onSaved}
            onStale={actions.onStale}
            onCancel={() => setChanging(false)}
          />
        ))}
      <div className="grid gap-4 @min-[690px]:grid-cols-2">
        {partner && partner.logoReview !== undefined && (
          <LogoReview key={partner.version} partner={partner} {...actions} />
        )}
        <PrintingDiscount
          key={`discount-${discount.version}`}
          discount={discount}
          admin={actions.admin}
          onStale={actions.onStale}
          onSaved={(next) => {
            put((current) => current && { ...current, discount: next });
            setMessage("Organization printing discount updated.");
          }}
        />
      </div>
      {partner && partner.monthlyPerk !== undefined && (
        <MonthlyPerkForm key={partner.version} partner={partner} {...actions} />
      )}
    </section>
  );
}

function LogoReview({
  partner,
  admin,
  onSaved,
  onStale,
}: PartnerActions & { partner: OrganizationPartner }) {
  const review = partner.logoReview;
  const [decision, setDecision] = useState<"approved" | "rejected">();
  const [dimensions, setDimensions] = useState("");
  const reject = decision === "rejected";
  return (
    <section className="gg-card flex flex-col gap-3 p-4">
      <h3 className={heading}>Logo review</h3>
      {review?.status === "pending" ? (
        <>
          <div className="flex items-center gap-3">
            <OrganizationLogo
              review
              name={partner.label}
              fileId={review.fileId}
              onLoaded={setDimensions}
            />
            <div className="text-body">
              <b>Original filename · Not reported</b>
              <p className="text-caption text-text-secondary">
                Uploaded by officer of record{dimensions && " · " + dimensions}
              </p>
            </div>
          </div>
          {admin && partner.live && (
            <div className="grid grid-cols-2 gap-2">
              <Button className="rounded-full" onClick={() => setDecision("rejected")}>
                Reject
              </Button>
              <Button
                variant="primary"
                className="rounded-full"
                disabled={!dimensions}
                onClick={() => setDecision("approved")}
              >
                Approve logo
              </Button>
            </div>
          )}
          {decision && (
            <ReasonDialog
              open
              destructive={reject}
              sharedReason={reject}
              title={reject ? "Reject this logo?" : "Approve this logo?"}
              description={
                reject
                  ? "The officer can submit a replacement. Any approved logo stays visible."
                  : "This logo will appear on the organization’s account and member cards."
              }
              confirmLabel={reject ? "Reject logo" : "Approve logo"}
              onClose={() => setDecision(undefined)}
              onStale={onStale}
              onConfirm={async (reason) =>
                onSaved(
                  await reviewOrganizationLogo(partner.userId, {
                    fileId: review.fileId,
                    expectedVersion: partner.version,
                    decision,
                    reason,
                  }),
                )
              }
            />
          )}
        </>
      ) : (
        <p className="text-body break-words">
          {review?.status === "approved"
            ? "Logo approved."
            : review?.status === "rejected"
              ? "Logo rejected. " + (review.reason ?? "")
              : "No logo submitted."}
        </p>
      )}
    </section>
  );
}

const pesos = (minor: number) => formatPhp(minor).replace(/\.00$/, "");
function PrintingDiscount({
  discount,
  admin,
  onStale,
  onSaved,
}: {
  discount: OrganizationDiscount;
  admin: boolean;
  onStale: PartnerActions["onStale"];
  onSaved: (next: OrganizationDiscount) => void;
}) {
  const [open, setOpen] = useState(false);
  const [released, setReleased] = useState(discount.officialReceiptsReleased);
  const enabling = !discount.enabled;
  return (
    <section className="gg-card flex flex-col gap-2 p-4">
      <h3 className={heading}>Org printing discount</h3>
      {discount.tiers.map(({ fromMinor, rateBps }, index) => {
        const next = discount.tiers[index + 1];
        return (
          <div
            key={fromMinor}
            className="flex items-center justify-between gap-2 text-body"
          >
            {next
              ? fromMinor === 0
                ? "Below " + pesos(next.fromMinor)
                : pesos(fromMinor) + " – " + pesos(next.fromMinor - 1)
              : pesos(fromMinor) + " and up"}
            <span className="w-24 rounded-field border border-border px-3 py-2">
              {rateBps / 100}%
            </span>
          </div>
        );
      })}
      <div className="text-body flex min-h-11 items-center justify-between gap-2">
        {discount.status === "live"
          ? "Tiered discount live for all eligible organizations"
          : "Turn on after official receipts are released"}
        <Switch
          aria-label="Organization printing tiers"
          checked={discount.enabled}
          disabled={!admin}
          onCheckedChange={() => {
            setReleased(discount.officialReceiptsReleased);
            setOpen(true);
          }}
        />
      </div>
      {open && (
        <ReasonDialog
          open
          title={
            enabling ? "Turn on organization tiers?" : "Turn off organization tiers?"
          }
          description={`This changes printing discounts for all eligible organizations. ${enabling ? "Tiers replace the flat rate." : "The configured flat rate will apply."} Existing orders keep their amounts.`}
          confirmLabel={enabling ? "Turn on tiers" : "Turn off tiers"}
          disabled={enabling && !released}
          onStale={onStale}
          onClose={() => setOpen(false)}
          onConfirm={async (reason) =>
            onSaved(
              await saveOrganizationDiscount({
                expectedVersion: discount.version,
                reason,
                enabled: enabling,
                officialReceiptsReleased: released,
              }),
            )
          }
        >
          <Field orientation="horizontal">
            <Checkbox
              id="receipts"
              checked={released}
              onCheckedChange={(value) => setReleased(value === true)}
            />
            <FieldLabel htmlFor="receipts">
              Official receipts have been released
            </FieldLabel>
          </Field>
        </ReasonDialog>
      )}
    </section>
  );
}
