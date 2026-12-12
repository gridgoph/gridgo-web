/**
 * The words on the Shop details card (shop redesign, plan PR 13): who GRIDGO
 * calls, where GRIDGO pays the Owner, and the papers. Pure, so it is tested
 * without React. Everything comes from what GRIDGO sends; a missing field
 * leaves its row out rather than guessing.
 */

import type { SupplierPayoutAccount } from "@/lib/api/types";
import type { ShopVerification } from "@/lib/shop-verification";
import { clockLabel } from "@/lib/supplier-money";

/**
 * "0917 ••• 4821": enough of the contact number to recognise it on a shared
 * screen. A Philippine mobile in E.164 is shown the local way; anything else
 * keeps only its last four digits.
 */
export function maskedPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 7) return null;
  const local =
    digits.startsWith("63") && digits.length === 12
      ? `0${digits.slice(2)}`
      : digits.startsWith("09") && digits.length === 11
        ? digits
        : null;
  const tail = digits.slice(-4);
  return local ? `${local.slice(0, 4)} ••• ${tail}` : `••• ${tail}`;
}

/** "Ana Cruz, 0917 ••• 4821": the contact row, or null with neither. */
export function contactLine(
  name: string | null | undefined,
  phone: string | null | undefined,
): string | null {
  const who = name?.trim() || null;
  const number = maskedPhone(phone);
  if (who && number) return `${who}, ${number}`;
  return who ?? number;
}

/**
 * "Bank ••4821, on business days at 4:00 PM": where GRIDGO pays the Owner and
 * when, the time read from GRIDGO's settings. `provider` is the plate's own
 * words (`payoutProviderLabel`). Null without an account.
 */
export function payoutLine(
  account: Pick<SupplierPayoutAccount, "accountNumber"> | null,
  provider: string | null,
  payoutTime: string | null,
): string | null {
  if (!account) return null;
  const tail = account.accountNumber?.replace(/\D/g, "").slice(-4);
  const where =
    [provider, tail ? `••${tail}` : null].filter(Boolean).join(" ") || "Your payout QR";
  return payoutTime ? `${where}, on business days at ${clockLabel(payoutTime)}` : where;
}

export type PapersStanding = {
  label: string;
  tone: "success" | "info" | "neutral";
  icon: "circle-check" | "clock" | "circle-dashed";
  /** Where the row leads: papers to finish, or nothing to do. */
  action: string | null;
};

/**
 * The papers row in GRIDGO's verification words (`shop-verification.ts`):
 * Verified, Being checked, or a way to get verified. Never a negative label.
 * Null when GRIDGO does not send the summary.
 */
export function papersStanding(
  verification: ShopVerification | null,
): PapersStanding | null {
  if (!verification) return null;
  if (verification.verified) {
    return { label: "Verified", tone: "success", icon: "circle-check", action: null };
  }
  if (verification.verificationState === "being_checked") {
    return { label: "Being checked", tone: "info", icon: "clock", action: null };
  }
  return {
    label: "Get verified",
    tone: "neutral",
    icon: "circle-dashed",
    action: "Send your papers",
  };
}
