"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import type { ShopSetupStep } from "@/lib/api/types";
import { useSetupScope } from "./useSetupScope";

/** Only a save opened from Today should leave the editor. Today reads fresh progress. */
export function useSetupReturn(step: ShopSetupStep) {
  const router = useRouter();
  const { key, shopId, blocked } = useSetupScope(true);
  const current = useRef<string | null>(null);
  useLayoutEffect(() => {
    current.current = key;
    return () => {
      current.current = null;
    };
  }, [key]);
  return () => {
    if (
      shopId &&
      !blocked &&
      current.current === key &&
      new URLSearchParams(window.location.search).get("setup") === step
    ) {
      router.replace("/supplier/dashboard");
    }
  };
}
