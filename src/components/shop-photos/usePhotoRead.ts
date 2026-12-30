"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "@/lib/api/client";

/** Scope the read and any subsequent upload/write to this mounted, gated screen. */
export function usePhotoRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failure, setFailure] = useState("");
  const controller = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    controller.current?.abort();
    setData(undefined);
    setFailure("");
    controller.current = new AbortController();
    const { signal } = controller.current;
    read(signal).then(
      (result) => {
        if (!signal.aborted) setData(result);
      },
      (error) => {
        if (signal.aborted) return;
        setFailure(
          isApiError(error) && error.code === "shop_not_found"
            ? "Only storefront shops can add photos."
            : "Check your connection and access, then try again.",
        );
      },
    );
  }, [read]);
  useEffect(() => {
    reload();
    return () => controller.current?.abort();
  }, [reload]);

  function refused(error: unknown) {
    if (
      !isApiError(error) ||
      ![401, 403, 404].includes(error.status) ||
      error.code === "file_not_found" ||
      error.code === "shop_photo_not_found"
    )
      return false;
    controller.current?.abort();
    setData(undefined);
    setFailure("Check your access, then try again.");
    return true;
  }
  return { data, setData, failure, reload, refused, signal: controller.current?.signal };
}
