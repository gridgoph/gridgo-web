"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * A listing photo that never shows as a broken image: no address, or one that
 * fails to load (an expired signed link, a stock photo the API cannot serve),
 * draws a neutral "No photo" plate the same size instead of alt text in a
 * grey box.
 */
export function ListingImage({
  src,
  alt,
  className,
  compact = false,
  onPreviewChange,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  /** The queue's 48px thumbnail: words only, no icon. */
  compact?: boolean;
  onPreviewChange?: (loaded: boolean) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span
        role={alt ? "img" : undefined}
        aria-label={alt ? `${alt}: no photo` : undefined}
        aria-hidden={alt ? undefined : true}
        data-testid="listing-image-placeholder"
        className={cn(
          "border-outline bg-muted text-text-muted flex flex-col items-center justify-center gap-1 border",
          className,
        )}
      >
        {compact ? null : <ImageOff aria-hidden className="size-5" />}
        <span className={compact ? "text-[0.625rem]" : "text-caption"}>No photo</span>
      </span>
    );
  }
  return (
    // Signed, short-lived file URLs: next/image would proxy and cache them.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={className}
      onLoad={() => onPreviewChange?.(true)}
      onError={() => {
        setFailed(src);
        onPreviewChange?.(false);
      }}
    />
  );
}
