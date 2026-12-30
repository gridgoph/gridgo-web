"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { getSignFile, type SignFile } from "@/lib/api/shop-codes";
import { saveBlob } from "@/lib/file-save";
import type { SignStatus } from "@/lib/api/types";

export const signLabels: Record<SignStatus, string> = {
  not_ordered: "Not ordered",
  requested: "Requested",
  printing: "Printing",
  installed: "Installed",
};

/** A private file must never finish saving under the next person's session. */
export function SignDownloads({ code, shopId }: { code?: string; shopId?: string }) {
  const current = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => current.current?.abort(), []);

  async function download(file: SignFile) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      const blob = await getSignFile(file, controller.signal);
      controller.signal.throwIfAborted();
      const name =
        file.scope === "all" ? "GRIDGO-signs.pdf" : `GRIDGO-${file.code}.${file.format}`;
      saveBlob(blob, name);
    } catch {
      setFailed(true);
    } finally {
      current.current = null;
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2" aria-busy={busy}>
      {code ? (
        (["pdf", "svg"] as const).map((format) => (
          <Button
            key={format}
            disabled={busy}
            onClick={() =>
              void download(
                shopId
                  ? { scope: "owner", shopId, code, format }
                  : { scope: "staff", code, format },
              )
            }
          >
            Download {format.toUpperCase()}
          </Button>
        ))
      ) : (
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void download({ scope: "all" })}
        >
          {busy ? "Downloading…" : "Download all signs"}
        </Button>
      )}
      {failed && (
        <p className="text-error text-body m-0 basis-full" role="alert">
          Download failed. Try again.
        </p>
      )}
    </div>
  );
}
