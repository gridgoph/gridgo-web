"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { QrCode, Zap } from "lucide-react";

import { JoinQrDialog } from "@/components/shop-team/JoinQrDialog";
import { TeamAvatar } from "@/components/shop-team/TeamAvatar";
import { Button } from "@/components/ui/button";
import { SkeletonLines } from "@/components/ui/loading";
import { getMyShopTeam, type ShopTeam } from "@/lib/api/shop-team";
import { useShopAccess } from "@/lib/auth/shop-access";
import { joinQrRoles } from "@/lib/join-qr";
import { useLiveReload } from "@/lib/live/useLiveReload";
import {
  acceptTimeLabel,
  isFastest,
  missionLine,
  personLine,
  rosterOf,
  shopRoleLabel,
  statsFor,
  teamPeople,
  type TeamPerson,
} from "@/lib/shop-team";
import { cn } from "@/lib/utils";

export type TeamTableRow = {
  person: TeamPerson;
  jobs: number | null;
  accepted: number | null;
  acceptTime: string | null;
  fastest: boolean;
};

/**
 * The table's rows, in the team's own order (Owners, Managers, then Staff),
 * with this week's figures where GRIDGO sends them. GRIDGO counts by the week:
 * per-day accepted, printed and handed-over counts wait on the server (plan
 * C2), so no day column is drawn.
 */
export function teamTableRows(team: ShopTeam | null): TeamTableRow[] {
  const { leads, staff } = rosterOf(
    teamPeople(team?.members ?? [], team?.pinStaff ?? null),
  );
  const stats = team?.stats ?? null;
  return [...leads, ...staff].map((person) => {
    const row = statsFor(person, stats);
    return {
      person,
      jobs: row?.jobsThisWeek ?? null,
      accepted: row?.acceptedJobs ?? null,
      acceptTime: acceptTimeLabel(row?.averageAcceptSeconds),
      fastest: isFastest(person, stats),
    };
  });
}

/**
 * "Your team" on Shop details: everyone on the team with this week's jobs,
 * what they accepted and how fast, then the join QR. Owners and Managers see
 * the figures (GRIDGO sends them nobody else) and show the join QR; an Owner
 * can also issue a Manager code. Staff see who is on the team.
 */
