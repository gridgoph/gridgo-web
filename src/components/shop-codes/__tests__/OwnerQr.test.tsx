// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MyShopQrPage from "@/app/supplier/my-shop-qr/page";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { setTokenProvider } from "@/lib/api/client";
import type { ShopSummary } from "@/lib/api/types";
import { saveBlob } from "@/lib/file-save";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ notFound: () => null }));
vi.mock("@/lib/file-save", () => ({ saveBlob: vi.fn() }));

const request = vi.fn();
const shopCode = {
  code: "SP-0123",
  shopId: "one",
  shopName: "Shop A",
  paused: false,
  version: 4,
  url: "https://gridgo.talasora.com/s/SP-0123",
  signStatus: "not_ordered",
  stats: { scansThisWeek: 42, orders: 17, newUsers: 9 },
};
const owner: ShopSummary = { id: "one", role: "owner", status: "active", name: "Shop A" };

function page(shop: ShopSummary | null, enabled = true) {
  return (
    <DesignPreview.Provider value={enabled ? "supplier" : null}>
      <ShopAccessProvider shop={shop}>
        <MyShopQrPage />
      </ShopAccessProvider>
    </DesignPreview.Provider>
  );
}

beforeEach(() => {
  history.replaceState({}, "", "/supplier/my-shop-qr");
  vi.stubGlobal("fetch", request);
  setTokenProvider(() => "test");
});
afterEach(() => {
  cleanup();
  request.mockReset();
  vi.clearAllMocks();
  setTokenProvider(() => null);
});

it("keeps direct links closed to non-testers, uncertain shops, team and PIN workers", () => {
  render(page(owner, false));
  render(page(null));
  render(page({ ...owner, status: "pending" }));
  render(page({ ...owner, role: "manager" }));
  render(page({ ...owner, role: "staff" }));
  render(page({ ...owner, worker: { pinStaffId: "pin", name: "Staff", role: "staff" } }));
  expect(request).not.toHaveBeenCalled();
});

it("discards the previous shop and refuses links with extra data", async () => {
  request
    .mockResolvedValueOnce(Response.json({ shopCode }))
    .mockResolvedValueOnce(
      Response.json({
        shopCode: { ...shopCode, shopId: "two", url: shopCode.url + "?id=two" },
      }),
    );
  const view = render(page(owner));
  expect(await screen.findByText(shopCode.code)).toBeVisible();
  view.rerender(page({ ...owner, id: "two" }));
  expect(screen.queryByText(shopCode.code)).toBeNull();
  expect(await screen.findByText("Try again")).toBeVisible();
});

it("ties both print formats and the sign request to the selected shop and recovers failures", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(Response.json({ shopCode }))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(new Response("pdf"))
    .mockResolvedValueOnce(new Response("svg"))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ shopCode: { ...shopCode, signStatus: "requested" } }),
    );
  render(page(owner));
  expect(await screen.findByText(shopCode.code)).toBeVisible();
  for (const count of [42, 17, 9]) expect(screen.getByText(String(count))).toBeVisible();
  await user.click(screen.getByText("Download for printing"));
  await user.click(await screen.findByText("Download PDF"));
  expect(await screen.findByText(/Download failed/)).toBeVisible();
  await user.click(screen.getByText("Download PDF"));
  await user.click(screen.getByText("Download SVG"));
  expect(saveBlob).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[2][0]).toMatch(/\/me\/shop-code\/sign.pdf$/);
  expect(request.mock.calls[3][0]).toMatch(/\/me\/shop-code\/sign.svg$/);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const order = screen.getByText("Order an official GRIDGO sign");
  await user.click(order);
  expect(await screen.findByText(/Could not confirm/)).toBeVisible();
  await user.click(order);
  expect(await screen.findByText(/Official sign · Requested/)).toBeVisible();
  expect(order).not.toBeInTheDocument();
  expect(request.mock.calls[5][0]).toMatch(/\/me\/shop-code\/sign$/);
  expect(request.mock.calls[5][1].method).toBe("POST");
  for (const [, init] of request.mock.calls)
    expect(init.headers).toMatchObject({
      Authorization: "Bearer test",
      "X-GRIDGO-Role": "supplier",
      "X-GRIDGO-Shop-Id": "one",
    });
});
