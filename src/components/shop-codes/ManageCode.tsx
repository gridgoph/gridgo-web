"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { changeShopCode } from "@/lib/api/shop-codes";
import { isApiError } from "@/lib/api/client";
import type { ShopCodeChanges, StaffShopCode } from "@/lib/api/types";
import { SignDownloads, signLabels } from "./SignDownloads";

type Props = {
  code: StaffShopCode;
  shops: StaffShopCode[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (updated: StaffShopCode) => void;
  onReload: () => void;
};

export function ManageCode({ code, shops, canEdit, onClose, onSaved, onReload }: Props) {
  const [paused, setPaused] = useState(code.paused);
  const [target, setTarget] = useState(code.targetShopId ?? "");
  const [sign, setSign] = useState(code.signStatus);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");

  const changes: ShopCodeChanges = {};
  if (paused !== code.paused) changes.paused = paused;
  if (target && target !== code.targetShopId) changes.targetShopId = target;
  if (sign !== code.signStatus) changes.signStatus = sign;
  const ready =
    canEdit &&
    !stale &&
    !busy &&
    Boolean(reason.trim()) &&
    Object.keys(changes).length > 0;

  async function save() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await changeShopCode(code, changes, reason));
    } catch (err) {
      if (isApiError(err) && err.kind === "conflict") {
        setStale(true);
        setError(
          "Someone changed this code. Reload and review the latest details before saving.",
        );
      } else {
        setError(
          isApiError(err) && err.code === "invalid_shop_code_target"
            ? "Choose an active, approved shop for the destination."
            : isApiError(err) && err.kind === "validation"
              ? "Check the sign status, destination shop and reason, then try again."
              : "Could not save changes. Check your access and try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          if (stale) onReload();
          else onClose();
        }
      }}
    >
      <DialogContent
        className="max-h-[90dvh] grid-cols-1 overflow-y-auto [overflow-wrap:anywhere] sm:max-w-md"
        showCloseButton={!busy}
      >
        <DialogTitle className="pr-10 [overflow-wrap:anywhere]">
          {code.shopName} · {code.code}
        </DialogTitle>
        <DialogDescription>
          {code.paused ? "Paused" : "Active"} · {signLabels[code.signStatus]} · Points to{" "}
          {code.targetShopName || "Print shop"}
        </DialogDescription>
        <SignDownloads code={code.code} />
        {canEdit && (
          <form
            className="grid min-w-0 grid-cols-1 gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset className="grid min-w-0 grid-cols-1 gap-3" disabled={busy || stale}>
              <label className="flex min-h-11 items-center justify-between pr-3">
                Pause code
                <Switch
                  className="gg-sign-pause"
                  aria-label="Pause code"
                  checked={paused}
                  onCheckedChange={setPaused}
                  disabled={busy || stale}
                />
              </label>
              <label className="grid min-w-0 grid-cols-1 gap-1">
                Point code to
                <select
                  className="border-outline bg-surface min-h-11 min-w-0 w-full rounded-field border px-3"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                >
                  {!shops.some((shop) => shop.shopId === code.targetShopId) && (
                    <option value={code.targetShopId ?? ""}>
                      {code.targetShopName || "Unavailable shop"}
                    </option>
                  )}
                  {shops.map((shop) => (
                    <option key={shop.shopId} value={shop.shopId}>
                      {shop.shopName} · {shop.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Sign status
                <select
                  className="border-outline bg-surface min-h-11 rounded-field border px-3"
                  value={sign}
                  onChange={(event) =>
                    setSign(event.target.value as StaffShopCode["signStatus"])
                  }
                >
                  {Object.entries(signLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Reason for the audit log
                <Textarea
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  required
                />
              </label>
            </fieldset>
            {error && (
              <p role="alert" className="text-error m-0">
                {error}
              </p>
            )}
            {stale ? (
              <Button type="button" onClick={onReload}>
                Reload codes
              </Button>
            ) : (
              <Button type="submit" disabled={!ready} variant="primary">
                {busy ? "Saving…" : "Save changes"}
              </Button>
            )}
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
