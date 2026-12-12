import { describe, expect, it } from "vitest";

import type { ShopInvite, ShopMember } from "@/lib/api/types";
import {
  SHOP_STAFF_HOME,
  SHOP_STAFF_NAV_IDS,
  navForRole,
  navGroupsForRole,
  shopStaffAllowsPath,
} from "@/lib/nav";
import {
  actionLabel,
  actorLine,
  inviteExpiresIn,
  inviteTitle,
  isLastOwner,
  isShopStaff,
  joinTeamUrl,
  joinTokenFromHash,
  messengerShareTarget,
  normalizeInvitePhone,
  openInvites,
  orderActionRows,
  parseInviteIdentity,
  shopTeamErrorCopy,
  teamRows,
} from "@/lib/shop-team";

const TOKEN = "A".repeat(20) + "b_-" + "9".repeat(20);

function member(partial: Partial<ShopMember>): ShopMember {
  return { userId: "u", name: "Name", role: "staff", status: "active", ...partial };
}

function invite(partial: Partial<ShopInvite>): ShopInvite {
  return {
    id: "shi_1",
    shopId: "shop",
    kind: "link",
    identity: null,
    createdAt: "2026-11-09T00:00:00.000Z",
    expiresAt: "2026-11-11T00:00:00.000Z",
    status: "open",
    ...partial,
  };
}

describe("join link", () => {
  it("is the shared format the shop app reads, token in the fragment", () => {
    expect(joinTeamUrl("https://gridgo-dash.talasora.com", TOKEN)).toBe(
      `https://gridgo-dash.talasora.com/join-team#token=${TOKEN}`,
    );
    expect(joinTeamUrl("https://gridgo-dash.talasora.com/", TOKEN)).toBe(
      `https://gridgo-dash.talasora.com/join-team#token=${TOKEN}`,
    );
  });

  it("reads only a well-formed 43-character token back", () => {
    expect(joinTokenFromHash(`#token=${TOKEN}`)).toBe(TOKEN);
    expect(joinTokenFromHash(`token=${TOKEN}`)).toBe(TOKEN);
    expect(joinTokenFromHash("#token=short")).toBeNull();
    expect(joinTokenFromHash("")).toBeNull();
    expect(joinTokenFromHash(`#token=${TOKEN}x`)).toBeNull();
  });
});

