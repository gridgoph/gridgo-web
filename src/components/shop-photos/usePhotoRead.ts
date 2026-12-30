"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "@/lib/api/client";

function isAccessRefusal(error: unknown) {
  return (
    isApiError(error) &&
    [401, 403, 404].includes(error.status) &&
    error.code !== "file_not_found" &&
    error.code !== "shop_photo_not_found"
  );
}

/** Scope the read and any subsequent upload/write to this mounted, gated screen. */
export function usePhotoRead<T>(read: (signal: AbortSignal) => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failure, setFailure] = useState("");
  const [accessDenied, setAccessDenied] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    controller.current?.abort();
    setData(undefined);
    setFailure("");
    setAccessDenied(false);
    controller.current = new AbortController();
    const { signal } = controller.current;
    read(signal).then(
      (result) => {
        if (!signal.aborted) setData(result);
      },
      (error) => {
        if (signal.aborted) return;
        if (isAccessRefusal(error)) setAccessDenied(true);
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
    if (!isAccessRefusal(error)) return false;
    controller.current?.abort();
    setData(undefined);
    setAccessDenied(true);
    setFailure("Check your access, then try again.");
    return true;
  }
  return {
    data,
    setData,
    failure,
    accessDenied,
    reload,
    refused,
    signal: controller.current?.signal,
  };
}
