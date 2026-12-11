"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The page where "Find a job" filters the tickets on screen as the shop types. */
export const BOARD_PATH = "/supplier/board";

/** What a job's full page carries in its address when it was opened from the Board. */
export const FROM_BOARD = "from=board";

const JOB_PAGE = /^\/supplier\/jobs\/[^/]+$/;

/**
 * The path the shell's rail and breadcrumb read for a page. A job's full page
 * opened from the Board (`?from=board`) stays under the Board, so the rail
 * keeps Board marked and the breadcrumb leads back there; every other page,
 * and a job page reached any other way, reads its own path (All jobs).
 */
export function shellNavPath(pathname: string, search: string): string {
  if (!JOB_PAGE.test(pathname)) return pathname;
  return new URLSearchParams(search).get("from") === "board" ? BOARD_PATH : pathname;
}

/**
 * `shellNavPath` for the page on screen. The address is read after the
 * navigation commits (the router writes it then), before paint, so the rail
 * never shows the wrong page marked; `useSearchParams` would make every page
 * under the shell wait on a Suspense boundary.
 */
export function useShellNavPath(pathname: string): string {
  const [search, setSearch] = useState("");
  useLayoutEffect(() => {
    setSearch(window.location.search);
  }, [pathname]);
  return shellNavPath(pathname, search);
}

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
