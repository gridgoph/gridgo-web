import { afterEach, expect, it, vi } from "vitest";
import { enterExpressPickupCode, setTokenProvider } from "@/lib/api/client";

afterEach(() => {
  vi.unstubAllGlobals();
  setTokenProvider(() => null);
});

function stubFetch() {
  const fetch = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const body = (fetch: ReturnType<typeof stubFetch>, call = 0) =>
  JSON.parse(String((fetch.mock.calls[call] as unknown as [string, RequestInit])[1].body));

it("sends cashReceived only for a counter-cash hand-over", async () => {
  const fetch = stubFetch();
  await enterExpressPickupCode("ord_1", "012345");
  await enterExpressPickupCode("ord_1", "012345", { cashReceived: false });
  await enterExpressPickupCode("ord_1", "012345", { cashReceived: true });
  expect(String((fetch.mock.calls[0] as unknown as [string])[0])).toContain("/orders/ord_1/express/pickup");
  expect(body(fetch, 0)).toEqual({ code: "012345" });
  expect(body(fetch, 1)).toEqual({ code: "012345" });
  expect(body(fetch, 2)).toEqual({ code: "012345", cashReceived: true });
});
