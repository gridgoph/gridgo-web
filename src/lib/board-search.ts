"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** The page where "Find a job" filters the tickets on screen as the shop types. */
export const BOARD_PATH = "/supplier/board";

/**
 * The Board's address for a search: every other parameter (the Board/Table
 * view) is kept, and an empty search drops `q`.
 */
export function boardSearchHref(search: string, query: string): string {
  const params = new URLSearchParams(search);
  if (query.trim()) params.set("q", query);
  else params.delete("q");
  const next = params.toString();
  return next ? `${BOARD_PATH}?${next}` : BOARD_PATH;
}

/**
 * A search box whose words live in the address. What the shop types shows at
 * once; the address follows. The box takes the address's words when they
 * change from elsewhere (Clear search, back and forward, arriving on the
 * page), but never while the shop is typing in it, so a navigation still in
 * flight cannot undo a keystroke.
 */
export function useAddressSearch(
  addressQuery: string,
  write: (query: string) => void,
): {
  value: string;
  change: (query: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
} {
  const [value, setValue] = useState(addressQuery);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof document !== "undefined" && document.activeElement === inputRef.current)
      return;
    setValue(addressQuery);
  }, [addressQuery]);

  return {
    value,
    inputRef,
    change: (query: string) => {
      setValue(query);
      write(query);
    },
  };
}
