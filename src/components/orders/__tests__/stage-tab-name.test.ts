import { expect, it } from "vitest";

import { stageTabName } from "@/components/orders/OrdersQueue";

it("names a stage tab with its one count, and how many need Operations", () => {
  expect(stageTabName("Quality check", 1, 1)).toBe("Quality check: 1 order, 1 need you");
  expect(stageTabName("With the shop", 6, 3)).toBe("With the shop: 6 orders, 3 need you");
  expect(stageTabName("Finished", 18, 0)).toBe("Finished: 18 orders");
});
