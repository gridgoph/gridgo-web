"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Filter, Play, X, XCircle } from "lucide-react";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { TesterBudgetCard } from "@/components/founding-testers/TesterRewardsList";
import {
  ReferralActionDialog,
  type ReferralAction,
} from "@/components/referrals/ReferralActionDialog";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/ui/StatusChip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { isApiError } from "@/lib/api/client";
import {
  cancelReferral,
  listReferrals,
  resumeReferral,
  type ReferralStatus,
  type ReferralVoucherSummary,
  type StaffReferral,
} from "@/lib/api/referrals";
import type { TesterBudget } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  REFERRAL_FILTERS,
  REFERRAL_PAGE_SIZE,
  missingVoucherText,
  personDisplayName,
  personSecondaryEmail,
  presentReferralState,
  presentReferralVoucher,
  referralActionErrorText,
  referralActions,
  referralFilterOf,
} from "@/lib/referrals";
import { formatManila } from "@/lib/vouchers";

const LINK_CLASS =
  "text-body text-text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm";

function buildDeskHref(
  tree: "ops" | "admin",
  next: { status: ReferralStatus | "all"; inviterId: string; clientId: string },
): string {
  const params = new URLSearchParams();
  if (next.status !== "all") params.set("status", next.status);
  if (next.inviterId) params.set("inviterId", next.inviterId);
  if (next.clientId) params.set("clientId", next.clientId);
  const qs = params.toString();
  return `/${tree}/referrals${qs ? `?${qs}` : ""}`;
}

