import { expect, it } from "vitest";

import { filterDispatchOrders } from "@/app/ops/_lib/dispatch";
import { buildOverviewBuckets, pickOverviewNextAction } from "@/app/ops/_lib/overview";
import { counterPickup } from "@/test/counter-pickup";

const ready = counterPickup({ state: "ready_for_dispatch" });
const delivery = counterPickup({
  id: "ord_delivery",
  state: "ready_for_dispatch",
  fulfillmentMode: "delivery",
});
const office = counterPickup({
  id: "ord_office",
  state: "ready_for_dispatch",
  orderType: undefined,
  payoutPlanVersion: 2,
});

it("leaves a counter pickup off the dispatch board and keeps orders a rider carries", () => {
  expect(filterDispatchOrders([ready, delivery, office]).map((o) => o.id)).toEqual([
    "ord_delivery",
    "ord_office",
  ]);
});

it("never makes assigning a rider the next action for a counter pickup", () => {
  expect(pickOverviewNextAction([ready])?.title).not.toBe("Assign a rider");
  expect(pickOverviewNextAction([ready, delivery])).toMatchObject({
    title: "Assign a rider",
    orderId: "ord_delivery",
  });
});

it("counts a ready counter pickup at the shop, not with the riders", () => {
  const count = (id: string) => buildOverviewBuckets([ready]).find((b) => b.id === id)!;
  expect(count("out_for_delivery")).toMatchObject({ count: 0, urgent: false });
  expect(count("in_production").count).toBe(1);
});
