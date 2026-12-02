/**
 * Shop map visibility (gridgo-web#381, contract
 * `gridgo-api/docs/SHOP_MAP_VISIBILITY_API.md`). Operations and Super Admin
 * choose, per shop, whether Clients, Other shops and Riders find it on the
 * map and in lists. Hidden means off the map for that role only: orders
 * already placed carry on, staff can still assign it, and a rider on an
 * accepted job still sees that job's pickup. Every shop starts shown.
 *
 * Pure rules only; the screens are `ShopMapVisibilityCard` and the Map column
 * of the Shop hours list.
 */

import { isApiError } from "@/lib/api/client";
import type {
  ShopMapAudience,
  ShopMapVisibility,
  ShopMapVisibilityChange,
} from "@/lib/api/types";

export const SHOP_MAP_REASON_MAX = 2000;

export type AudienceRow = {
  key: ShopMapAudience;
  label: string;
  /** What "hidden" means for this role, in one line. */
  hidden: string;
};

/** The three switches, in the order the team asked for them. */
export const SHOP_MAP_AUDIENCES: readonly AudienceRow[] = [
  {
    key: "clients",
    label: "Clients",
    hidden: "Clients cannot find or pick this shop on the map or in lists.",
  },
  {
    key: "shops",
    label: "Other shops",
    hidden: "Other shops do not see it on their map or in shop lists.",
  },
  {
    key: "riders",
    label: "Riders",
    hidden: "Riders do not see it on their map until they accept one of its jobs.",
  },
];

const LABEL: Record<ShopMapAudience, string> = {
  clients: "Clients",
  shops: "Other shops",
  riders: "Riders",
};

/** The one line under "Visible to" that says what hiding does and does not do. */
export const HIDDEN_MEANS =
  "Hidden takes the shop off the map and lists for that role only. Orders already placed carry on, the team can still assign it work, and a rider on an accepted job always sees the pickup.";

function joinLabels(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

export function hiddenAudiences(visibility: ShopMapVisibility): ShopMapAudience[] {
  return SHOP_MAP_AUDIENCES.map((row) => row.key).filter((key) => !visibility[key]);
}

/** 0 shown to every role, 1 hidden from some, 2 hidden from all. Sorts and filters the list. */
export type VisibilityLevel = 0 | 1 | 2;

export function visibilityLevel(visibility: ShopMapVisibility): VisibilityLevel {
  const hidden = hiddenAudiences(visibility).length;
  if (hidden === 0) return 0;
  return hidden === SHOP_MAP_AUDIENCES.length ? 2 : 1;
}

export const VISIBILITY_LEVEL_LABEL: Record<VisibilityLevel, string> = {
  0: "Shown to all",
  1: "Partly hidden",
  2: "Hidden from all",
};

/** "Shown to all", "Hidden from Clients", "Hidden from Clients and Riders", "Hidden from all". */
export function visibilitySummary(visibility: ShopMapVisibility): string {
  const hidden = hiddenAudiences(visibility);
  if (!hidden.length) return VISIBILITY_LEVEL_LABEL[0];
  if (hidden.length === SHOP_MAP_AUDIENCES.length) return VISIBILITY_LEVEL_LABEL[2];
  return `Hidden from ${joinLabels(hidden.map((key) => LABEL[key]))}`;
}

/** What one logged change did: "Hid from Clients", "Showed to Riders; hid from Other shops". */
export function changeSummary(change: Pick<ShopMapVisibilityChange, "before" | "after">): string {
  const keys = SHOP_MAP_AUDIENCES.map((row) => row.key).filter(
    (key) => change.before?.[key] !== change.after?.[key],
  );
  const hid = keys.filter((key) => !change.after[key]).map((key) => LABEL[key]);
  const showed = keys.filter((key) => change.after[key]).map((key) => LABEL[key]);
  const parts = [
    showed.length ? `Showed to ${joinLabels(showed)}` : null,
    hid.length ? `${showed.length ? "hid" : "Hid"} from ${joinLabels(hid)}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join("; ") : "No change";
}

/** Who made a change, as the history shows it. */
export function changeActor(change: Pick<ShopMapVisibilityChange, "actorName" | "actorRole">): string {
  const role =
    change.actorRole === "super_admin"
      ? "Super Admin"
      : change.actorRole === "ops_admin"
        ? "Operations"
        : null;
  const name = change.actorName?.trim();
  if (name && role) return `${name} (${role})`;
  return name || role || "GRIDGO Team";
}

/** The PATCH body for one switch: only that switch, the version and an optional reason. */
export function visibilityPatch(
  current: ShopMapVisibility,
  audience: ShopMapAudience,
  shown: boolean,
  reason: string,
): { expectedVersion: number; reason?: string } & Partial<Record<ShopMapAudience, boolean>> {
  const trimmed = reason.trim();
  return {
    expectedVersion: current.version,
    [audience]: shown,
    ...(trimmed ? { reason: trimmed } : {}),
  };
}

export function audienceLabel(audience: ShopMapAudience): string {
  return LABEL[audience];
}

/** Plain recovery copy for the visibility routes. */
export function shopMapVisibilityError(err: unknown, fallback: string): string {
  if (isApiError(err)) {
    switch (err.code) {
      case "shop_map_visibility_stale":
        return "Someone else changed this shop's visibility first. It has been reloaded; check it and try again.";
      case "invalid_shop_map_visibility":
        return "That change was not accepted. Keep the reason to 2,000 characters and try again.";
      case "supplier_profile_not_found":
        return "GRIDGO has no shop details for this account.";
      case "test_operations_forbidden":
      case "forbidden":
        return "Your account cannot change who sees this shop.";
    }
    if (err.status === 404) return "This connection to GRIDGO does not have shop visibility yet.";
  }
  return fallback;
}

/** An API without the visibility routes answers 404 with no shop code. */
export function shopMapVisibilityMissing(err: unknown): boolean {
  return isApiError(err) && err.status === 404 && err.code !== "supplier_profile_not_found";
}
