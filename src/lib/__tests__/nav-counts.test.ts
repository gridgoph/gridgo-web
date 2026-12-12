import { describe, expect, it } from "vitest";

import {
  navGroupsForRole,
  navSectionsForRole,
  ROLE_NAV,
  ROLE_NAV_GROUPS,
  type NavGroup,
} from "@/lib/nav";
import {
  compactCount,
  countedName,
  groupCount,
  groupCountPhrase,
  groupNeedsAttention,
  itemCount,
  showOpenGroupTotal,
  itemCountPhrase,
  type NavCounts,
} from "@/lib/nav-counts";

function group(role: "ops_admin" | "super_admin" | "supplier", id: string): NavGroup {
  const found = navGroupsForRole(role).find((candidate) => candidate.id === id);
  if (!found) throw new Error(`missing group ${id}`);
  return found;
}

describe("rail section headings", () => {
  it("heads each role's rail with honest sections, in rail order", () => {
    const shape = (role: "ops_admin" | "super_admin" | "supplier") =>
      navSectionsForRole(role).map((section) => [
        section.label,
        section.groups.map((g) => g.label ?? g.id),
      ]);
    expect(shape("ops_admin")).toEqual([
      ["Desk", ["ops-top"]],
      ["Work", ["Work queue", "Field & delivery", "Express"]],
      ["Manage", ["People & shops", "Money", "Marketing", "Legal & privacy"]],
    ]);
    expect(shape("super_admin")).toEqual([
      ["Desk", ["admin-top"]],
      ["Work", ["Work queue", "Field & delivery", "Express"]],
      ["Manage", ["People & shops", "Catalogue", "Money", "Marketing"]],
      ["Platform", ["Legal & privacy", "System"]],
    ]);
    // The shop's rail is the phone app's four sections, with no headings.
    expect(shape("supplier")).toEqual([["", ["To do", "supplier-messages", "Money", "My shop"]]]);
  });

  it("never splits a heading: each section's groups are contiguous", () => {
    for (const groups of Object.values(ROLE_NAV_GROUPS)) {
      const labels = groups.map((g) => g.section);
      const seen = new Set<string>();
      labels.forEach((label, index) => {
        if (index > 0 && labels[index - 1] !== label) {
          expect(seen.has(label)).toBe(false);
        }
        seen.add(label);
      });
    }
  });

  it("keeps every page, in the same order, under some heading", () => {
    for (const role of ["ops_admin", "super_admin", "supplier"] as const) {
      const hrefs = navSectionsForRole(role).flatMap((section) =>
        section.groups.flatMap((g) => g.items.map((item) => item.href)),
      );
      expect(hrefs).toEqual(ROLE_NAV[role].map((item) => item.href));
    }
  });
});

