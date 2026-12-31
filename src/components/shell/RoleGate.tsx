"use client";

import Link from "next/link";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { legalGateAllows } from "@/lib/supplier-legal";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { AccountStandingNotice } from "@/components/auth/AccountStandingNotice";
import { AccountStatusNotice } from "@/components/auth/AccountStatusNotice";
import {
  PortalAccessDenied,
  PortalAccessUnavailable,
} from "@/components/auth/PortalAccessState";
import { useShopDevice } from "@/components/shop-device/useShopDevice";
import { DesignPreview } from "@/lib/auth/design-preview";
import { AppShell } from "@/components/shell/AppShell";
import { accountHold, type AccountHold } from "@/lib/accountHold";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import {
  getPortalRoleProjection,
  isApiError,
  onForbidden,
  setTestOperationsSession,
} from "@/lib/api/client";
import type { PortalRole, ShopSummary } from "@/lib/api/types";
import {
  ShopPendingNotice,
  ShopRemovedNotice,
} from "@/components/shop-team/ShopAccessNotices";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { portalRolesFromMemberships } from "@/lib/auth/portal-access";
import { homeForRole } from "@/lib/routes";
import { withdrawnStanding, type WithdrawnStanding } from "@/lib/auth/account-standing";
import { useAuth } from "@/lib/auth/AuthProvider";
import { roleLabel } from "@/lib/routes";

type Props = {
  allow: PortalRole;
  children: ReactNode;
};

type ProjectionStatus =
  | "idle"
  | "checking"
  | "allowed"
  | "held"
  | "withdrawn"
  | "denied"
  | "unavailable"
  // Shop teams (gridgo-api docs/SHOP_TEAM_API.md): joined but not approved,
  // or removed by an Owner or Operations.
  | "shop_pending"
  | "shop_removed";

/** Where a removed shop login lands once its session has ended. */
export const SHOP_REMOVED_LOGIN = "/login?left=shop";

/** API refusals that mean GRIDGO suspended or removed the whole account. */
const ACCOUNT_HOLD_CODES = new Set(["account_suspended", "account_removed"]);

const MAX_UNAUTHORIZED_REFRESHES = 1;
const MAX_TRANSIENT_RETRIES = 1;
/** A burst of refused reads (the page and the rail together) costs one re-check. */
const FORBIDDEN_RECHECK_GAP_MS = 5_000;

function isTransientProjectionError(error: unknown): boolean {
  if (!isApiError(error)) return true;
  return error.kind === "server" || error.kind === "unknown";
}

/**
 * Each role tree authorizes from its fixed Postgres-backed API projection.
 * Clerk claims, legacy `user.role`, and the membership list used for landing
 * never make this decision.
 *
 * The projection is re-checked on every in-tree navigation so suspension or
 * demotion takes effect without a reload, but after the first allowed result
 * the current tree keeps rendering while that revalidation is in flight;
 * access is removed only on a settled denial. A 401 gets one fresh-token
 * retry, and effect cleanup prevents an older overlapping check from changing
 * the latest authorization state.
 *
 * A suspended or rejected shop still holds its supplier membership, so the
 * projection allows it, but every supplier endpoint answers 403. Its approval
 * case therefore closes the workspace here: the notice replaces `AppShell`,
 * which unmounts the live stream, the rail counts and every page read
 * (gridgoph/gridgo-web#77). A 403 from any supplier endpoint re-checks the
 * projection, so a suspension that lands mid-session closes it too.
 *
 * An account hold (Super Admin suspended or removed the person, separate from
 * accreditation) closes work in every role tree. A supplier keeps its own legal
 * and privacy pages, without the work shell, after its membership is verified. `/auth/me` carries it at load, and
 * each projection carries it again, so a hold that lands mid-session shows on
 * the next navigation, or at once when any endpoint answers
 * `403 account_suspended` / `account_removed`.
 *
 * A test operations login (`testOperations` on the Operations projection) gets
 * a fenced workspace: test data only, and only the pages a test order needs.
 */
