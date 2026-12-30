"use client";

import { useCallback, useRef, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { StepIcon } from "@/components/shop-setup/ShopSetupBanner";
import { useSetupReturn } from "@/components/shop-setup/useSetupReturn";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { isApiError } from "@/lib/api/client";
import { shopAlbum, uploadShopPhoto } from "@/lib/api/shop-photos";
import type { ShopAlbum, ShopPhoto, ShopPhotoSlot } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { ShopImage, slotLabels } from "./ShopImage";
import { usePhotoRead } from "./usePhotoRead";

const slots = ["front", "inside", "work"] as const;
const status = { pending: "In review", approved: "Approved", rejected: "Needs changes" };
const accept = ["image/jpeg", "image/png", "image/webp"];
type Draft = Partial<Record<ShopPhotoSlot, File | null>>;

function PhotoField({
  slot,
  name,
  photos,
  draft,
  change,
  disabled,
}: {
  slot: ShopPhotoSlot;
  name: string;
  photos: ShopPhoto[];
  draft: File | null | undefined;
  change: (file: File | null | undefined) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const front = slot === "front";
  const label = slotLabels[slot];
  const approved = photos.find((p) => p.status === "approved");
  const photo = photos.find((p) => p.status !== "approved") ?? approved;
  const filled = draft || (draft === undefined && photo);
  function pick(file: File) {
    if (!accept.includes(file.type) || !file.size || file.size > 15 * 1024 * 1024) {
      setError("Choose a JPEG, PNG or WebP up to 15 MB.");
      return;
    }
    setError("");
    change(file);
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <input
        hidden
        ref={input}
        type="file"
        aria-label={label}
        disabled={disabled}
        accept={accept.join(",")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) pick(file);
          e.target.value = "";
        }}
      />
      {filled ? (
        <>
          <div
            className={cn(
              "bg-surface-variant overflow-hidden rounded-2xl",
              front ? "h-56 lg:h-72" : "h-28",
            )}
          >
            <ShopImage name={name} draft={draft ?? undefined} photo={photo} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <strong>{label}</strong>
            <span
              className={cn(
                "text-caption",
                !draft && photo?.status === "rejected" && "text-destructive font-bold",
              )}
            >
              {draft ? "Ready to save" : photo && status[photo.status]}
            </span>
          </div>
          {!draft && photo?.reason && (
            <p className="text-body m-0 [overflow-wrap:anywhere]">{photo.reason}</p>
          )}
          {approved && (draft || photo !== approved) && (
            <p className="text-caption text-text-secondary m-0">
              Clients still see the approved photo.
            </p>
          )}
          {front && (
            <p className="text-caption text-text-secondary m-0 flex items-center gap-1">
              <Check className="size-4 shrink-0" aria-hidden />
              Check that the sign is easy to read and the door is in the picture.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className="flex-1 px-2"
              disabled={disabled}
              aria-label={`Replace ${label}`}
              onClick={() => input.current?.click()}
            >
              Replace
            </Button>
            <Button
              className="flex-1 px-2"
              variant="ghost"
              disabled={disabled}
              aria-label={`${draft ? "Undo" : "Remove"} ${label}`}
              onClick={() => {
                setError("");
                change(draft ? undefined : null);
              }}
            >
              {draft ? "Undo" : "Remove"}
            </Button>
          </div>
        </>
      ) : (
        <Button
          className={cn(
            "flex h-auto w-full flex-col gap-1 whitespace-normal rounded-2xl border-dashed px-2 py-4",
            front ? "min-h-56 border-2 lg:min-h-72" : "min-h-28",
          )}
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          <StepIcon step="photo" />
          {front ? (
            <>
              Add a photo of your shopfront
              <span className="text-caption text-text-secondary">
                Stand across the street. Show the sign and the door.
              </span>
            </>
          ) : (
            label
          )}
        </Button>
      )}
      {draft === null && (
        <div className="text-caption">
          Saving removes {approved ? "the approved photo too" : "this photo"}.{" "}
          <Button
            variant="ghost"
            disabled={disabled}
            aria-label={`Undo removal of ${label}`}
            onClick={() => change(undefined)}
          >
            Undo
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-caption text-destructive m-0">
          {error}
        </p>
      )}
    </div>
  );
}

export function OwnerPhotos({ shopId, name }: { shopId: string; name: string }) {
  const read = useCallback((signal: AbortSignal) => shopAlbum(shopId, signal), [shopId]);
  const {
    data: album,
    setData,
    failure,
    reload,
    refused,
    signal,
  } = usePhotoRead<ShopAlbum>(read);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const returnToSetup = useSetupReturn("photo");

  function refresh() {
    setDraft({});
    setError("");
    setMessage("");
    setStale(false);
    reload();
  }
  if (failure)
    return (
      <ErrorState
        title="Shop photos unavailable"
        body={failure}
        action={<Button onClick={refresh}>Try again</Button>}
      />
    );
  if (!album || !signal) return <LoadingBlock label="Loading your shop photos…" />;

  const changed = slots.filter((slot) => draft[slot] !== undefined);
  const hasFront =
    draft.front ||
    (draft.front !== null &&
      album.photos.some((p) => p.slot === "front" && p.status !== "rejected"));
  const hasAny = slots.some(
    (slot) =>
      draft[slot] || (draft[slot] !== null && album.photos.some((p) => p.slot === slot)),
  );
  const needsFront = hasAny && !hasFront;
  const published = album.photos.find(
    (p) => p.slot === "front" && p.status === "approved",
  );

  async function save() {
    if (!album || !signal || busy || stale || !changed.length || needsFront) return;
    setBusy(true);
    setError("");
    let failedSlot: ShopPhotoSlot | null = null;
    try {
      const changes: Partial<Record<ShopPhotoSlot, string | null>> = {};
      for (const slot of changed) {
        signal.throwIfAborted();
        const image = draft[slot];
        failedSlot = slot;
        changes[slot] = image ? await uploadShopPhoto(shopId, image, signal) : null;
      }
      failedSlot = null;
      signal.throwIfAborted();
      const next = await shopAlbum(shopId, signal, {
        ...changes,
        expectedVersion: album.version,
      });
      if (signal.aborted) return;
      setData(next);
      setDraft({});
      setMessage(
        changed.some((slot) => changes[slot])
          ? "Saved. GRIDGO will check your photos."
          : "Photos removed.",
      );
      if (changes.front) returnToSetup();
    } catch (err) {
      if (signal.aborted) return;
      if (refused(err)) {
        setDraft({});
        return;
      }
      if (isApiError(err) && err.status === 409) {
        setStale(true);
        setError(
          "Your photos changed. Reload the latest photos and choose your changes again.",
        );
      } else if (isApiError(err) && [415, 422].includes(err.status)) {
        const label = failedSlot ? slotLabels[failedSlot] : null;
        setError(
          label
            ? `${label} photo could not be read. Choose another JPEG, PNG or WebP.`
            : "This image could not be read. Choose another JPEG, PNG or WebP.",
        );
      } else {
        setError("Could not save your photos. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const { photos } = album;
  function field(slot: ShopPhotoSlot) {
    return (
      <PhotoField
        slot={slot}
        name={name}
        photos={photos.filter((p) => p.slot === slot)}
        draft={draft[slot]}
        disabled={busy || stale}
        change={(file) => {
          setDraft((current) => ({ ...current, [slot]: file }));
          setError("");
          setMessage("");
        }}
      />
    );
  }
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-body text-text-secondary m-0">Clients see these on the map.</p>
        <Button
          variant="ghost"
          disabled={busy || (changed.length > 0 && !stale)}
          onClick={refresh}
        >
          <RefreshCw aria-hidden />
          Refresh
        </Button>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:gap-5">
        <section
          className="gg-card grid min-w-0 grid-cols-1 gap-3 p-4"
          aria-label="Shopfront"
        >
          {field("front")}
          <p className="text-caption text-text-secondary m-0">
            JPEG, PNG or WebP · Up to 15 MB each
          </p>
        </section>
        <div className="grid min-w-0 grid-cols-1 gap-3">
          <section className="gg-card grid grid-cols-1 gap-3 p-4">
            <h2 className="text-h3 m-0">Add more (optional)</h2>
            <div className="grid grid-cols-2 gap-3">
              {field("inside")}
              {field("work")}
            </div>
          </section>
          <section className="gg-card grid grid-cols-1 gap-3 p-4">
            <h2 className="text-h3 m-0">How clients see you</h2>
            <div className="bg-surface-variant grid place-items-center rounded-2xl p-4">
              <div className="bg-foreground text-background flex max-w-full items-center gap-2 rounded-full py-1 pr-4 pl-1">
                <div className="bg-action-yellow text-action-yellow-on size-10 shrink-0 overflow-hidden rounded-full">
                  <ShopImage name={name} photo={published} />
                </div>
                <strong className="truncate">{name}</strong>
              </div>
            </div>
            <p className="text-body text-text-secondary m-0">
              GRIDGO checks each photo first. Leave out faces, phone numbers and other
              contact details.
            </p>
            {needsFront && (
              <p role="status" className="text-caption m-0">
                Add a shopfront photo first or remove all photos.
              </p>
            )}
            {error && (
              <p role="alert" className="text-body text-destructive m-0">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="text-body m-0">
                {message}
              </p>
            )}
            {stale ? (
              <Button onClick={refresh}>Reload photos</Button>
            ) : (
              <Button
                variant="primary"
                disabled={busy || !changed.length || needsFront}
                onClick={save}
              >
                {busy ? "Saving…" : "Save"}
              </Button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
