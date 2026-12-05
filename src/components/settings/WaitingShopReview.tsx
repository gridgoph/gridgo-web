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
import type { SamplePhoto } from "@/lib/listings";
import { listCatalogReviews } from "@/lib/api/client";
import type { WaitingShop, WaitingShopDecision } from "@/lib/api/types";
import {
  normalizeReviewPage,
  PHOTO_RULE_CHECKS,
  photoRuleComplete,
  type ReviewEntry,
} from "@/lib/listing-review";

async function pendingDocuments(shops: WaitingShop[]) {
  const pending = new Map<string, { shopId: string; version: number }>();
  for (const shop of shops) {
    const listings = shop.pendingStandardListings;
    if (!Array.isArray(listings) || listings.length !== shop.standardListingsWaiting) {
      throw new Error("Incomplete review");
    }
    for (const { id, version } of listings) {
      if (!id || !Number.isInteger(version) || pending.has(id)) {
        throw new Error("Invalid standard listing");
      }
      pending.set(id, { shopId: shop.shopId, version });
    }
  }
  const entries: ReviewEntry[] = [];
  if (!pending.size) return entries;
  let cursor: string | null = null;
  do {
    const page = normalizeReviewPage(await listCatalogReviews("pending", cursor));
    for (const entry of page.entries) {
      const { id, supplierId, version } = entry.listing;
      const expected = pending.get(id);
      if (!expected) continue;
      if (supplierId !== expected.shopId || version !== expected.version) {
        throw new Error("Standard listing changed");
      }
      entries.push(entry);
      pending.delete(id);
    }
    cursor = page.nextCursor;
  } while (pending.size && cursor);
  if (pending.size) throw new Error("Incomplete review");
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
  const [attempt, setAttempt] = useState(0);
  const [previews, setPreviews] = useState(new Map<SamplePhoto, boolean>());
  const photos = documents?.flatMap(({ listing }) => listing.photos) ?? [];
  const allLoaded = photos.every(
    (photo) => photo.downloadUrl && previews.get(photo) === true,
  );
  const unavailable = photos.some(
    (photo) => !photo.downloadUrl || previews.get(photo) === false,
  );

  function previewChanged(photo: SamplePhoto, loaded: boolean) {
    setPreviews((current) => new Map(current).set(photo, loaded));
    if (!loaded) setChecked(new Set());
  }

  function reloadPhotos() {
    setDocuments(null);
    setFailed(false);
    setChecked(new Set());
    setPreviews(new Map());
    setAttempt((current) => current + 1);
  }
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
  }, [shops, attempt]);
  const ready =
    documents !== null && allLoaded && (!photos.length || photoRuleComplete(checked));
  const label = bulk ? "Approve selected" : "Approve shop and listings";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <DialogContent
        className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-2xl"
        showCloseButton={!busy}
      >
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            Review the shop and its pending standard document listings before approving.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain">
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
                    <PhotoBench
                      key={attempt}
                      listing={listing}
                      stockPhoto={stockPhoto ?? null}
                      onPreviewChange={previewChanged}
                    />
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
          ) : unavailable ? (
            <div role="alert" className="space-y-2">
              <p>Some sample photos could not be opened. Reload them to continue.</p>
              <Button variant="secondary" onClick={reloadPhotos}>
                Reload photos
              </Button>
            </div>
          ) : photos.length ? (
            <fieldset disabled={busy || !allLoaded} className="space-y-1">
              <legend className="text-body font-medium">
                Check every sample photo for
              </legend>
              {PHOTO_RULE_CHECKS.map((check) => (
                <label key={check.id} className="flex min-h-11 items-center gap-3">
                  <Checkbox
                    disabled={busy || !allLoaded}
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
          ) : (
            documents.length > 0 && (
              <p className="text-body text-text-secondary">
                These listings have no sample photos to check.
              </p>
            )
          )}
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={!ready || busy}
            onClick={() => {
              if (ready && !busy)
                onApprove(
                  shops.map(({ shopId, reviewVersion, pendingStandardListings }) => ({
                    shopId,
                    reviewVersion,
                    expectedStandardListings: pendingStandardListings,
                    photosUnbranded:
                      photoRuleComplete(checked) &&
                      documents?.some(
                        ({ listing }) =>
                          listing.supplierId === shopId && listing.photos.length > 0,
                      ) === true,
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
