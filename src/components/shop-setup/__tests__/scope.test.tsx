// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { DesignPreview } from "@/lib/auth/design-preview";
import type { ShopSummary } from "@/lib/api/types";
import { sendMultipart } from "@/lib/api/multipart";
import Hours from "@/app/supplier/shop-hours/page";
import Payout from "@/app/supplier/payout-account/page";
vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/lib/api/multipart", async (original) => ({
  ...(await original<typeof import("@/lib/api/multipart")>()),
  sendMultipart: vi.fn(),
}));
const request = vi.fn();
const upload = vi.mocked(sendMultipart);
const hours = {
  version: 3,
  isOpenNow: true,
  schedule: {
    week: [1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      opensMinute: 480,
      closesMinute: 1080,
    })),
  },
};
const account = (supplierId: string) => ({
  supplierId,
  provider: "other",
  accountName: "Shop " + supplierId,
  version: 4,
  qr: { fileId: "qr-" + supplierId },
});
const image = new File(["fixture"], "qr.png", { type: "image/png" });
function editor(
  child: React.ReactNode,
  id = "one",
  accountId = "login",
  role: ShopSummary["role"] = "owner",
) {
  return (
    <DesignPreview.Provider value="supplier">
      <ShopAccessProvider
        accountId={accountId}
        shop={{ id, role, name: id, status: "active" }}
      >
        {child}
      </ShopAccessProvider>
    </DesignPreview.Provider>
  );
}
beforeEach(() => {
  vi.stubGlobal("fetch", request);
  request.mockImplementation(async (url: string, init: RequestInit) => {
    const shopId = (init.headers as Record<string, string>)["X-GRIDGO-Shop-Id"];
    if (url.endsWith("/me/shop-hours")) return Response.json({ hours });
    if (url.endsWith("/me/payout-account"))
      return Response.json({ payoutAccount: account(shopId) });
    if (url.endsWith("/download-url")) return Response.json({ url: "/signed/" + shopId });
    return Response.json({});
  });
});
afterEach(() => {
  cleanup();
  request.mockReset();
  upload.mockReset();
  replace.mockReset();
});
function calls(path: string) {
  return request.mock.calls.filter(([url]) => url.endsWith(path)).map(([, init]) => init);
}
function pick() {
  fireEvent.change(screen.getByLabelText("Replace the QR", { selector: "input" }), {
    target: { files: [image] },
  });
}
it("accepts the suggested week without an artificial edit only for a guided owner", async () => {
  history.replaceState({}, "", "/supplier/shop-hours");
  const page = render(editor(<Hours />));
  await screen.findByText("Change weekly hours");
  expect(screen.queryByText("Use these hours")).toBeNull();
  history.replaceState({}, "", "/supplier/shop-hours?setup=hours");
  page.rerender(editor(<Hours />, "one", "login", "manager"));
  await screen.findByText("Change weekly hours");
  expect(screen.queryByText("Use these hours")).toBeNull();
  page.rerender(editor(<Hours />));
  fireEvent.click(await screen.findByText("Use these hours"));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/supplier/dashboard"));
  const patch = calls("/me/shop-hours").at(-1);
  expect(patch.method).toBe("PATCH");
  expect(patch.headers["X-GRIDGO-Shop-Id"]).toBe("one");
  expect(JSON.parse(patch.body)).toMatchObject({ expectedVersion: 3, schedule: hours.schedule });
});

it("drops an unsaved week on shop change and pins a guided hours save to the new selection", async () => {
  history.replaceState({}, "", "/supplier/shop-hours?setup=hours");
  const page = render(editor(<Hours />));
  fireEvent.click(await screen.findByText("Change weekly hours"));
  fireEvent.click(await screen.findByRole("button", { name: "Sunday" }));
  page.rerender(editor(<Hours />, "two"));
  expect(screen.queryByText("Save weekly hours")).toBeNull();
  fireEvent.click(await screen.findByText("Change weekly hours"));
  fireEvent.click(await screen.findByRole("button", { name: "Sunday" }));
  fireEvent.click(screen.getByText("Save weekly hours"));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/supplier/dashboard"));
  const requests = calls("/me/shop-hours");
  expect(requests.map((init) => init.headers["X-GRIDGO-Shop-Id"])).toEqual([
    "one",
    "two",
    "two",
  ]);
  expect(requests[2].method).toBe("PATCH");
  expect(JSON.parse(requests[2].body).expectedVersion).toBe(3);
});

it("pins both QR reads, multipart upload and versioned save, and clears account and membership drafts", async () => {
  history.replaceState({}, "", "/supplier/payout-account?setup=payoutQr");
  const page = render(editor(<Payout />));
  const input = await screen.findByDisplayValue("Shop one");
  fireEvent.change(input, { target: { value: "private draft" } });
  page.rerender(editor(<Payout />, "one", "other"));
  expect(screen.queryByDisplayValue("private draft")).toBeNull();
  await screen.findByDisplayValue("Shop one");
  page.rerender(editor(<Payout />, "one", "other", "manager"));
  expect(screen.queryByDisplayValue("Shop one")).toBeNull();
  expect(calls("/me/payout-account")).toHaveLength(2);
  page.rerender(editor(<Payout />, "two"));
  await screen.findByDisplayValue("Shop two");
  upload.mockResolvedValueOnce({
    status: 201,
    text: JSON.stringify({
      file: { fileId: "new", state: "ready", purpose: "supplier_payout_qr" },
    }),
  });
  pick();
  await waitFor(() => expect(calls("/files/new/download-url")).toHaveLength(1));
  expect(upload.mock.calls[0][2]["X-GRIDGO-Shop-Id"]).toBe("two");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/supplier/dashboard"));
  expect(
    calls("/me/payout-account").map((init) => init.headers["X-GRIDGO-Shop-Id"]),
  ).toEqual(["one", "one", "two", "two"]);
  expect(calls("/files/qr-two/download-url")[0].headers["X-GRIDGO-Shop-Id"]).toBe("two");
  expect(calls("/files/new/download-url")[0].headers["X-GRIDGO-Shop-Id"]).toBe("two");
  const patch = calls("/me/payout-account").at(-1);
  expect(patch.headers["If-Match"]).toBe("4");
  expect(JSON.parse(patch.body)).toEqual({ expectedVersion: 4, qrFileId: "new" });
});

it("aborts the old QR transfer on a switch and never adopts a late upload", async () => {
  history.replaceState({}, "", "/supplier/payout-account?setup=payoutQr");
  const page = render(editor(<Payout />));
  await screen.findByDisplayValue("Shop one");
  const pending = Promise.withResolvers<{ status: number; text: string }>();
  upload.mockReturnValueOnce(pending.promise);
  pick();
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  page.rerender(editor(<Payout />, "two"));
  expect(upload.mock.calls[0][3].aborted).toBe(true);
  await act(async () =>
    pending.resolve({ status: 201, text: JSON.stringify({ file: { fileId: "old" } }) }),
  );
  await screen.findByDisplayValue("Shop two");
  expect(calls("/files/old/download-url")).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  expect(replace).not.toHaveBeenCalled();
});
it("refuses a foreign receiving account before requesting its QR", async () => {
  request.mockImplementation(async () =>
    Response.json({ payoutAccount: account("elsewhere") }),
  );
  render(editor(<Payout />));
  await screen.findByText("Retry");
  expect(screen.queryByDisplayValue("Shop elsewhere")).toBeNull();
  expect(calls("/download-url")).toHaveLength(0);
});
