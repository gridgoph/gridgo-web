import { apiRequest } from "@/lib/api/client";
import type { MonthlyTerms } from "./organization-partners";

type CardPerk = { left: number; validUntil: string; available: boolean } & (
  MonthlyTerms | { amountMinor: number; maxOrdersPerTerm: number }
);
export type MemberCard = {
  membershipId: string;
  name: string;
  label: string;
  organizationName: string | null;
  logoFileId: string | null;
  status: string;
  perk: CardPerk | null;
};

const headers = { "X-GRIDGO-Role": "staff" };

export async function hasBoothAccess() {
  const { staff } = await apiRequest<{ staff: { role: string } }>("/staff/me", {
    headers,
  });
  return staff.role === "booth_staff";
}

export async function scanMemberCard(token: string) {
  const { card } = await apiRequest<{ card: MemberCard }>("/staff/member-cards/scan", {
    method: "POST",
    headers,
    body: JSON.stringify({ token }),
  });
  return card;
}

export async function boothLogo(fileId: string) {
  const { url } = await apiRequest<{ url: string }>(
    `/files/${encodeURIComponent(fileId)}/download-url`,
    { headers },
  );
  return url;
}
