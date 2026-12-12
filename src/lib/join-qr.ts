/**
 * The shop's rotating join QR (gridgo-api docs/SHOP_TEAM_API.md, "Role QR
 * joins"). An Owner or Manager shows it on the shop's screen; a new teammate
 * scans it with their own phone and joins straight away with the role the code
 * was issued for.
 *
 * GRIDGO decides how long a code lives (`refreshSeconds`, the Super Admin
 * setting `shopTeamJoinQrRefreshSeconds`, 15–300 s). The screen counts down and
 * asks GRIDGO for a new code when the shown one runs out; nothing here
 * hard-codes the length. An older GRIDGO answers without `refreshSeconds`: its
 * QR is the 24-hour invite, which does not rotate.
 *
 * Pure, so the timing is tested without React.
 */

import type { ShopCapabilities } from "@/lib/shop-team";

export type JoinQrRole = "staff" | "manager";

/**
 * Who may show which code. The API's rule: only an Owner issues Manager
 * codes; a Manager issues Staff codes only; Staff issue none.
 */
export function joinQrRoles(
  can: Pick<ShopCapabilities, "manageTeam" | "ownerSettings">,
): JoinQrRole[] {
  if (!can.manageTeam) return [];
  return can.ownerSettings ? ["staff", "manager"] : ["staff"];
}

export const JOIN_QR_ROLE_LABEL: Record<JoinQrRole, string> = {
  staff: "Staff",
  manager: "Manager",
};

/** What each role's code lets the person do once they join. */
export const JOIN_QR_ROLE_LINE: Record<JoinQrRole, string> = {
  staff: "Takes and makes jobs. Never sees Money.",
  manager: "Also changes prices, hours and Staff. Never sees Money.",
};

/** The API's bounds for `shopTeamJoinQrRefreshSeconds`. */
const MIN_REFRESH = 15;
const MAX_REFRESH = 300;

/**
 * Ask for the next code this long before the shown one runs out, so a phone
 * scanning in the last second is not refused. GRIDGO's deadline is exclusive.
 */
export const RENEW_LEAD_MS = 1500;

/**
 * Give up on a request for a code after this long. A shop PC on poor Wi-Fi
 * can wait forever on a request that will never answer; the screen says so
 * and offers to try again instead of showing a code that no longer works.
 */
export const ISSUE_TIMEOUT_MS = 10_000;

/** One quiet retry after this pause before the screen shows the failure. */
export const RETRY_DELAY_MS = 2_000;

/** `refreshSeconds` when GRIDGO sent a usable one, else null (older GRIDGO). */
export function readRefreshSeconds(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_REFRESH &&
    value <= MAX_REFRESH
    ? value
    : null;
}

export type JoinQrTiming = {
  /** True when GRIDGO rotates this code; false for the older 24-hour QR. */
  rotating: boolean;
  refreshSeconds: number | null;
  /** When the shown code stops working, on this device's clock (ms). */
  deadline: number;
  /** When to ask for the next code (ms); null when the code does not rotate. */
  renewAt: number | null;
};

/**
 * When the code just issued runs out. A rotating code is timed from when it
 * arrived plus `refreshSeconds`, never from `expiresAt`, so a device clock that
 * is a few minutes off still shows the full minute. It is cut short only when
 * `expiresAt` says the code already has less time than that.
 */
export function joinQrTiming(
  issued: { refreshSeconds?: unknown; invite: { expiresAt: string; createdAt?: string } },
  receivedAt: number,
): JoinQrTiming {
  const refreshSeconds = readRefreshSeconds(issued.refreshSeconds);
  const expiresAt = Date.parse(issued.invite.expiresAt);
  if (refreshSeconds == null) {
    return {
      rotating: false,
      refreshSeconds: null,
      deadline: Number.isFinite(expiresAt) ? expiresAt : receivedAt,
      renewAt: null,
    };
  }
  let lifetime = refreshSeconds * 1000;
  const createdAt = Date.parse(issued.invite.createdAt ?? "");
  if (Number.isFinite(expiresAt) && Number.isFinite(createdAt) && expiresAt > createdAt) {
    lifetime = Math.min(lifetime, expiresAt - createdAt);
  }
  const deadline = receivedAt + lifetime;
  return {
    rotating: true,
    refreshSeconds,
    deadline,
    renewAt: Math.max(receivedAt, deadline - RENEW_LEAD_MS),
  };
}

/**
 * True when a rotating code has reached its deadline: it no longer works and
 * must not stay on screen, whatever state the renewal is in. The older
 * 24-hour QR is never stale here; it shows its own "ran out" state.
 */
export function joinQrStale(timing: JoinQrTiming | null, now: number): boolean {
  return Boolean(timing?.rotating && now >= timing.deadline);
}

/** Whole seconds left on the shown code, never below zero. */
export function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** "0:42", "1:05": the countdown under the code. */
export function countdownLabel(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** "every minute", "every 30 seconds", "every 2 minutes", "every 90 seconds". */
export function refreshEveryLine(refreshSeconds: number): string {
  if (refreshSeconds === 60) return "every minute";
  if (refreshSeconds % 60 === 0) return `every ${refreshSeconds / 60} minutes`;
  return `every ${refreshSeconds} seconds`;
}
