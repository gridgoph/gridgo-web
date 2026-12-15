"use client";

import { useEffect, useState } from "react";
import { getFileDownloadUrl } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export function OrganizationLogo({
  name,
  fileId,
  review = false,
  onLoaded,
  resolve = getFileDownloadUrl,
}: {
  name: string;
  fileId?: string | null;
  review?: boolean;
  onLoaded?: (dimensions: string) => void;
  resolve?: (id: string) => Promise<string>;
}) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    if (fileId)
      void resolve(fileId).then(
        (link) => {
          if (current) setUrl(link);
        },
        () => {
          if (current) setFailed(true);
        },
      );
    return () => {
      current = false;
    };
  }, [fileId, resolve]);
  const initials = name
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-organization-tile text-action-yellow font-bold",
        review ? "size-16 text-xl" : "size-13 text-lg",
      )}
    >
      {url && !failed ? (
        // Signed private URL, fetched directly without the public image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={review ? "Submitted logo" : name + " logo"}
          className="size-full object-contain"
          referrerPolicy="no-referrer"
          src={url}
          onError={() => setFailed(true)}
          onLoad={({ currentTarget: image }) =>
            onLoaded?.(image.naturalWidth + " × " + image.naturalHeight)
          }
        />
      ) : review ? (
        <span className="text-xs text-center">{failed ? "Unavailable" : "Loading…"}</span>
      ) : (
        <span aria-hidden>{initials}</span>
      )}
    </div>
  );
}
