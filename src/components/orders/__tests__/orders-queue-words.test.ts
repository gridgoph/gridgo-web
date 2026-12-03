import { expect, it } from "vitest";

import { stageTabName } from "@/components/orders/OrdersQueue";

it("names a stage tab with its one count, and how many need Operations", () => {
  expect(stageTabName("Quality check", 1, 1)).toBe("Quality check: 1 order, 1 need you");
  expect(stageTabName("With the shop", 6, 3)).toBe("With the shop: 6 orders, 3 need you");
  expect(stageTabName("Finished", 18, 0)).toBe("Finished: 18 orders");
});

it("folds empty Needs action groups into one closing line", async () => {
  const { nothingWaitingLine } = await import("@/components/orders/NeedsActionQueue");
  expect(nothingWaitingLine([])).toBeNull();
  expect(nothingWaitingLine(["confirm_payment", "review_finished"])).toBe(
    "Nothing to confirm or review.",
  );
  expect(nothingWaitingLine(["confirm_payment", "check_artwork", "assign_rider"])).toBe(
    "Nothing to confirm, check or dispatch.",
  );
  expect(
    nothingWaitingLine(["confirm_payment", "check_artwork", "review_finished", "assign_rider"]),
  ).toBe("Nothing needs you right now.");
});
