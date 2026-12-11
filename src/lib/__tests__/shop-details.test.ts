import { describe, expect, it } from "vitest";

import { contactLine, maskedPhone, papersStanding, payoutLine } from "@/lib/shop-details";
import type { ShopVerification } from "@/lib/shop-verification";

describe("Shop details words", () => {
  it("shows enough of the contact number to recognise it, never all of it", () => {
    expect(maskedPhone("+639171234821")).toBe("0917 ••• 4821");
    expect(maskedPhone("09171234821")).toBe("0917 ••• 4821");
    expect(maskedPhone("+15551234567")).toBe("••• 4567");
    expect(maskedPhone("123")).toBeNull();
    expect(maskedPhone(null)).toBeNull();
    expect(contactLine("Ana", "+639171234821")).toBe("Ana, 0917 ••• 4821");
    expect(contactLine("  ", null)).toBeNull();
    expect(contactLine(null, "+639171234821")).toBe("0917 ••• 4821");
  });

  it("says where and when GRIDGO pays, the time from GRIDGO's settings", () => {
    expect(payoutLine({ accountNumber: "0000004821" }, "Bank", "16:00")).toBe(
      "Bank ••4821, on business days at 4:00 PM",
    );
    expect(payoutLine({ accountNumber: "0000004821" }, "Bank", "09:30")).toBe(
      "Bank ••4821, on business days at 9:30 AM",
    );
    expect(payoutLine({ accountNumber: null }, "Bank", null)).toBe("Bank");
    expect(payoutLine(null, "Bank", "16:00")).toBeNull();
  });

  it("names the papers only in GRIDGO's positive words", () => {
    const base = {
      verified: false,
      verificationState: "not_submitted",
    } as ShopVerification;
    expect(papersStanding(null)).toBeNull();
    expect(
      papersStanding({ ...base, verified: true, verificationState: "verified" })?.label,
    ).toBe("Verified");
    expect(papersStanding({ ...base, verificationState: "being_checked" })?.label).toBe(
      "Being checked",
    );
    const unsent = papersStanding(base);
    expect(unsent?.label).toBe("Get verified");
    expect(unsent?.action).toBe("Send your papers");
  });
});
