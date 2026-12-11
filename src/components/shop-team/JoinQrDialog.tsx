"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { InviteQr } from "@/components/shop-team/InviteShare";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { isApiError } from "@/lib/api/client";
import { issueJoinQr, replaceShopInvite } from "@/lib/api/shop-team";
import {
  JOIN_QR_ROLE_LABEL,
  JOIN_QR_ROLE_LINE,
  countdownLabel,
  joinQrTiming,
  refreshEveryLine,
  secondsLeft,
  type JoinQrRole,
  type JoinQrTiming,
} from "@/lib/join-qr";
import { inviteExpiresIn, joinTeamUrl, shopTeamErrorCopy } from "@/lib/shop-team";

type Code = { url: string; inviteId: string; timing: JoinQrTiming };

export type JoinQrState =
  | { status: "idle" }
  | { status: "loading"; code: Code | null }
  | { status: "ready"; code: Code }
  /** The code ran out while nobody was looking (the tab was hidden). */
  | { status: "expired" }
  | { status: "failed"; message: string };

function hidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/**
 * One join code for `role` while `open`, replaced by a new one shortly before
 * it runs out. A hidden tab lets its code lapse instead of asking GRIDGO for
 * codes nobody sees, and asks again the moment the screen is looked at. Only
 * the newest answer is shown: a role change or a close drops anything pending.
 */
