"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { ShopCard } from "@/components/my-shop/ShopCard";
import { payoutProviderLabel } from "@/components/orders/PayoutDestination";
import { StatusChip } from "@/components/ui/StatusChip";
import { SkeletonLines } from "@/components/ui/loading";
import {
  getMyPayoutAccount,
  getShopMoneySchedule,
  getSupplierProfile,
} from "@/lib/api/client";
import {
  hoursLine,
  type MyShopStatus,
  type MyShopStatusPatch,
} from "@/lib/my-shop-status";
import { contactLine, papersStanding, payoutLine } from "@/lib/shop-details";
import type { ShopCapabilities } from "@/lib/shop-team";
import type { ShopVerification } from "@/lib/shop-verification";

const PAYOUT_UNREAD = "Open to check it";

type OwnerFacts = {
  contact: string | null;
  where: string | null;
  /** Undefined while reading; null when no payout account is set. */
  payout: string | null;
};

/** The quiet link style the card's rows share: words, underlined, 44px tall. */
const ROW_LINK =
  "text-body text-text-primary inline-flex min-h-11 items-center underline underline-offset-[3px]";

/**
 * Shop details (the prototype's left card): the shop with its open sign, then
 * who GRIDGO calls, where it prints, when GRIDGO pays and the papers. Contact,
 * payout and papers are the Owner's: GRIDGO sends them to no one else, so a
 * Manager or Staff reads the shop, its sign and its hours.
 */
export function ShopDetailsCard({
  name,
  status,
  loading,
  can,
  busy,
  onSave,
  verification,
}: {
  name: string;
  status: MyShopStatus | null;
  loading: boolean;
  can: ShopCapabilities;
  busy: boolean;
  onSave: (patch: MyShopStatusPatch) => void;
  /** The Owner's verification summary, or null when GRIDGO sends none. */
  verification: ShopVerification | null;
}) {
  const owner = can.money;
  const [facts, setFacts] = useState<OwnerFacts | null>(null);
  const [factsFailed, setFactsFailed] = useState(false);

  useEffect(() => {
    if (!owner) return;
    let gone = false;
    void Promise.all([
      getSupplierProfile().catch(() => null),
      getMyPayoutAccount().catch(() => undefined),
      getShopMoneySchedule().catch(() => null),
    ]).then(([profile, account, schedule]) => {
      if (gone) return;
      if (!profile && account === undefined) {
        setFactsFailed(true);
        return;
      }
      setFacts({
        contact: profile ? contactLine(profile.contactName, profile.phone) : null,
        where: profile?.shop?.label?.trim() || null,
        // A failed read still links to the page, as the old My shop tile did.
        payout:
          account === undefined
            ? PAYOUT_UNREAD
            : account
              ? payoutLine(
                  account,
                  payoutProviderLabel(account),
                  schedule?.payoutTime ?? null,
                )
              : "Not set yet",
      });
    });
    return () => {
      gone = true;
    };
  }, [owner]);

  const papers = owner ? papersStanding(verification) : null;

  return (
    <section
      aria-labelledby="my-shop-name"
      data-testid="shop-details"
      className="gg-card flex min-w-0 flex-col gap-4"
    >
      {status ? (
        <ShopCard
          embedded
          name={name}
          status={status}
          canEdit={can.editStatus}
          canEditHours={can.editHours}
          busy={busy}
          onSave={onSave}
        />
      ) : (
        <h2 id="my-shop-name" className="text-h3 text-text-primary m-0 truncate">
          {name}
        </h2>
      )}

      {loading && !status ? <SkeletonLines lines={4} /> : null}

      <dl className="m-0 grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 gap-y-2">
        {owner && facts?.contact ? <Fact term="Contact">{facts.contact}</Fact> : null}
        {owner && facts?.where ? <Fact term="Where you print">{facts.where}</Fact> : null}
        {status ? <Fact term="Hours">{hoursLine(status)}</Fact> : null}
        {owner && (facts?.payout || factsFailed) ? (
          <Fact term="GRIDGO pays you">
            <Link
              href="/supplier/payout-account"
              className="text-text-primary underline underline-offset-[3px]"
            >
              {facts?.payout ?? PAYOUT_UNREAD}
            </Link>
          </Fact>
        ) : null}
      </dl>

      {owner && factsFailed ? (
        <p className="text-caption text-text-muted m-0" role="status">
          Could not read your contact and payout. Reload the page to try again.
        </p>
      ) : null}

      {owner ? (
        <div className="flex flex-col border-t border-outline-subtle">
          <div className="flex min-h-12 items-center gap-3 border-b border-outline-subtle">
            <span className="text-body text-text-primary flex-1">Shop papers</span>
            {papers && papers.action == null ? (
              <StatusChip tone={papers.tone} icon={papers.icon} label={papers.label} />
            ) : null}
            <Link
              href="/supplier/documents"
              className={ROW_LINK}
              style={{ fontFamily: "var(--font-bold)" }}
            >
              {papers?.action ?? "Open"}
            </Link>
          </div>
          <div className="flex min-h-12 items-center gap-3">
            <span className="text-body text-text-primary flex-1">
              Name, contact and pin
            </span>
            <Link
              href="/supplier/shop"
              className={ROW_LINK}
              style={{ fontFamily: "var(--font-bold)" }}
            >
              Edit
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-body text-text-muted">{term}</dt>
      <dd
        className="text-body text-text-primary m-0 min-w-0 break-words"
        style={{ fontFamily: "var(--font-medium)" }}
      >
        {children}
      </dd>
    </>
  );
}
