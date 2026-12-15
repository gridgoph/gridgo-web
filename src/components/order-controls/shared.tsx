"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isApiError } from "@/lib/api/client";
import type { InvalidateResource } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";

export type Tree = "admin" | "ops";
export const linkStyle =
  "inline-flex min-h-11 items-center underline underline-offset-4 [overflow-wrap:anywhere]";

export function Choice<T extends string>({
  label,
  value,
  options,
  change,
  disabled,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  change: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(v) => {
        if (v && Object.hasOwn(options, v)) change(v as T);
      }}
    >
      <SelectTrigger className="min-h-11 max-w-full" aria-label={label}>
        <SelectValue>{options[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {(Object.keys(options) as T[]).map((key) => (
            <SelectItem value={key} key={key}>
              {options[key]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

// Bind each response to its filter and review-data scope. A later read or
// scope change must never show a previous page under the new controls.
export function useDesk<T>(
  read: () => Promise<T>,
  resources: InvalidateResource[] | ((data?: T) => InvalidateResource[]),
) {
  const [result, setResult] = useState<{
    read: typeof read;
    data?: T;
    error?: unknown;
  }>();
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const turn = ++generation.current;
    try {
      const data = await read();
      if (turn === generation.current) setResult({ read, data });
    } catch (error) {
      if (turn === generation.current) setResult({ read, error });
    }
  }, [read]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const current = result?.read === read ? result : undefined;
  useLiveReload(
    typeof resources === "function" ? resources(current?.data) : resources,
    reload,
  );
  const unavailable = isApiError(current?.error) && current.error.status === 404;
  const retry = (
    <Button variant="secondary" onClick={() => void reload()}>
      Refresh
    </Button>
  );
  const fallback = !current ? (
    <LoadingBlock />
  ) : unavailable ? (
    <EmptyState
      title="Currently unavailable"
      body="This view is turned off or unavailable on this server."
      action={retry}
    />
  ) : (
    <ErrorState
      body={opsErrorMessage(current.error, "Could not load these records. Try again.")}
      action={retry}
    />
  );
  return { data: current?.data, reload, fallback, unavailable };
}

export function useSave(messages?: Record<string, string>) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (write: () => Promise<void>, conflict: () => void) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await write();
    } catch (err) {
      if (isApiError(err) && messages && Object.hasOwn(messages, err.code)) {
        setError(messages[err.code]);
        if (err.status === 409) conflict();
      } else if (isApiError(err) && [404, 409].includes(err.status)) {
        setError(
          "The record changed or is unavailable. Review the latest version before trying again.",
        );
        conflict();
      } else {
        setError(
          opsErrorMessage(
            err,
            "Could not save. Check the latest record before trying again.",
          ),
        );
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return {
    busy,
    save,
    setError,
    alert: error ? (
      <p className="text-body text-error" role="alert">
        {error}
      </p>
    ) : null,
  };
}
