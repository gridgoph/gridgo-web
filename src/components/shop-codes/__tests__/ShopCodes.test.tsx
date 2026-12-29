// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DesignPreview } from "@/lib/auth/design-preview";
import { setTokenProvider } from "@/lib/api/client";
import { saveBlob } from "@/lib/file-save";
import { ShopCodes } from "../ShopCodes";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("next/navigation", () => ({ notFound: () => null }));
vi.mock("@/lib/file-save", () => ({ saveBlob: vi.fn() }));

const request = vi.fn();
const code = {
  code: "SP-0011",
  shopId: "one",
  shopName: "Shop A",
  paused: false,
  version: 4,
  signStatus: "requested",
  targetShopId: "one",
  targetShopName: "Shop A",
  stats: { scansThisWeek: 42, orders: 17, newUsers: 9 },
};
const shopCodes = [
  code,
  {
    ...code,
    code: "SP-0012",
    shopId: "two",
    shopName: "Shop B",
    signStatus: "installed",
  },
];
const manage = async () =>
  (await screen.findAllByRole("button", { name: "Manage SP-0011" }))[0];
function desk(role: "super_admin" | "ops_admin" = "super_admin") {
  history.replaceState(
    {},
    "",
    role === "super_admin" ? "/admin/shop-codes" : "/ops/shop-codes",
  );
  render(
    <DesignPreview.Provider value={role}>
      <ShopCodes role={role} />
    </DesignPreview.Provider>,
  );
}
beforeEach(() => {
  vi.stubGlobal("fetch", request);
  setTokenProvider(() => "test");
});
afterEach(() => {
  cleanup();
  request.mockReset();
  vi.clearAllMocks();
  setTokenProvider(() => null);
});

it("does not mount a direct link without a matching preview", () => {
  render(<ShopCodes role="super_admin" />);
  render(
    <DesignPreview.Provider value="ops_admin">
      <ShopCodes role="super_admin" />
    </DesignPreview.Provider>,
  );
  expect(request).not.toHaveBeenCalled();
});

it("recovers a list failure and gives Operations only authenticated downloads", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ shopCodes }))
    .mockResolvedValueOnce(new Response("all"))
    .mockResolvedValueOnce(new Response("svg"));
  desk("ops_admin");
  await user.click(await screen.findByText("Try again"));
  await user.click(await screen.findByText("Download all signs"));
  expect(request.mock.calls[2][0]).toMatch(/\/ops\/shop-codes\/signs.pdf$/);
  expect(request.mock.calls[2][1].headers).toMatchObject({
    Authorization: "Bearer test",
    "X-GRIDGO-Role": "ops_admin",
  });
  await user.click(screen.getByText("Sign installed 1"));
  expect(screen.queryByText(code.code)).toBeNull();
  await user.click(screen.getByText("No sign yet 1"));
  await user.click(screen.getAllByText("View sign")[0]);
  expect(screen.queryByText("Save changes")).toBeNull();
  await user.click(await screen.findByText("Download SVG"));
  expect(request.mock.calls[3][0]).toMatch(/\/ops\/shop-codes\/SP-0011\/sign.svg$/);
  expect(saveBlob).toHaveBeenCalledTimes(2);
});

it("requires a change and a reason and sends the displayed version", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(Response.json({ shopCodes }))
    .mockResolvedValueOnce(
      Response.json({ shopCode: { ...code, paused: true, version: 5 } }),
    );
  desk();
  await user.click(await manage());
  await user.click(screen.getByRole("switch"));
  await user.selectOptions(screen.getByLabelText(/Point code to/), "two");
  await user.selectOptions(screen.getByLabelText(/Sign status/), "printing");
  const reason = screen.getByRole("textbox");
  await user.type(reason, "  ");
  expect(screen.getByText("Save changes")).toBeDisabled();
  await user.type(reason, "Moved ");
  await user.click(screen.getByText("Save changes"));
  expect(await screen.findByText(/Changes saved/)).toBeVisible();
  expect(request.mock.calls[1][0]).toMatch(/\/ops\/shop-codes\/SP-0011$/);
  expect(request.mock.calls[1][1].method).toBe("PATCH");
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    paused: true,
    signStatus: "printing",
    targetShopId: "two",
    expectedVersion: 4,
    reason: "Moved",
  });
});

it.each(["reload", "escape", "close"])("reloads a stale code after %s", async (exit) => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(Response.json({ shopCodes }))
    .mockResolvedValueOnce(Response.json({ error: "shop_code_stale" }, { status: 409 }))
    .mockResolvedValueOnce(
      Response.json({ shopCodes: [{ ...code, paused: true, version: 5 }] }),
    );
  desk();
  await user.click(await manage());
  await user.click(screen.getByRole("switch"));
  await user.type(screen.getByRole("textbox"), "Repair");
  await user.click(screen.getByText("Save changes"));
  const reload = await screen.findByText("Reload codes");
  if (exit === "escape") await user.keyboard("{Escape}");
  else if (exit === "close") await user.click(screen.getByRole("button", { name: /close/i }));
  else await user.click(reload);
  await waitFor(() => expect(screen.getAllByText("Paused").length).toBeGreaterThan(0));
  expect(request).toHaveBeenCalledTimes(3);
});
