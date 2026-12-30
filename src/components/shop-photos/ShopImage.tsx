"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { initialsOf } from "@/components/shop-team/TeamAvatar";
import type { ShopPhoto } from "@/lib/api/types";

export const slotLabels = { front: "Shopfront", inside: "Inside", work: "Your work" };

/** Neither private signed links nor unsaved local previews go through the image proxy. */
export function ShopImage({
  name,
  photo,
  draft,
  onReady,
}: {
  name: string;
  photo?: ShopPhoto;
  draft?: File;
  onReady?: (ready: boolean) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const [local, setLocal] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!draft) return;
    const url = URL.createObjectURL(draft);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [draft]);
  const url = draft ? local : photo?.downloadUrl;
  const expires = Date.parse(photo?.downloadUrlExpiresAt ?? "");
  useLayoutEffect(() => {
    setFailed(false);
    // A cached image can finish before effects run. Only this URL's loaded
    // element can enable review, and expiry still revokes it.
    const current = image.current;
    onReady?.(!!current?.complete && current.naturalWidth > 0 && expires > Date.now());
    if (draft || !url || !Number.isFinite(expires)) return;
    const timer = setTimeout(
      () => {
        setFailed(true);
        onReady?.(false);
      },
      Math.max(0, expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [draft, url, expires, onReady]);
  if (failed || !url || (!draft && !(expires > Date.now()))) {
    return (
      <span className="grid size-full place-items-center font-bold" aria-label={name}>
        {initialsOf(name)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={url}
      ref={image}
      className="size-full object-contain"
      src={url}
      alt={photo ? slotLabels[photo.slot] : "Selected photo"}
      referrerPolicy="no-referrer"
      onLoad={() => onReady?.(expires > Date.now())}
      onError={() => {
        setFailed(true);
        onReady?.(false);
      }}
    />
  );
}
