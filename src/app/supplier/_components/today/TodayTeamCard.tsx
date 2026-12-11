"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Users, Zap } from "lucide-react";

import { TeamAvatar } from "@/components/shop-team/TeamAvatar";
import { getMyShopTeam, type ShopTeam } from "@/lib/api/shop-team";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useLiveReload } from "@/lib/live/useLiveReload";
import {
  missionLine,
  rosterOf,
  statsFor,
  teamPeople,
  type TeamPerson,
} from "@/lib/shop-team";
import { cn } from "@/lib/utils";

const FACES = 5;

export type TeamFace = {
  person: TeamPerson;
  /** Jobs this week, only when GRIDGO sends it to this person (Owner, Manager). */
  jobs: number | null;
  /** The most jobs this week, when anyone has any. */
  top: boolean;
};

/**
 * The faces on Today's team card, in the team's own order, each with this
 * week's jobs when GRIDGO sends them. GRIDGO counts by the week, not the day,
 * so the card says "this week"; per-day counts wait on the server (plan C2).
 */
export function teamFaces(team: ShopTeam | null): TeamFace[] {
  const { leads, staff } = rosterOf(teamPeople(team?.members ?? [], team?.pinStaff ?? null));
  const people = [...leads, ...staff];
  const rows = people.map((person) => statsFor(person, team?.stats ?? null)?.jobsThisWeek ?? null);
  const best = Math.max(0, ...rows.map((jobs) => jobs ?? 0));
  return people.map((person, index) => ({
    person,
    jobs: rows[index],
    top: best > 0 && rows[index] === best,
  }));
}

/**
 * Today's team card: faces with this week's jobs, who was fastest, the team
 * mission and the way to the team. No team chat here: GRIDGO has none yet
 * (plan C1), so the card never offers to send a message.
 */
export function TodayTeamCard({ className }: { className?: string }) {
  const [team, setTeam] = useState<ShopTeam | null>(null);
  const [failed, setFailed] = useState(false);
  const { role, worker } = useShopAccess();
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

  const faces = teamFaces(team);
  const counted = faces.some((face) => face.jobs != null);
  const shown = faces.slice(0, FACES);
  const more = faces.length - shown.length;
  const fastest = team?.stats?.fastestThisWeek?.name ?? null;
  const mission = missionLine(team?.stats?.mission);

  return (
    <section
      aria-labelledby="today-team-heading"
      className={cn("gg-card flex min-h-0 flex-col gap-2 p-4", className)}
      data-testid="today-team"
    >
      <div className="flex items-center gap-2">
        <h2 id="today-team-heading" className="text-h3 text-text-primary m-0 flex items-center gap-2">
          <Users className="size-4" aria-hidden />
          Your team
        </h2>
        <Link
          href="/supplier/team"
          className="text-body text-text-primary ml-auto flex min-h-11 items-center underline underline-offset-2"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          Open
        </Link>
      </div>

      {failed && !team ? (
        <p className="text-caption text-text-muted m-0">Could not load your team. It shows on the Team page.</p>
      ) : team && faces.length === 0 ? (
        <p className="text-caption text-text-muted m-0">No one on the team yet. Add people on the Team page.</p>
      ) : (
        <>
          <ul className="m-0 flex list-none flex-wrap items-center gap-2.5 p-0" aria-label="Team">
            {shown.map((face) => (
              <li key={face.person.key} className="relative" data-testid="team-face">
                <TeamAvatar name={face.person.name} onShift={face.person.onShift} />
                {face.jobs != null ? (
                  <span
                    className={cn(
                      "gg-shop-num absolute -right-1.5 -bottom-1 min-w-5 rounded-pill border px-1 text-center text-[11px] leading-4",
                      face.top
                        ? "border-text-primary bg-text-primary text-surface"
                        : "border-outline bg-surface text-text-primary",
                    )}
                    aria-hidden
                  >
                    {face.jobs}
                  </span>
                ) : null}
                <span className="sr-only">
                  {face.person.name}
                  {face.jobs != null ? `, ${face.jobs} ${face.jobs === 1 ? "job" : "jobs"} this week` : ""}
                  {face.top ? ", most this week" : ""}
                  {face.person.onShift ? ", on shift" : ""}
                </span>
              </li>
            ))}
            {more > 0 ? <li className="text-caption text-text-muted">+{more}</li> : null}
          </ul>
          {counted ? (
            <p className="text-caption text-text-muted m-0">
              Jobs each person handled this week. The dark badge is the most.
            </p>
          ) : null}
          {fastest ? (
            <p className="text-caption text-text-secondary m-0 flex items-center gap-1">
              <Zap className="size-3.5 shrink-0" aria-hidden />
              {fastest} accepted fastest this week
            </p>
          ) : null}
          {mission ? <p className="text-caption text-text-secondary m-0">Team mission: {mission}</p> : null}
        </>
      )}
    </section>
  );
}