describe("rail counts", () => {
  it("counts only rows with an existing source", () => {
    const counted = Object.fromEntries(
      Object.entries(ROLE_NAV).map(([role, items]) => [
        role,
        items.filter((item) => item.count).map((item) => `${item.id}:${item.count}`),
      ]),
    );
    expect(counted).toEqual({
      supplier: ["supplier-today:jobs-need-action", "supplier-chat:shop-chats-unread"],
      ops_admin: [
        "ops-orders:orders-waiting",
        "ops-chat:chat-unread",
        "ops-order-chats:order-chats-unread",
        "ops-quotes:quotes-waiting",
        "ops-finished-work:finished-work-waiting",
        "ops-listing-reviews:listing-reviews-waiting",
        "ops-product-setup:product-setup-waiting",
        "ops-colour-price-checks:colour-price-checks-waiting",
        "ops-issue-reports:issue-reports-new",
        "ops-rider-reviews:rider-reviews-waiting",
        "ops-escalations:escalations-open",
        "ops-shop-changes:shop-changes-needs-ops",
        "ops-early-access:early-access-waiting",
        "ops-shop-money:shop-money-open",
        "ops-refunds:refunds-waiting",
        "ops-cash:cash-topups-waiting",
        "ops-claims:claims-open",
        "ops-privacy-requests:privacy-requests-open",
      ],
      super_admin: [
        "admin-orders:orders-waiting",
        "admin-chat:chat-unread",
        "admin-order-chats:order-chats-unread",
        "admin-quotes:quotes-waiting",
        "admin-finished-work:finished-work-waiting",
        "admin-colour-price-checks:colour-price-checks-waiting",
        "admin-shop-changes:shop-changes-needs-ops",
        "admin-issue-reports:issue-reports-new",
        "admin-rider-reviews:rider-reviews-waiting",
        "admin-escalations:escalations-open",
        "admin-verification:signups-waiting",
        "admin-early-access:early-access-waiting",
        "admin-listing-reviews:listing-reviews-waiting",
        "admin-product-setup:product-setup-waiting",
        "admin-shop-money:shop-money-open",
        "admin-refunds:refunds-waiting",
        "admin-cash:cash-topups-waiting",
        "admin-privacy-requests:privacy-requests-open",
        "admin-tracker:tracker-needs-decision",
      ],
    });
  });

  it("sums a group's pages and marks it yellow only for order-blocking work", () => {
    const queue = group("ops_admin", "ops-queue");
    const counts: NavCounts = {
      "finished-work-waiting": 3,
      "listing-reviews-waiting": 2,
    };
    expect(groupCount(queue, counts)).toBe(5);
    expect(groupNeedsAttention(queue, counts)).toBe(true);
    expect(groupCountPhrase(queue, counts)).toBe("5 need action");

    expect(groupNeedsAttention(queue, { "listing-reviews-waiting": 2 })).toBe(false);
    expect(groupCount(group("ops_admin", "ops-field"), { "escalations-open": 1 })).toBe(
      1,
    );
    expect(groupCount(group("super_admin", "admin-system"), counts)).toBe(0);
  });

  it("keeps an open group's total only when it sums more than one row", () => {
    const queue = group("ops_admin", "ops-queue");
    expect(
      showOpenGroupTotal(queue, {
        "finished-work-waiting": 3,
        "listing-reviews-waiting": 2,
      }),
    ).toBe(true);
    expect(showOpenGroupTotal(queue, { "finished-work-waiting": 3 })).toBe(false);
    expect(
      showOpenGroupTotal(queue, {
        "finished-work-waiting": 3,
        "listing-reviews-waiting": 0,
      }),
    ).toBe(false);
  });

  it("hides zero: no count, no phrase, the bare label", () => {
    const queue = group("ops_admin", "ops-queue");
    const orders = group("ops_admin", "ops-top").items.find(
      (item) => item.id === "ops-orders",
    )!;
    const zero: NavCounts = {
      "orders-waiting": 0,
      "finished-work-waiting": 0,
      "listing-reviews-waiting": 0,
    };
    expect(itemCount(orders, zero)).toBe(0);
    expect(itemCountPhrase(orders, zero)).toBeNull();
    expect(groupCountPhrase(queue, zero)).toBeNull();
    expect(countedName("Queue", groupCountPhrase(queue, zero))).toBe("Queue");
    // Not read yet reads the same as zero.
    expect(groupCount(queue, {})).toBe(0);
  });

  it("caps the figure at 99+ and names the count after the label", () => {
    expect(compactCount(99)).toBe("99");
    expect(compactCount(100)).toBe("99+");
    const orders = group("ops_admin", "ops-top").items.find(
      (item) => item.id === "ops-orders",
    );
    const approvals = group("ops_admin", "ops-queue").items.find(
      (item) => item.id === "ops-listing-reviews",
    );
    expect(countedName("Orders", itemCountPhrase(orders!, { "orders-waiting": 3 }))).toBe(
      "Orders, 3 need action",
    );
    expect(itemCountPhrase(orders!, { "orders-waiting": 1 })).toBe("1 needs action");
    expect(itemCountPhrase(orders!, { "orders-waiting": 250 })).toBe("99+ need action");
    expect(itemCountPhrase(approvals!, { "listing-reviews-waiting": 4 })).toBe(
      "4 waiting for review",
    );
  });

  it("counts the Tracker's decisions as quiet, not order-blocking, work", () => {
    const system = group("super_admin", "admin-system");
    const tracker = system.items.find((item) => item.id === "admin-tracker")!;
    expect(
      countedName("Tracker", itemCountPhrase(tracker, { "tracker-needs-decision": 13 })),
    ).toBe("Tracker, 13 need a decision");
    expect(itemCountPhrase(tracker, { "tracker-needs-decision": 1 })).toBe(
      "1 needs a decision",
    );
    expect(groupCount(system, { "tracker-needs-decision": 13 })).toBe(13);
    expect(groupNeedsAttention(system, { "tracker-needs-decision": 13 })).toBe(false);
  });
});
