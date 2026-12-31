"use client";

import { Suspense, type Ref } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { navigationHeld } from "@/lib/leave-guard";
import { BOARD_PATH, boardSearchHref, useAddressSearch } from "@/lib/board-search";

/**
 * "Find a job" in the shop's header (gridgoph/gridgo-web#327). On the Board it
 * filters the tickets as the shop types, through the Board's `?q=`; anywhere
 * else Enter opens All jobs filtered to what was typed (order reference,
 * title, size or material). Tablet and up only: on a phone the header has no
 * room, and the Board and All jobs each have their own search.
 */
export function HeaderJobSearch() {
  return (
    <Suspense
      fallback={
        <SearchField value="" onChange={() => undefined} onSubmit={() => undefined} />
      }
    >
      <HeaderJobSearchInner />
    </Suspense>
  );
}

function HeaderJobSearchInner() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const onBoard = pathname === BOARD_PATH;
  const urlQuery = onBoard ? (params?.get("q") ?? "") : "";
  const {
    value: query,
    change,
    inputRef,
  } = useAddressSearch(urlQuery, (next) => {
    if (onBoard)
      router.replace(boardSearchHref(params?.toString() ?? "", next), { scroll: false });
  });

  const submit = () => {
    if (onBoard) return;
    const q = query.trim();
    const href = q ? `/supplier/jobs?q=${encodeURIComponent(q)}` : "/supplier/jobs";
    if (!navigationHeld(href)) router.push(href);
  };

  return (
    <SearchField value={query} onChange={change} onSubmit={submit} inputRef={inputRef} />
  );
}

function SearchField({
  value,
  onChange,
  onSubmit,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <form
      role="search"
      className="relative hidden md:block"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Search
        className="text-text-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Find a job"
        aria-label="Find a job"
        className="bg-surface border-outline h-11 w-52 rounded-pill pr-4 pl-10 lg:w-64"
      />
    </form>
  );
}