export function RoleGate({ allow, children }: Props) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [projectionStatus, setProjectionStatus] = useState<ProjectionStatus>("idle");
  const [standing, setStanding] = useState<WithdrawnStanding | null>(null);
  const [projectionHold, setProjectionHold] = useState<AccountHold | null>(null);
  const [testOperations, setTestOperations] = useState(false);
  const [shop, setShop] = useState<ShopSummary | null>(null);
  const device = useShopDevice();
  const accountId = auth.user?.id;
  const [preview, setPreview] = useState<{ accountId: string; role: PortalRole } | null>(null);
  const [previewCheck, setPreviewCheck] = useState<"verified" | "retrying" | "uncertain">("verified");
  const [leavingPreview, setLeavingPreview] = useState(false);
  const [leaveResetKey, setLeaveResetKey] = useState(0);
  const previewRef = useRef<{ accountId: string; role: PortalRole } | null>(null);
  previewRef.current = preview;
  const lastFocusedRef = useRef<{ accountId: string; element: HTMLElement } | null>(null);
  const hadTransientRecheckRef = useRef(false);
  const checkInFlightRef = useRef(false);
  const checkAgainRef = useRef<HTMLButtonElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const lastForbiddenRecheck = useRef(0);

  useEffect(() => {
    setPreviewCheck("verified");
    setLeavingPreview(false);
    hadTransientRecheckRef.current = false;
    lastFocusedRef.current = null;
  }, [accountId, allow]);

  useEffect(() => {
    if (leavingPreview && pathname === homeForRole(allow)) {
      setLeavingPreview(false);
    }
  }, [leavingPreview, pathname, allow]);

  useEffect(() => {
    if (auth.status === "signed_out") {
      router.replace("/login");
      return;
    }
    if (auth.status !== "mapped") return;
    if (leavingPreview && pathname !== homeForRole(allow)) return;

    let active = true;

    const checkProjection = async () => {
      checkInFlightRef.current = true;
      let unauthorizedRefreshes = 0;
      let transientRetries = 0;
      let refreshToken = false;
      const hadVerifiedPreview = Boolean(
        accountId &&
          previewRef.current?.accountId === accountId &&
          previewRef.current.role === allow,
      );
      setProjectionStatus((current) => (current === "allowed" ? current : "checking"));

      try {
        while (active) {
          try {
            const projection = refreshToken
              ? await getPortalRoleProjection(allow, { refreshToken: true })
              : await getPortalRoleProjection(allow);
            if (!active) return;
            // Set before the tree mounts, so its first reads already ask for
            // test data only.
            const testOps =
              allow === "ops_admin" &&
              (projection as { testOperations?: boolean }).testOperations === true;
            setTestOperationsSession(testOps);
            setTestOperations(testOps);
            const shopSummary =
              allow === "supplier"
                ? ((projection as { shop?: ShopSummary | null }).shop ?? null)
                : null;
            setShop(shopSummary);
            // A team sign-in can represent a different shop. Match the person,
            // never the shop id or the primary role on the landing response.
            // The shop team bootstrap returns an active shop in place of membership.
            const matchingRole = projection.membership?.role === allow ||
              (allow === "supplier" && !projection.membership && shopSummary?.status === "active");
            const nextPreview =
              accountId &&
              projection.user.id === accountId &&
              matchingRole &&
              projection.user.designPreview?.enabled === true &&
              !testOps &&
              !shopSummary?.worker
                ? { accountId, role: allow }
                : null;
            previewRef.current = nextPreview;
            setPreview(nextPreview);
            setPreviewCheck("verified");
            if (!nextPreview) {
              hadTransientRecheckRef.current = false;
              lastFocusedRef.current = null;
            } else if (hadTransientRecheckRef.current) {
              hadTransientRecheckRef.current = false;
              queueMicrotask(() => {
                const currentPreview = previewRef.current;
                const saved = lastFocusedRef.current;
                if (
                  accountId &&
                  currentPreview &&
                  saved &&
                  currentPreview.accountId === accountId &&
                  currentPreview.role === allow &&
                  saved.accountId === accountId &&
                  saved.element.isConnected &&
                  !saved.element.closest("[inert]") &&
                  document.activeElement !== saved.element
                ) {
                  saved.element.focus({ preventScroll: true });
                }
              });
            }
            if (shopSummary?.status === "pending") {
              setProjectionStatus("shop_pending");
              return;
            }
            if (shopSummary?.status === "removed") {
              setProjectionStatus("shop_removed");
              return;
            }
            const held = accountHold(projection.user);
            setProjectionHold(held);
            if (held) {
              setStanding(null);
              setProjectionStatus("held");
              return;
            }
            const withdrawn = withdrawnStanding(projection);
            setStanding(withdrawn);
            setProjectionStatus(withdrawn ? "withdrawn" : "allowed");
            return;
          } catch (error) {
            if (!active) return;
            // Keep the mounted workspace intact during the existing token retry.
            if (
              isApiError(error) &&
              error.kind === "unauthorized" &&
              unauthorizedRefreshes < MAX_UNAUTHORIZED_REFRESHES
            ) {
              unauthorizedRefreshes += 1;
              refreshToken = true;
              continue;
            }
            // On a transient recheck failure for the same verified principal and
            // role, mask unverified preview content and make one bounded retry
            // before waiting for refocus or an explicit retry.
            if (hadVerifiedPreview && isTransientProjectionError(error)) {
              hadTransientRecheckRef.current = true;
              if (!lastFocusedRef.current && accountId) {
                const activeEl = document.activeElement;
                if (
                  activeEl instanceof HTMLElement &&
                  activeEl !== document.body &&
                  !activeEl.closest("[data-rolegate-mask]")
                ) {
                  lastFocusedRef.current = { accountId, element: activeEl };
                }
              }
              if (transientRetries < MAX_TRANSIENT_RETRIES) {
                transientRetries += 1;
                setPreviewCheck("retrying");
                continue;
              }
              setPreviewCheck("uncertain");
              setProjectionStatus((current) =>
                current === "allowed" ? current : "unavailable",
              );
              return;
            }
            previewRef.current = null;
            setPreview(null);
            setPreviewCheck("verified");
            hadTransientRecheckRef.current = false;
            lastFocusedRef.current = null;
            if (isApiError(error) && error.code === "shop_access_removed") {
              setProjectionStatus("shop_removed");
              return;
            }
            if (isApiError(error) && error.code === "shop_approval_pending") {
              setProjectionStatus("shop_pending");
              return;
            }
            if (isApiError(error) && error.kind === "forbidden") {
              setProjectionStatus("denied");
              return;
            }
            setProjectionStatus((current) =>
              current === "allowed" ? current : "unavailable",
            );
            return;
          }
        }
      } finally {
        if (active) checkInFlightRef.current = false;
      }
    };

    void checkProjection();
    return () => {
      active = false;
      checkInFlightRef.current = false;
    };
  }, [accountId, allow, attempt, auth.status, auth.revision, leavingPreview, pathname, router]);

  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "visible") setAttempt((n) => n + 1);
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (previewCheck !== "uncertain") return;
    const retryOnReturn = () => {
      if (document.visibilityState === "visible" && !checkInFlightRef.current) {
        setAttempt((n) => n + 1);
      }
    };
    window.addEventListener("focus", retryOnReturn);
    window.addEventListener("online", retryOnReturn);
    return () => {
      window.removeEventListener("focus", retryOnReturn);
      window.removeEventListener("online", retryOnReturn);
    };
  }, [previewCheck]);

  // Leaving this tree ends its test operations scope.
  useEffect(() => () => setTestOperationsSession(false), []);

  // Listen before the newly mounted desk can begin its first private read.
  useLayoutEffect(() => {
    if (projectionStatus !== "allowed") return;
    return onForbidden((error) => {
      if (error.status === 404 && error.code === "not_found") {
        // Remove sensitive previews before the role fetch, also when it fails.
        previewRef.current = null;
        setPreview(null);
        setPreviewCheck("verified");
        lastFocusedRef.current = null;
        setAttempt((current) => current + 1);
        return;
      }
      // Any role re-checks on an account hold; only a shop re-checks on a
      // plain 403, because only its accreditation can withdraw it mid-session.
      if (allow !== "supplier" && !ACCOUNT_HOLD_CODES.has(error.code)) return;
      const now = Date.now();
      if (now - lastForbiddenRecheck.current < FORBIDDEN_RECHECK_GAP_MS) return;
      lastForbiddenRecheck.current = now;
      setAttempt((current) => current + 1);
    });
  }, [allow, projectionStatus]);

  const recheck = useCallback(() => setAttempt((current) => current + 1), []);
  const leavePreview = useCallback(() => {
    const home = homeForRole(allow);
    previewRef.current = null;
    setPreview(null);
    setPreviewCheck("verified");
    lastFocusedRef.current = null;
    if (pathname === home) {
      setLeaveResetKey((n) => n + 1);
      return;
    }
    setLeavingPreview(true);
    router.replace(home);
  }, [allow, pathname, router]);

  const previewRole =
    auth.status === "mapped" &&
    projectionStatus === "allowed" &&
    auth.user &&
    preview?.accountId === auth.user.id &&
    preview.role === allow &&
    !device.shared &&
    !device.preparing &&
    !device.worker
      ? allow
      : null;
  const previewMasked = Boolean(previewRole && previewCheck !== "verified");

  // Track the last focused workspace control while unmasked so focus survives
  // natural blur during hidden tabs as well as immediate transient retries.
  useEffect(() => {
    if (previewMasked || !accountId) return;
    const rememberFocus = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target !== document.body &&
        !target.closest("[data-rolegate-mask]")
      ) {
        lastFocusedRef.current = { accountId, element: target };
      }
    };
    document.addEventListener("focusin", rememberFocus, true);
    return () => document.removeEventListener("focusin", rememberFocus, true);
  }, [previewMasked, accountId]);

  // Block and hide every other body layer (including open Base UI Dialog/Sheet
  // portals) while the preview access mask is active, and restore cleanly.
  useEffect(() => {
    if (!previewMasked) return;
    const restored: Array<{
      el: HTMLElement;
      hadInert: boolean;
      prevAriaHidden: string | null;
    }> = [];
    for (const child of Array.from(document.body.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (
        child.hasAttribute("data-rolegate-mask") ||
        child.querySelector("[data-rolegate-mask]")
      ) {
        continue;
      }
      restored.push({
        el: child,
        hadInert: Boolean(child.inert),
        prevAriaHidden: child.getAttribute("aria-hidden"),
      });
      child.inert = true;
      child.setAttribute("aria-hidden", "true");
    }
    return () => {
      for (const { el, hadInert, prevAriaHidden } of restored) {
        el.inert = hadInert;
        if (prevAriaHidden === null) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", prevAriaHidden);
      }
    };
  }, [previewMasked]);

  // Focus the primary recovery action when retry exhaustion opens the prompt.
  useEffect(() => {
    if (previewMasked && previewCheck === "uncertain") {
      checkAgainRef.current?.focus();
    }
  }, [previewMasked, previewCheck]);

  const restoreFocusTarget = useCallback((): HTMLElement | false => {
    const currentPreview = previewRef.current;
    const saved = lastFocusedRef.current;
    if (
      accountId &&
      currentPreview &&
      saved &&
      currentPreview.accountId === accountId &&
      currentPreview.role === allow &&
      saved.accountId === accountId &&
      saved.element.isConnected
    ) {
      return saved.element;
    }
    return false;
  }, [accountId, allow]);

  const restoreSavedFocus = useCallback(() => {
    const target = restoreFocusTarget();
    if (!target || target.closest("[inert]")) return;
    if (document.activeElement !== target) {
      target.focus({ preventScroll: true });
    }
  }, [restoreFocusTarget]);

  // A removed shop login ends its session (the API also closes its stream and
  // refuses every request). Someone with another GRIDGO workspace keeps that.
  const shopRemoved =
    allow === "supplier" &&
    (projectionStatus === "shop_removed" ||
      (auth.status === "unavailable" && auth.accessError === "shop_access_removed"));
  const otherRole = portalRolesFromMemberships(auth.memberships ?? []).find(
    (role) => role !== "supplier",
  );
  const endRemovedSession = shopRemoved && !otherRole;
  const { signOut } = auth;
  useEffect(() => {
    if (endRemovedSession) void signOut({ redirectUrl: SHOP_REMOVED_LOGIN });
  }, [endRemovedSession, signOut]);


  if (auth.status === "unmapped") {
    return (
      <PortalAccessDenied
        body="This signed-in identity is not connected to a GRIDGO portal account. Ask GRIDGO Operations to assign access, or use another account."
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (shopRemoved) {
    return (
      <ShopRemovedNotice
        onSignOut={() => void auth.signOut({ redirectUrl: SHOP_REMOVED_LOGIN })}
        otherWorkspace={
          otherRole ? { href: homeForRole(otherRole), label: roleLabel(otherRole) } : null
        }
      />
    );
  }

  if (auth.status === "unavailable") {
    return (
      <PortalAccessUnavailable
        onRetry={() => void auth.refresh()}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  const sessionHold =
    (projectionStatus === "held" ? projectionHold : null) ?? accountHold(auth.user);
  const selfService = allow === "supplier" && legalGateAllows(pathname);
  // Legal/privacy routes are permitted during a hold by LEGAL_API.md. Keep
  // the fixed membership proof, and never mount the work shell in this view.
  if (
    auth.status === "mapped" &&
    selfService &&
    ["allowed", "held", "withdrawn"].includes(projectionStatus) &&
    (sessionHold || standing)
  ) {
    return (
      <main id="main-content" className="min-h-dvh bg-canvas p-4 md:p-8">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <p className="text-body text-text-primary m-0">
            {sessionHold?.title ?? "Your shop's work access is unavailable."}
          </p>
          <nav aria-label="Account help" className="flex flex-wrap items-center gap-4">
            <Link
              href="/supplier/legal"
              className="text-body text-text-primary underline"
            >
              Legal documents
            </Link>
            <Link
              href="/supplier/privacy"
              className="text-body text-text-primary underline"
            >
              Your data
            </Link>
            <Button type="button" variant="outline" onClick={() => void auth.signOut()}>
              Sign out
            </Button>
          </nav>
          {children}
        </div>
      </main>
    );
  }
  if (auth.status === "mapped" && sessionHold && !selfService) {
    return (
      <AccountStatusNotice
        supplierSelfService={allow === "supplier"}
        title={sessionHold.title}
        reason={sessionHold.reason}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (projectionStatus === "shop_pending") {
    return (
      <ShopPendingNotice
        shopName={shop?.name}
        onCheckAgain={recheck}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (projectionStatus === "denied") {
    return (
      <PortalAccessDenied
        title={`This account cannot open ${roleLabel(allow)}`}
        body={`This signed-in identity does not have the ${roleLabel(allow)} membership required for this workspace. GRIDGO assigns portal access from its database membership records.`}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (projectionStatus === "withdrawn" && standing) {
    return (
      <AccountStandingNotice
        status={standing.status}
        reason={standing.reason}
        accountName={standing.accountName}
        email={auth.user?.email}
        onSignOut={() => void auth.signOut()}
        onCheckAgain={() => {
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  if (projectionStatus === "unavailable") {
    return (
      <PortalAccessUnavailable
        onRetry={() => {
          setAttempt((current) => current + 1);
        }}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (auth.status !== "mapped" || projectionStatus !== "allowed" || !auth.user) {
    return (
      <div className="min-h-dvh bg-canvas p-4">
        <LoadingBlock label="Checking portal access…" />
      </div>
    );
  }

  if (leavingPreview && pathname !== homeForRole(allow)) {
    return (
      <div className="min-h-dvh bg-canvas p-4">
        <LoadingBlock label="Returning to workspace…" />
      </div>
    );
  }

  return (
    <ShopAccessProvider
      key={`${auth.user.id}:${leaveResetKey}`}
      accountId={auth.user.id}
      shop={allow === "supplier" ? shop : null}
    >
      <DesignPreview.Provider value={previewRole}>
        <div className="relative min-h-dvh">
          <div
            aria-hidden={previewMasked || undefined}
            inert={previewMasked || undefined}
            className={previewMasked ? "pointer-events-none select-none invisible" : undefined}
          >
            <AppShell role={allow} testOperations={testOperations}>
              {children}
            </AppShell>
          </div>
          <AlertDialog
            open={previewMasked}
            onOpenChange={() => {}}
            onOpenChangeComplete={(open) => {
              if (!open) restoreSavedFocus();
            }}
          >
            <AlertDialogContent
              data-rolegate-mask="true"
              overlayClassName="bg-canvas z-[200]"
              className="z-[200] sm:max-w-md"
              initialFocus={previewCheck === "uncertain" ? checkAgainRef : undefined}
              finalFocus={restoreFocusTarget}
            >
              {previewCheck === "retrying" ? (
                <>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Checking preview access</AlertDialogTitle>
                    <AlertDialogDescription>
                      Your unsaved changes are still on this screen while we recheck your access.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <LoadingBlock label="Rechecking preview access…" />
                </>
              ) : (
                <>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Couldn’t confirm preview access</AlertDialogTitle>
                    <AlertDialogDescription>
                      Your unsaved changes are still on this screen. Check again once the connection returns, or leave preview to return to your workspace home (unsaved changes will be lost).
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={leavePreview}
                    >
                      Leave preview (discard changes)
                    </Button>
                    <Button ref={checkAgainRef} type="button" onClick={recheck}>
                      Check again
                    </Button>
                  </AlertDialogFooter>
                </>
              )}
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </DesignPreview.Provider>
    </ShopAccessProvider>
  );
}
