"use client";

import { useEffect, useState } from "react";
import { PhotoBench } from "@/components/listing-reviews/ListingReviewPanel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listCatalogReviews } from "@/lib/api/client";
import type { WaitingShop, WaitingShopDecision } from "@/lib/api/types";
import {
  normalizeReviewPage,
  PHOTO_RULE_CHECKS,
  photoRuleComplete,
  type ReviewEntry,
} from "@/lib/listing-review";

async function pendingDocuments(shops: WaitingShop[]) {
  const ids = new Set(
    shops.filter((shop) => shop.standardListingsWaiting > 0).map((shop) => shop.shopId),
  );
  const entries: ReviewEntry[] = [];
  if (!ids.size) return entries;
  let cursor: string | null = null;
  do {
    const page = normalizeReviewPage(await listCatalogReviews("pending", cursor));
    entries.push(
      ...page.entries.filter(
        ({ listing }) =>
          ids.has(listing.supplierId ?? "") &&
          listing.subcategoryCode === "document_printing",
      ),
    );
    cursor = page.nextCursor;
  } while (cursor);
  if (
    shops.some(
      (shop) =>
        entries.filter(({ listing }) => listing.supplierId === shop.shopId).length <
        shop.standardListingsWaiting,
    )
  ) {
    throw new Error("Incomplete review");
  }
  return entries;
}

export function WaitingShopReview({
  shops,
  bulk,
  busy,
  onCancel,
  onApprove,
}: {
  shops: WaitingShop[];
  bulk: boolean;
  busy: boolean;
  onCancel: () => void;
  onApprove: (decisions: WaitingShopDecision[]) => void;
}) {
  const [documents, setDocuments] = useState<ReviewEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState(new Set<string>());
  const hasListings = shops.some((shop) => shop.standardListingsWaiting > 0);
  useEffect(() => {
    let active = true;
    pendingDocuments(shops).then(
      (rows) => {
        if (active) setDocuments(rows);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [shops]);
  const ready = documents !== null && (!hasListings || photoRuleComplete(checked));
  const label = bulk ? "Approve selected" : "Approve shop and listings";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            Review the shop and its pending standard document listings before approving.
          </DialogDescription>
        </DialogHeader>
        {shops.map((shop) => (
          <div key={shop.shopId} className="space-y-2 border-t border-outline pt-2">
            <h3 className="text-body font-medium">{shop.shopName || "Unnamed shop"}</h3>
            <p className="text-caption text-text-secondary">
              Standard listings waiting · {shop.standardListingsWaiting}
            </p>
            {documents
              ?.filter(({ listing }) => listing.supplierId === shop.shopId)
              .map(({ listing, stockPhoto }) => (
                <div key={listing.id}>
                  <p className="text-body">{listing.name}</p>
                  <PhotoBench listing={listing} stockPhoto={stockPhoto ?? null} />
                </div>
              ))}
          </div>
        ))}
        {failed ? (
          <p role="alert">
            Could not read all the listings. Close this review and try again.
          </p>
        ) : !documents ? (
          <p role="status">Loading listings…</p>
        ) : (
          hasListings && (
            <fieldset disabled={busy} className="space-y-1">
              <legend className="text-body font-medium">
                Check every standard listing’s photos for
              </legend>
              {PHOTO_RULE_CHECKS.map((check) => (
                <label key={check.id} className="flex min-h-11 items-center gap-3">
                  <Checkbox
                    checked={checked.has(check.id)}
                    onCheckedChange={(v) =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        if (v) next.add(check.id);
                        else next.delete(check.id);
                        return next;
                      })
                    }
                  />
                  {check.label}
                </label>
              ))}
            </fieldset>
          )
        )}
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={!ready || busy}
            onClick={() => {
              if (ready && !busy)
                onApprove(
                  shops.map(({ shopId, reviewVersion }) => ({
                    shopId,
                    reviewVersion,
                    photosUnbranded: true,
                  })),
                );
            }}
          >
            {busy ? "Approving…" : label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