describe("Share via Messenger", () => {
  const url = `https://portal.example/join-team#token=${TOKEN}`;

  it("opens the Messenger app with the link filled in on a phone", () => {
    for (const agent of [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    ]) {
      expect(messengerShareTarget(url, agent)).toEqual({
        href: `fb-messenger://share/?link=${encodeURIComponent(url)}`,
        prefilled: true,
      });
    }
  });

  it("opens Messenger to paste into on a computer", () => {
    expect(
      messengerShareTarget(url, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140"),
    ).toEqual({ href: "https://www.messenger.com/", prefilled: false });
  });
});

describe("Staff navigation", () => {
  it("leaves Staff with To do's Today, Board and All jobs, Messages, a read-only My shop and the team, with no Money or settings", () => {
    expect([...SHOP_STAFF_NAV_IDS]).toEqual([
      "supplier-today",
      "supplier-board",
      "supplier-jobs",
      "supplier-chat",
      "supplier-my-shop",
      "supplier-team",
    ]);
    expect(navForRole("supplier", { shopStaff: true }).map((i) => i.href)).toEqual([
      "/supplier/dashboard",
      "/supplier/board",
      "/supplier/jobs",
      "/supplier/chat",
      "/supplier/my-shop",
      "/supplier/team",
    ]);
    // Messages is a plain row between the groups, as for the Owner.
    expect(navGroupsForRole("supplier", { shopStaff: true }).map((g) => g.label)).toEqual([
      "To do",
      undefined,
      "My shop",
    ]);
    expect(SHOP_STAFF_HOME).toBe("/supplier/dashboard");
  });

  it("gives a Manager the schedule, products and hours too, never Money or Capacity", () => {
    const hrefs = navForRole("supplier", { shopStaff: true, shopManager: true }).map((i) => i.href);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/supplier/board",
        "/supplier/schedule",
        "/supplier/catalogue",
        "/supplier/shop-hours",
        "/supplier/team",
        "/supplier/my-shop",
      ]),
    );
    expect(hrefs.some((href) => href.startsWith("/supplier/payout"))).toBe(false);
    expect(hrefs).not.toContain("/supplier/capacity");
    for (const path of ["/supplier/board", "/supplier/catalogue/new", "/supplier/catalogue/item_1", "/supplier/shop-hours"]) {
      expect(shopStaffAllowsPath(path, true)).toBe(true);
    }
    for (const path of ["/supplier/catalogue/new", "/supplier/catalogue/item_1", "/supplier/shop-hours"]) {
      expect(shopStaffAllowsPath(path)).toBe(false);
    }
    for (const path of ["/supplier/payouts", "/supplier/payout-account", "/supplier/shop", "/supplier/documents", "/supplier/capacity"]) {
      expect(shopStaffAllowsPath(path, true)).toBe(false);
    }
  });

  it("gives the Owner the Staff page in the My shop group", () => {
    const hrefs = navForRole("supplier").map((i) => i.href);
    expect(hrefs).toContain("/supplier/team");
    const shopGroup = navGroupsForRole("supplier").find((g) => g.id === "supplier-shop");
    expect(shopGroup?.items.some((i) => i.id === "supplier-team")).toBe(true);
  });

  it("does not change other roles' rails", () => {
    expect(navForRole("ops_admin", { shopStaff: true })).toEqual(navForRole("ops_admin"));
  });

  it.each([
    "/supplier",
    "/supplier/",
    "/supplier/board",
    "/supplier/jobs",
    "/supplier/jobs/ord_1",
    "/supplier/jobs/ord_1/files",
    "/supplier/dashboard",
    "/supplier/phone-app",
    "/supplier/notice",
    "/supplier/my-shop",
    "/supplier/team",
    // GRIDGO answers the shop's client and rider chats to Staff.
    "/supplier/chat",
  ])("lets Staff open %s", (path) => {
    expect(shopStaffAllowsPath(path)).toBe(true);
  });

  it.each([
    "/supplier/shop",
    "/supplier/shop-hours",
    "/supplier/services",
    "/supplier/catalogue",
    "/supplier/catalogue/new",
    "/supplier/product-types",
    "/supplier/capacity",
    "/supplier/schedule",
    "/supplier/payouts",
    "/supplier/payout-account",
    "/supplier/record",
    "/supplier/report",
    "/supplier/documents",
    "/supplier/legal",
    "/supplier/privacy",
    "/supplier/jobsX",
    "/supplier/performance",
  ])("keeps Staff out of %s", (path) => {
    expect(shopStaffAllowsPath(path)).toBe(false);
  });
});

describe("team rows", () => {
  const members = [
    member({ userId: "b", name: "Bea", role: "staff" }),
    member({ userId: "o", name: "Olive", role: "owner" }),
    member({ userId: "p", name: "Pia", status: "pending" }),
    member({ userId: "r", name: "Rex", status: "removed" }),
    member({ userId: "a", name: "Ana", role: "staff" }),
  ];

  it("puts waiting people apart, Owners first, and drops removed", () => {
    const rows = teamRows(members);
    expect(rows.pending.map((m) => m.name)).toEqual(["Pia"]);
    expect(rows.active.map((m) => m.name)).toEqual(["Olive", "Ana", "Bea"]);
  });

  it("protects the last active Owner only", () => {
    const owner = members[1];
    expect(isLastOwner(owner, members)).toBe(true);
    const two = [...members, member({ userId: "o2", name: "Oz", role: "owner" })];
    expect(isLastOwner(owner, two)).toBe(false);
    expect(isLastOwner(members[0], members)).toBe(false);
  });

  it("treats only a Staff summary as Staff", () => {
    expect(isShopStaff({ role: "staff" })).toBe(true);
    expect(isShopStaff({ role: "owner" })).toBe(false);
    expect(isShopStaff(null)).toBe(false);
  });
});