export function useRotatingJoinQr(open: boolean, role: JoinQrRole) {
  const [state, setState] = useState<JoinQrState>({ status: "idle" });
  const [now, setNow] = useState(() => Date.now());
  const generation = useRef(0);

  const issue = useCallback(async () => {
    const gen = ++generation.current;
    setState((current) => ({
      status: "loading",
      code:
        current.status === "ready" || current.status === "loading" ? current.code : null,
    }));
    try {
      const issued = await issueJoinQr(role);
      if (gen !== generation.current) return;
      const receivedAt = Date.now();
      setNow(receivedAt);
      setState({
        status: "ready",
        code: {
          url: joinTeamUrl(window.location.origin, issued.token),
          inviteId: issued.invite.id,
          timing: joinQrTiming(issued, receivedAt),
        },
      });
    } catch (caught) {
      if (gen !== generation.current) return;
      setState({
        status: "failed",
        message: shopTeamErrorCopy(isApiError(caught) ? caught.code : null),
      });
    }
  }, [role]);

  /** An older GRIDGO's 24-hour QR: New code replaces it, as on the Team page. */
  const replace = useCallback(async (inviteId: string) => {
    const gen = ++generation.current;
    setState((current) => ({
      status: "loading",
      code: current.status === "ready" ? current.code : null,
    }));
    try {
      const issued = await replaceShopInvite(inviteId);
      if (gen !== generation.current) return;
      const receivedAt = Date.now();
      setNow(receivedAt);
      setState({
        status: "ready",
        code: {
          url: joinTeamUrl(window.location.origin, issued.token),
          inviteId: issued.invite.id,
          timing: joinQrTiming(issued, receivedAt),
        },
      });
    } catch (caught) {
      if (gen !== generation.current) return;
      setState({
        status: "failed",
        message: shopTeamErrorCopy(isApiError(caught) ? caught.code : null),
      });
    }
  }, []);

  // Each opening, and each role, starts with a fresh code; closing forgets it.
  useEffect(() => {
    if (!open) {
      generation.current += 1;
      setState({ status: "idle" });
      return;
    }
    void issue();
  }, [open, issue]);

  // Ask for the next code just before this one runs out.
  const renewAt = state.status === "ready" ? state.code.timing.renewAt : null;
  useEffect(() => {
    if (!open || renewAt == null) return;
    const timer = window.setTimeout(
      () => {
        if (hidden()) {
          generation.current += 1;
          setState({ status: "expired" });
        } else {
          void issue();
        }
      },
      Math.max(0, renewAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [open, renewAt, issue]);

  // Back on screen with a lapsed code: get a new one at once.
  const lapsed = state.status === "expired";
  useEffect(() => {
    if (!open || !lapsed) return;
    const onVisible = () => {
      if (!hidden()) void issue();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [open, lapsed, issue]);

  // The countdown under the code.
  const ticking = open && state.status === "ready";
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  return { state, now, issue, replace };
}

/**
 * "Show the join QR": a code a new teammate scans with their own phone to
 * join at once as Staff (or, for an Owner, as a Manager). It changes as often
 * as GRIDGO says, so a photo of an old code stops working. Always dark on a
 * white plate so a phone camera reads it in either theme.
 */
export function JoinQrDialog({
  open,
  onOpenChange,
  roles,
  shopName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** From `joinQrRoles`: never empty when this opens. */
  roles: readonly JoinQrRole[];
  shopName?: string | null;
}) {
  const ids = useId();
  const [role, setRole] = useState<JoinQrRole>(roles[0] ?? "staff");
  useEffect(() => {
    if (!open) setRole(roles[0] ?? "staff");
  }, [open, roles]);
  const { state, now, issue, replace } = useRotatingJoinQr(
    open && roles.includes(role),
    role,
  );

  const code = state.status === "ready" || state.status === "loading" ? state.code : null;
  const timing = code?.timing ?? null;
  const left = timing ? secondsLeft(timing.deadline, now) : 0;
  const ranOut = Boolean(timing && !timing.rotating && left === 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join {shopName ? shopName : "your team"}</DialogTitle>
          <DialogDescription>
            A new teammate scans this with their own phone and signs in. They join right
            away.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {roles.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <span id={`${ids}-role`} className="text-caption text-text-secondary">
                They join as
              </span>
              <ToggleGroup
                aria-labelledby={`${ids}-role`}
                value={[role]}
                onValueChange={(value: string[]) => {
                  const next = value[0] as JoinQrRole | undefined;
                  if (next) setRole(next);
                }}
                variant="outline"
                className="w-full"
              >
                {roles.map((choice) => (
                  <ToggleGroupItem key={choice} value={choice} className="flex-1">
                    {JOIN_QR_ROLE_LABEL[choice]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          ) : null}
          <p className="text-body text-text-secondary m-0" data-testid="join-qr-role">
            <span
              className="text-text-primary"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {JOIN_QR_ROLE_LABEL[role]}.
            </span>{" "}
            {JOIN_QR_ROLE_LINE[role]}
          </p>

          {code && !ranOut ? (
            <div
              className="flex flex-col items-center gap-2"
              aria-busy={state.status === "loading"}
            >
              <InviteQr url={code.url} />
              {timing?.rotating ? (
                <>
                  <p
                    className="text-body text-text-primary m-0"
                    role="timer"
                    aria-live="off"
                  >
                    New code in{" "}
                    <span className="gg-shop-num" data-testid="join-qr-countdown">
                      {countdownLabel(left)}
                    </span>
                  </p>
                  <p className="text-caption text-text-muted m-0 text-center">
                    The code changes {refreshEveryLine(timing.refreshSeconds ?? 0)}, so a
                    photo of an old one will not work.
                  </p>
                </>
              ) : timing ? (
                <div className="flex flex-col items-center gap-1">
                  <p className="text-caption text-text-muted m-0">
                    {inviteExpiresIn(new Date(timing.deadline).toISOString(), now)}. One
                    person can use it.
                  </p>
                  <Button
                    variant="outline"
                    disabled={state.status === "loading"}
                    onClick={() => code && void replace(code.inviteId)}
                  >
                    New code
                  </Button>
                </div>
              ) : null}
            </div>
          ) : state.status === "loading" ? (
            <p className="text-body text-text-secondary m-0 text-center" role="status">
              Getting a code…
            </p>
          ) : state.status === "expired" || ranOut ? (
            <div className="flex flex-col items-center gap-2">
              <p className="text-body text-text-secondary m-0 text-center" role="status">
                This code ran out.
              </p>
              <Button variant="primary" onClick={() => void issue()}>
                Show a new code
              </Button>
            </div>
          ) : state.status === "failed" ? (
            <div className="flex flex-col items-center gap-2">
              <p className="text-body text-error m-0 text-center" role="alert">
                {state.message}
              </p>
              <Button variant="primary" onClick={() => void issue()}>
                Show a new code
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