export function TeamTable({ shopName }: { shopName?: string | null }) {
  const [team, setTeam] = useState<ShopTeam | null>(null);
  const [failed, setFailed] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const { role, worker, can } = useShopAccess();
  const roles = useMemo(() => joinQrRoles(can), [can]);

  const viewKey = `${role}|${worker?.pinStaffId ?? ""}`;
  const latestRead = useRef(0);
  const load = useCallback(async () => {
    const read = ++latestRead.current;
    try {
      const next = await getMyShopTeam();
      if (read !== latestRead.current) return;
      setTeam(next);
      setFailed(false);
    } catch {
      if (read === latestRead.current) setFailed(true);
    }
  }, []);
  useEffect(() => {
    setTeam(null);
    void load();
  }, [load, viewKey]);
  useLiveReload("identity", load);

  const rows = teamTableRows(team);
  const figures = can.personStats && rows.some((row) => row.jobs != null);
  const waiting = rosterOf(teamPeople(team?.members ?? [], team?.pinStaff ?? null))
    .pending.length;
  const mission = missionLine(team?.stats?.mission);

  return (
    <section
      aria-labelledby="team-table-heading"
      data-testid="team-table"
      className="gg-card flex min-w-0 flex-col gap-3"
    >
      <div className="flex items-center gap-2">
        <h2 id="team-table-heading" className="text-h3 text-text-primary m-0 flex-1">
          Your team
        </h2>
        <Link
          href="/supplier/team"
          className="text-body text-text-primary inline-flex min-h-11 items-center underline underline-offset-[3px]"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {can.manageTeam ? "Manage team" : "See the team"}
        </Link>
      </div>

      {failed && !team ? (
        <p className="text-body text-text-secondary m-0" role="alert">
          Could not load your team. Open the team page to try again.
        </p>
      ) : !team ? (
        <SkeletonLines lines={4} />
      ) : rows.length === 0 ? (
        <p className="text-body text-text-secondary m-0">
          No one on the team yet.{roles.length ? " Show the join QR to add someone." : ""}
        </p>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">
              {figures ? "Your team and this week's jobs" : "Your team"}
            </caption>
            <thead>
              <tr className="text-caption text-text-muted border-b border-outline">
                <th
                  scope="col"
                  className="py-2 pr-2"
                  style={{ fontFamily: "var(--font-bold)" }}
                >
                  Staff
                </th>
                {figures ? (
                  <>
                    <NumHead>This week</NumHead>
                    <NumHead>Accepted</NumHead>
                    <NumHead className="hidden sm:table-cell">Time to accept</NumHead>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.person.key}
                  className="border-b border-outline-subtle last:border-b-0"
                  data-testid="team-row"
                >
                  <th scope="row" className="py-2.5 pr-2 font-normal">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <TeamAvatar name={row.person.name} onShift={row.person.onShift} />
                      <span className="flex min-w-0 flex-col">
                        <span
                          className="text-body text-text-primary flex items-center gap-1 truncate"
                          style={{ fontFamily: "var(--font-bold)" }}
                        >
                          {row.person.name}
                          {row.fastest ? (
                            <>
                              <Zap className="size-3.5 shrink-0" aria-hidden />
                              <span className="sr-only">
                                , fastest to accept this week
                              </span>
                            </>
                          ) : null}
                        </span>
                        <span className="text-caption text-text-muted truncate">
                          {shopRoleLabel(row.person.role)} · {personLine(row.person)}
                        </span>
                      </span>
                    </span>
                  </th>
                  {figures ? (
                    <>
                      <NumCell value={row.jobs} />
                      <NumCell value={row.accepted} />
                      <td className="text-body text-text-primary hidden py-2.5 pl-2 text-right whitespace-nowrap sm:table-cell">
                        {row.acceptTime ?? (
                          <span className="text-text-muted">None yet</span>
                        )}
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {figures ? (
        <p className="text-caption text-text-muted m-0">
          GRIDGO counts the week
          {team?.stats?.fastestThisWeek ? "; the bolt marks who accepted fastest" : ""}.
          {mission ? ` Team mission: ${mission}.` : ""}
        </p>
      ) : null}
      {waiting > 0 && can.manageTeam ? (
        <p className="text-body text-text-primary m-0" role="status">
          {waiting === 1 ? "1 person wants to join." : `${waiting} people want to join.`}{" "}
          <Link href="/supplier/team" className="underline underline-offset-[3px]">
            Review on the team page
          </Link>
        </p>
      ) : null}

      {roles.length ? (
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <Button
            variant="primary"
            className="self-start"
            onClick={() => setQrOpen(true)}
          >
            <QrCode data-icon="inline-start" aria-hidden />
            Show the join QR
          </Button>
          <p className="text-caption text-text-muted m-0">
            New teammates scan it with their own phone and join at once. The code keeps
            changing, so a photo of an old one will not work.
          </p>
          <JoinQrDialog
            open={qrOpen}
            onOpenChange={setQrOpen}
            roles={roles}
            shopName={shopName}
          />
        </div>
      ) : null}
    </section>
  );
}

function NumHead({ children, className }: { children: string; className?: string }) {
  return (
    <th
      scope="col"
      className={cn("py-2 pl-2 text-right whitespace-nowrap", className)}
      style={{ fontFamily: "var(--font-bold)" }}
    >
      {children}
    </th>
  );
}

function NumCell({ value }: { value: number | null }) {
  return (
    <td className="gg-shop-num text-body text-text-primary py-2.5 pl-2 text-right">
      {value ?? (
        <>
          <span aria-hidden className="text-text-muted">
            –
          </span>
          <span className="sr-only">Not counted</span>
        </>
      )}
    </td>
  );
}