describe("invites", () => {
  const now = Date.parse("2026-11-09T12:00:00.000Z");

  it("lists open, unexpired invites, newest first", () => {
    const list = openInvites(
      [
        invite({ id: "old", createdAt: "2026-11-09T00:00:00.000Z" }),
        invite({ id: "new", createdAt: "2026-11-09T06:00:00.000Z" }),
        invite({ id: "used", status: "claimed" }),
        invite({ id: "gone", status: "revoked" }),
        invite({ id: "late", expiresAt: "2026-11-09T11:00:00.000Z" }),
      ],
      now,
    );
    expect(list.map((i) => i.id)).toEqual(["new", "old"]);
  });

  it("says who an invite is for, and how long it has left", () => {
    expect(inviteTitle(invite({ kind: "email", identity: "sam@example.com" }))).toBe(
      "sam@example.com",
    );
    expect(inviteTitle(invite({ kind: "qr" }))).toBe("QR code invite");
    expect(inviteExpiresIn("2026-11-11T12:00:00.000Z", now)).toBe("Expires in 48 h");
    expect(inviteExpiresIn("2026-11-09T12:20:00.000Z", now)).toBe("Expires in 20 min");
    expect(inviteExpiresIn("2026-11-09T11:00:00.000Z", now)).toBe("Expired");
  });

  it("takes an email or a Philippine mobile in one field", () => {
    expect(parseInviteIdentity(" Sam@Example.com ")).toEqual({
      kind: "email",
      identity: "sam@example.com",
    });
    expect(parseInviteIdentity("0917 123 4567")).toEqual({
      kind: "phone",
      identity: "+639171234567",
    });
    expect(normalizeInvitePhone("917-123-4567")).toBe("+639171234567");
    expect(normalizeInvitePhone("+14155550100")).toBe("+14155550100");
    expect(parseInviteIdentity("sam@")).toBeNull();
    expect(parseInviteIdentity("12")).toBeNull();
  });

  it("explains refusals in plain words, never the API's message", () => {
    expect(shopTeamErrorCopy("last_shop_owner")).toMatch(/at least one Owner/);
    expect(shopTeamErrorCopy("shop_invite_expired")).toBe("This invite expired.");
    expect(shopTeamErrorCopy("something_new")).toBe("That did not go through. Try again.");
  });
});

describe("who did it", () => {
  it("names the person and their shop role", () => {
    expect(actorLine({ userId: "u", name: "Sam Santos", role: "staff" })).toBe(
      "Sam Santos · Staff",
    );
    expect(actorLine({ userId: "u", name: "Olive", role: "owner" })).toBe("Olive · Owner");
    expect(actorLine({ userId: "u", name: "Ops Person", role: "ops_admin" })).toBe(
      "Ops Person · Operations",
    );
    expect(actorLine({ userId: null, name: "System", role: "system" })).toBe("GRIDGO");
    expect(actorLine(null)).toBe("");
  });

  it("words every action without a raw code", () => {
    expect(actionLabel("order.transition")).toBe("Moved the order on");
    expect(actionLabel("order.change_requested")).toBe("Handled a change request");
    expect(actionLabel("brand.new_thing")).toBe("Updated the order");
  });

  it("lists actions newest first with who and when", () => {
    const rows = orderActionRows([
      {
        id: "a1",
        at: "2026-11-08T08:00:00.000Z",
        action: "order.created",
        actor: { userId: "c", name: "Client", role: "client" },
      },
      {
        id: "a2",
        at: "2026-11-08T09:00:00.000Z",
        action: "order.transition",
        actor: { userId: "u", name: "Sam Santos", role: "staff" },
      },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a2", "a1"]);
    expect(rows[0]).toMatchObject({ who: "Sam Santos · Staff", what: "Moved the order on" });
    expect(rows[0].when).toBeTruthy();
    expect(orderActionRows(undefined)).toEqual([]);
  });
});
