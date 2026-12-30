"use client";

import { useEffect, useState } from "react";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api/client";
import { photoQueue, reviewShopPhoto } from "@/lib/api/shop-photos";
import type { PendingShopPhoto } from "@/lib/api/types";
import { useDesignPreview } from "@/lib/auth/design-preview";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useTestOperations } from "@/lib/auth/test-operations";
import { formatDateTime } from "@/lib/format";
import { ShopImage, slotLabels } from "./ShopImage";
import { usePhotoRead } from "./usePhotoRead";

type ReviewScope = {
  shopId: string;
  fileId: string;
  version: number;
};

type ReviewDraft = ReviewScope & {
  correcting: boolean;
  reason: string;
};

function samePendingPhoto(a: ReviewScope, b: ReviewScope) {
  return a.shopId === b.shopId && a.fileId === b.fileId && a.version === b.version;
}

export function PhotoReviews({ role }: { role: "ops_admin" | "super_admin" }) {
  const preview = useDesignPreview();
  const fenced = useTestOperations();
  const { accountId } = useShopAccess();
  if (preview !== role || fenced) return notFound();
  return <Queue key={JSON.stringify([role, accountId])} />;
}

function Queue() {
  const { data, signal, failure, accessDenied, reload, refused } =
    usePhotoRead(photoQueue);
  const [selected, setSelected] = useState<ReviewScope | null>(null);
  const [draft, setDraft] = useState<ReviewDraft | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!accessDenied) return;
    setSelected(null);
    setDraft(null);
  }, [accessDenied]);

  function refresh(message = "", preserve?: ReviewDraft) {
    setNotice(message);
    setSelected(
      preserve
        ? {
            shopId: preserve.shopId,
            fileId: preserve.fileId,
            version: preserve.version,
          }
        : null,
    );
    setDraft(preserve ?? null);
    reload();
  }

  function handleRefused(err: unknown) {
    if (!refused(err)) return false;
    setSelected(null);
    setDraft(null);
    return true;
  }

  if (failure)
    return (
      <ErrorState
        title="Shop photos unavailable"
        body={failure}
        action={
          <Button
            onClick={() => refresh("", accessDenied ? undefined : draft ?? undefined)}
          >
            Try again
          </Button>
        }
      />
    );
  if (!data || !signal) return <LoadingBlock label="Loading shop photos…" />;
  const matchedIndex = selected
    ? data.findIndex((item) => samePendingPhoto(item, selected))
    : -1;
  const staleSelection = Boolean(selected && matchedIndex < 0);
  const index = matchedIndex >= 0 ? matchedIndex : 0;
  const photo = data[index];
  const initialDraft = photo && draft && samePendingPhoto(photo, draft) ? draft : null;
  const statusNotice =
    notice || (staleSelection ? "This photo changed. Check the latest queue." : "");
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-3">
      {statusNotice && (
        <p role="status" className="text-body m-0">
          {statusNotice}
        </p>
      )}
      {photo ? (
        <Review
          key={`${photo.shopId}:${photo.fileId}:${photo.version}`}
          photo={photo}
          initialDraft={initialDraft}
          signal={signal}
          refused={handleRefused}
          refresh={refresh}
          index={index}
          total={data.length}
          move={(next) => {
            const target = data[next];
            setNotice("");
            setDraft(null);
            setSelected(
              target
                ? {
                    shopId: target.shopId,
                    fileId: target.fileId,
                    version: target.version,
                  }
                : null,
            );
          }}
        />
      ) : (
        <EmptyState
          title="No photos waiting"
          body="New shop photos will appear here for review."
          action={<Button onClick={() => refresh()}>Refresh</Button>}
        />
      )}
    </div>
  );
}

function Review({
  photo,
  initialDraft,
  signal,
  refused,
  refresh,
  index,
  total,
  move,
}: {
  photo: PendingShopPhoto;
  initialDraft: ReviewDraft | null;
  signal: AbortSignal;
  refused: (err: unknown) => boolean;
  refresh: (notice?: string, preserve?: ReviewDraft) => void;
  index: number;
  total: number;
  move: (index: number) => void;
}) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(initialDraft?.reason ?? "");
  const [correcting, setCorrecting] = useState(initialDraft?.correcting ?? false);
  const [error, setError] = useState("");
  async function decide() {
    if (!ready || busy || (correcting && !reason.trim())) return;
    const expires = Date.parse(photo.downloadUrlExpiresAt ?? "");
    if (!photo.downloadUrl || !(expires > Date.now())) {
      setReady(false);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await reviewShopPhoto(
        photo,
        signal,
        correcting
          ? { status: "rejected", reason: reason.trim() }
          : { status: "approved" },
      );
      if (!signal.aborted) refresh(correcting ? "Changes requested." : "Photo approved.");
    } catch (err) {
      if (signal.aborted || refused(err)) return;
      if (
        isApiError(err) &&
        (err.status === 409 || err.code === "shop_photo_not_found")
      ) {
        refresh("This photo changed. Check the latest queue.");
      } else {
        setBusy(false);
        setError("Could not confirm your decision. Refresh to check the queue.");
      }
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-body text-text-secondary m-0 mr-auto">
          {index + 1} of {total} · Oldest first
        </p>
        {total > 1 && (
          <>
            <Button disabled={busy || !index} onClick={() => move(index - 1)}>
              Previous
            </Button>
            <Button
              disabled={busy || index === total - 1}
              onClick={() => move(index + 1)}
            >
              Next
            </Button>
          </>
        )}
        <Button
          disabled={busy}
          onClick={() =>
            refresh("", {
              shopId: photo.shopId,
              fileId: photo.fileId,
              version: photo.version,
              correcting,
              reason: correcting ? reason : "",
            })
          }
        >
          Refresh
        </Button>
      </div>
      <div className="gg-card grid grid-cols-1 items-start gap-4 p-4 lg:grid-cols-[minmax(0,3fr)_minmax(18rem,2fr)]">
        <div className="bg-surface-variant h-[36dvh] overflow-hidden rounded-2xl text-3xl lg:h-[60dvh]">
          <ShopImage name={photo.shopName} photo={photo} onReady={setReady} />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <div>
            <h2 className="text-h2 m-0 [overflow-wrap:anywhere]">{photo.shopName}</h2>
            <p className="text-body text-text-secondary m-0">
              {slotLabels[photo.slot]} · {formatDateTime(photo.submittedAt)}
            </p>
          </div>
          <p className="text-body m-0">
            {photo.slot === "front"
              ? "Check that the shop sign and door are easy to see."
              : photo.slot === "inside"
                ? "Check that the photo shows the inside of the shop."
                : "Check that the photo shows the shop’s printed work."}{" "}
            Request changes for faces, phone numbers or other contact details.
          </p>
          {!ready && (
            <p role="status" className="text-body m-0">
              Wait for the photo or refresh if it does not load.
            </p>
          )}
          {error && (
            <p role="alert" className="text-body text-destructive m-0">
              {error}
            </p>
          )}
          {correcting && (
            <label className="text-body grid gap-2">
              What should the shop change?
              <Textarea
                maxLength={500}
                value={reason}
                disabled={busy}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          )}
          <Button
            variant="primary"
            onClick={decide}
            disabled={!ready || busy || (correcting && !reason.trim())}
          >
            {busy ? "Saving…" : correcting ? "Send feedback" : "Approve photo"}
          </Button>
          <Button
            disabled={busy || (!ready && !correcting)}
            onClick={() => setCorrecting(!correcting)}
          >
            {correcting ? "Cancel" : "Request changes"}
          </Button>
        </div>
      </div>
    </>
  );
}