function VoucherSideLine({
  label,
  voucher,
  referral,
}: {
  label: string;
  voucher: ReferralVoucherSummary | null;
  referral: StaffReferral;
}) {
  if (!voucher) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-caption text-text-muted">{label}:</span>
        <span className="text-caption text-text-muted">
          {missingVoucherText(referral)}
        </span>
      </div>
    );
  }
  const shown = presentReferralVoucher(voucher);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-caption text-text-muted">{label}:</span>
        <StatusChip tone={shown.tone} label={shown.label} icon={shown.icon} />
      </div>
      {voucher.status === "available" ? (
        <span className="text-caption text-text-muted tabular-nums">
          Expires {formatManila(voucher.expiresAt)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Invite a friend referrals desk for Operations and Super Admin
 * (`GET /ops/referrals`, contract `gridgo-api/docs/INVITE_FRIEND_API.md`).
 *
 * Shows every referral with inviter, friend, sign-up date, first paid order
 * date, and voucher status for each side, along with the shared monthly tester
 * budget. Super Admin (`tree="admin"`) can cancel a counted, paused, or
 * rewarded referral and resume a budget-paused one, each confirmed with a
 * written reason; Operations (`tree="ops"`) is read-only.
 */
export function ReferralsDesk({ tree }: { tree: "ops" | "admin" }) {
  const canAct = tree === "admin";
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  const [filter, setFilter] = useState<ReferralStatus | "all">(() =>
    referralFilterOf(searchParams.get("status")),
  );
  const [inviterId, setInviterId] = useState<string>(
    () => searchParams.get("inviterId")?.trim() ?? "",
  );
  const [clientId, setClientId] = useState<string>(
    () => searchParams.get("clientId")?.trim() ?? "",
  );
  const [inviterDraft, setInviterDraft] = useState<string>(
    () => searchParams.get("inviterId")?.trim() ?? "",
  );
  const [offset, setOffset] = useState(0);

  const [referrals, setReferrals] = useState<StaffReferral[] | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [total, setTotal] = useState(0);
  const [budget, setBudget] = useState<TesterBudget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [actingOn, setActingOn] = useState<{
    id: string;
    action: ReferralAction;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionOk, setActionOk] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Sync local filter state when the user navigates here with new query params.
  useEffect(() => {
    const params = new URLSearchParams(searchKey);
    const nextStatus = referralFilterOf(params.get("status"));
    const nextInviter = params.get("inviterId")?.trim() ?? "";
    const nextClient = params.get("clientId")?.trim() ?? "";
    setFilter(nextStatus);
    setInviterId(nextInviter);
    setInviterDraft(nextInviter);
    setClientId(nextClient);
    setOffset(0);
  }, [searchKey]);

  const applyFilters = useCallback(
    (next: {
      status?: ReferralStatus | "all";
      inviterId?: string;
      clientId?: string;
    }) => {
      const resolved = {
        status: next.status ?? filter,
        inviterId: next.inviterId !== undefined ? next.inviterId.trim() : inviterId,
        clientId: next.clientId !== undefined ? next.clientId.trim() : clientId,
      };
      setFilter(resolved.status);
      setInviterId(resolved.inviterId);
      setInviterDraft(resolved.inviterId);
      setClientId(resolved.clientId);
      setOffset(0);
      router.replace(buildDeskHref(tree, resolved), { scroll: false });
    },
    [clientId, filter, inviterId, router, tree],
  );

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const page = await listReferrals({
          status: filter === "all" ? undefined : filter,
          inviterId: inviterId || undefined,
          clientId: clientId || undefined,
          offset,
          limit: REFERRAL_PAGE_SIZE,
        });
        setUnavailable(false);
        setEnabled(page.enabled);
        setReferrals(page.referrals);
        setTotal(page.total);
        setBudget(page.budget);
      } catch (err) {
        if (isApiError(err) && err.status === 404) {
          setUnavailable(true);
          setEnabled(false);
          setReferrals(null);
          setTotal(0);
          setBudget(null);
          setError(null);
        } else {
          setUnavailable(false);
          setError(
            isApiError(err)
              ? err.status === 403
                ? "Only Operations and Super Admin can read referrals."
                : referralActionErrorText(err) ??
                  opsErrorMessage(err, "Could not load referrals. Retry.")
              : "Could not reach the API. Check the connection, then retry.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, [clientId, filter, inviterId, offset]),
  );

  useLiveReload(["identity", "notifications"], load);

  useEffect(() => {
    void load();
  }, [load]);

  const actingReferral = actingOn
    ? (referrals?.find((row) => row.id === actingOn.id) ?? null)
    : null;
  const acting =
    actingOn && actingReferral
      ? { referral: actingReferral, action: actingOn.action }
      : null;

  // Close a confirm dialog if a live update moves the referral out of an eligible state.
  useEffect(() => {
    if (!referrals || !actingOn || actionBusy) return;
    const current = referrals.find((row) => row.id === actingOn.id);
    const allowed = current ? referralActions(current, enabled === true) : null;
    const stillAllowed =
      allowed &&
      (actingOn.action === "cancel" ? allowed.canCancel : allowed.canResume);
    if (!stillAllowed) {
      setActingOn(null);
      setActionError(null);
      setActionOk(null);
      setNotice(
        current
          ? `That referral changed while you were confirming: it is now ${presentReferralState(current).label.toLowerCase()}. Nothing was done.`
          : "That referral changed while you were confirming and is no longer in this list. Nothing was done.",
      );
    }
  }, [actionBusy, actingOn, enabled, referrals]);

  async function act(reason: string) {
    if (!acting) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const run = acting.action === "cancel" ? cancelReferral : resumeReferral;
      const result = await run(acting.referral.id, reason);
      setBudget(result.budget);
      setReferrals((rows) =>
        rows
          ? rows.map((row) => (row.id === result.referral.id ? result.referral : row))
          : rows,
      );
      setActionOk(
        acting.action === "cancel"
          ? "Referral cancelled."
          : result.referral.status === "rewarded"
            ? "Referral resumed and vouchers awarded."
            : result.referral.status === "not_counted"
              ? "Resumed, but the referral did not pass the rules: it is now not counted."
              : "Still paused. Nothing was awarded yet. Check the monthly budget above or the friend's first paid order.",
      );
      setActingOn(null);
      void load();
    } catch (err) {
      setActionError(
        referralActionErrorText(err) ??
          `${opsErrorMessage(err, `Could not ${acting.action} this referral. Try again.`)} Nothing was changed.`,
      );
      if (
        isApiError(err) &&
        [
          "referral_not_found",
          "referral_not_paused",
          "referral_not_cancellable",
          "invite_friend_off",
        ].includes(err.code)
      ) {
        void load();
      }
    } finally {
      setActionBusy(false);
    }
  }

  const columns = useMemo<DataTableColumn<StaffReferral>[]>(
    () => [
      {
        id: "friend",
        header: "Friend",
        primary: true,
        sortValue: (row) => personDisplayName(row.friend),
        filterValue: (row) =>
          `${row.friend.name ?? ""} ${row.friend.email ?? ""} ${row.friend.id} ${row.inviter.name ?? ""} ${row.inviter.email ?? ""} ${row.inviter.id}`,
        cell: (row) => {
          const secondary = personSecondaryEmail(row.friend);
          return (
            <div className="flex min-w-0 flex-col">
              <Link
                href={`/${tree}/founding-testers/${encodeURIComponent(row.friend.id)}`}
                className={LINK_CLASS}
                style={{ fontFamily: "var(--font-medium)" }}
              >
                {personDisplayName(row.friend)}
              </Link>
              {secondary ? (
                <span className="text-caption text-text-muted break-all">
                  {secondary}
                </span>
              ) : null}
              {row.source === "mapped" ? (
                <span className="text-caption text-text-muted">Mapped from form</span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "inviter",
        header: "Inviter",
        sortValue: (row) => personDisplayName(row.inviter),
        filterValue: (row) =>
          `${row.inviter.name ?? ""} ${row.inviter.email ?? ""} ${row.inviter.id}`,
        cell: (row) => {
          const secondary = personSecondaryEmail(row.inviter);
          return (
            <div className="flex min-w-0 flex-col">
              <Link
                href={`/${tree}/founding-testers/${encodeURIComponent(row.inviter.id)}`}
                className={LINK_CLASS}
              >
                {personDisplayName(row.inviter)}
              </Link>
              {secondary ? (
                <span className="text-caption text-text-muted break-all">
                  {secondary}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "downloaded",
        header: "Downloaded",
        sortValue: (row) => row.downloadedAt,
        cell: (row) => (
          <span className="text-body text-text-secondary tabular-nums">
            {formatManila(row.downloadedAt)}
          </span>
        ),
      },
      {
        id: "firstOrder",
        header: "First paid order",
        sortValue: (row) => row.firstOrderAt ?? "",
        cell: (row) =>
          row.firstOrderAt ? (
            <div className="flex min-w-0 flex-col items-start">
              <span className="text-body text-text-secondary tabular-nums">
                {formatManila(row.firstOrderAt)}
              </span>
              {row.firstOrderId ? (
                <Link
                  href={`/${tree}/orders/${encodeURIComponent(row.firstOrderId)}`}
                  className="text-caption text-text-muted hover:text-text-primary focus-visible:ring-ring rounded-sm underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  View order
                </Link>
              ) : null}
            </div>
          ) : (
            <span className="text-body text-text-muted">—</span>
          ),
      },
      {
        id: "status",
        header: "Status",
        sortValue: (row) => presentReferralState(row).label,
        cell: (row) => {
          const state = presentReferralState(row);
          return (
            <div className="flex min-w-0 flex-col items-start gap-1">
              <StatusChip tone={state.tone} label={state.label} icon={state.icon} />
              <span className="text-caption text-text-muted line-clamp-3 max-w-56 whitespace-normal">
                {state.detail}
              </span>
            </div>
          );
        },
      },
      {
        id: "vouchers",
        header: "Vouchers",
        sortValue: (row) =>
          `${row.vouchers.inviter?.status ?? ""} ${row.vouchers.friend?.status ?? ""}`,
        cell: (row) => (
          <div className="flex min-w-0 flex-col gap-1.5">
            <VoucherSideLine
              label="Inviter"
              voucher={row.vouchers.inviter}
              referral={row}
            />
            <VoucherSideLine
              label="Friend"
              voucher={row.vouchers.friend}
              referral={row}
            />
            {row.vouchers.legacyRewardId ? (
              <span className="text-caption text-text-muted">
                Earlier Founding Tester reward
              </span>
            ) : null}
          </div>
        ),
      },
    ],
    [tree],
  );

  const hasFilters = filter !== "all" || Boolean(inviterId) || Boolean(clientId);
  const pending = loading && referrals === null && !unavailable;

  if (unavailable) {
    return (
      <EmptyState
        title="Referrals are not available yet"
        body="This GRIDGO API does not have Invite a friend referrals yet. They appear here after the API update."
      />
    );
  }

  if (!pending && error && referrals === null) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  if (!pending && enabled === false && referrals && referrals.length === 0 && !hasFilters) {
    return (
      <EmptyState
        title="Invite a friend is off"
        body="The Invite a friend program is currently turned off. New invite links are not counted and no vouchers are awarded while it is off."
      />
    );
  }

  const matchedInviter = inviterId
    ? referrals?.find((row) => row.inviter.id === inviterId)?.inviter ?? null
    : null;
  const matchedFriend = clientId
    ? referrals?.find((row) => row.friend.id === clientId)?.friend ?? null
    : null;

  const previous = offset > 0 ? Math.max(0, offset - REFERRAL_PAGE_SIZE) : null;
  const next =
    offset + REFERRAL_PAGE_SIZE < total ? offset + REFERRAL_PAGE_SIZE : null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-text-secondary m-0 max-w-prose">
        Every Invite a friend referral: who shared the link, when the friend signed up,
        when their first paid order was confirmed, and the status of both vouchers.
      </p>

      {enabled === false ? (
        <div
          className="gg-card border-warning flex flex-col gap-1 p-3"
          role="status"
        >
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            Invite a friend is off
          </p>
          <p className="text-body text-text-secondary m-0 max-w-prose">
            New invite links are not counted and no vouchers are awarded while the
            program is off. Existing or mapped referrals can still be reviewed
            {canAct ? " and cancelled here; paused referrals wait until it is turned on." : " here."}
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 md:max-w-md">
        <TesterBudgetCard budget={budget} loading={pending} />
      </div>

      {canAct ? null : (
        <p className="text-caption text-text-muted m-0">
          Only Super Admin can cancel or resume a referral.
        </p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <ToggleGroup
          value={[filter]}
          onValueChange={(values) => {
            const value = values[0] as ReferralStatus | "all" | undefined;
            if (value) applyFilters({ status: value });
          }}
          variant="outline"
          spacing={0}
          aria-label="Filter referrals by status"
          className="flex-wrap"
        >
          {REFERRAL_FILTERS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="min-h-11 px-3"
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilters({ inviterId: inviterDraft });
          }}
        >
          <Input
            id="referral-inviter-filter"
            aria-label="Filter by inviter ID"
            placeholder="Filter by inviter ID…"
            value={inviterDraft}
            onChange={(event) => setInviterDraft(event.target.value)}
            className="min-h-11 w-48 sm:w-56"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={loading || inviterDraft.trim() === inviterId}
          >
            Filter
          </Button>
          {inviterId ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => applyFilters({ inviterId: "" })}
            >
              <X aria-hidden />
              Clear inviter
            </Button>
          ) : null}
        </form>
      </div>

      {inviterId || clientId ? (
        <div
          className="flex flex-wrap items-center gap-2 text-body text-text-secondary"
          role="status"
        >
          {inviterId ? (
            <span>
              Filtered by inviter:{" "}
              <strong
                className="text-text-primary"
                style={{ fontFamily: "var(--font-medium)" }}
              >
                {matchedInviter ? personDisplayName(matchedInviter) : inviterId}
              </strong>
            </span>
          ) : null}
          {clientId ? (
            <>
              <span>
                Filtered by friend:{" "}
                <strong
                  className="text-text-primary"
                  style={{ fontFamily: "var(--font-medium)" }}
                >
                  {matchedFriend ? personDisplayName(matchedFriend) : clientId}
                </strong>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => applyFilters({ clientId: "" })}
              >
                <X aria-hidden />
                Clear friend
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {actionOk ? (
        <p className="text-body text-success m-0" role="status">
          {actionOk}
        </p>
      ) : null}
      {notice ? (
        <p className="text-body text-text-primary m-0" role="status">
          {notice}
        </p>
      ) : null}

      {!pending && referrals && !referrals.length ? (
        <EmptyState
          title={hasFilters ? "No matching referrals" : "No referrals yet"}
          body={
            hasFilters
              ? "Try another status or clear the active filter to see all referrals."
              : "A referral appears here once a friend signs up with someone's invite link."
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() =>
                  applyFilters({ status: "all", inviterId: "", clientId: "" })
                }
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={referrals ?? []}
          loading={pending}
          getRowId={(row) => row.id}
          caption="Invite a friend referrals"
          filterPlaceholder="Search inviter or friend…"
          itemLabel="referrals"
          pageSize={REFERRAL_PAGE_SIZE}
          rowActions={(row) => {
            const allowed = referralActions(row, enabled === true);
            const showInviterFilter = inviterId !== row.inviter.id;
            return (
              <div className="flex flex-wrap items-center justify-end gap-2 md:flex-nowrap md:justify-center">
                {showInviterFilter ? (
                  <DataTableRowAction
                    label="Show inviter's referrals"
                    icon={Filter}
                    onClick={() => applyFilters({ inviterId: row.inviter.id })}
                  />
                ) : null}
                {canAct && allowed.canResume ? (
                  <DataTableRowAction
                    label="Resume"
                    icon={Play}
                    onClick={() => {
                      setActionError(null);
                      setActionOk(null);
                      setNotice(null);
                      setActingOn({ id: row.id, action: "resume" });
                    }}
                  />
                ) : null}
                {canAct && allowed.canCancel ? (
                  <DataTableRowAction
                    label="Cancel"
                    icon={XCircle}
                    variant="danger"
                    onClick={() => {
                      setActionError(null);
                      setActionOk(null);
                      setNotice(null);
                      setActingOn({ id: row.id, action: "cancel" });
                    }}
                  />
                ) : null}
              </div>
            );
          }}
        />
      )}

      {error && referrals ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}

      {previous != null || next != null ? (
        <nav
          aria-label="Referral pages"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-caption text-text-muted tabular-nums" role="status">
            Referrals {offset + 1}–{offset + (referrals?.length ?? 0)} of {total}
          </span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={loading || previous == null}
              onClick={() => previous != null && setOffset(previous)}
            >
              <ChevronLeft aria-hidden />
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={loading || next == null}
              onClick={() => next != null && setOffset(next)}
            >
              Next
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </nav>
      ) : null}

      <ReferralActionDialog
        target={acting}
        busy={actionBusy}
        error={actionError}
        onCancel={() => {
          setActingOn(null);
          setActionError(null);
        }}
        onConfirm={(reason) => void act(reason)}
      />
    </div>
  );
}
