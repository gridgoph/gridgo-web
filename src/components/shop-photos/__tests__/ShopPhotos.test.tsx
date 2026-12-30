// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Owner from "@/app/supplier/shop-photos/page";
import { onForbidden } from "@/lib/api/client";
import { sendMultipart } from "@/lib/api/multipart";
import type { PortalRole, ShopSummary } from "@/lib/api/types";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { navForRole } from "@/lib/nav";
import { PhotoReviews } from "../PhotoReviews";

vi.stubGlobal("React", React);
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  notFound: () => null,
  useRouter: () => ({ replace }),
}));
vi.mock("@/lib/api/multipart", async (original) => ({
  ...(await original<typeof import("@/lib/api/multipart")>()),
  sendMultipart: vi.fn(),
}));
const request = vi.fn();
const upload = vi.mocked(sendMultipart);
const shop: ShopSummary = { id: "one", role: "owner", name: "Shop A", status: "active" };
const photo = {
  slot: "front",
  fileId: "file_front",
  status: "pending",
  reason: null,
  submittedAt: "2026-09-01T00:00:00Z",
  downloadUrl: "/private/front",
  downloadUrlExpiresAt: new Date(Date.now() + 250000).toISOString(),
  shopId: "one",
  shopName: "Shop A",
  version: 2,
};
const album = { shopId: "one", version: 2, photos: [photo] };
const image = new File(["fixture"], "photo.png", { type: "image/png" });
function select(slot = "Shopfront", file = image) {
  fireEvent.change(screen.getByLabelText(slot, { selector: "input" }), {
    target: { files: [file] },
  });
}
function hostedFile(id: string) {
  return {
    status: 201,
    text: JSON.stringify({ file: { purpose: "shop_photo", state: "ready", fileId: id } }),
  };
}
function owner(membership = shop, enabled = true) {
  return (
    <DesignPreview.Provider value={enabled ? "supplier" : null}>
      <ShopAccessProvider shop={membership}>
        <Owner />
      </ShopAccessProvider>
    </DesignPreview.Provider>
  );
}
function desk(
  role: "ops_admin" | "super_admin",
  preview: PortalRole | null = role,
  fenced = false,
  accountId?: string,
) {
  return (
    <DesignPreview.Provider value={preview}>
      <ShopAccessProvider accountId={accountId} shop={null}>
        <TestOperationsProvider value={fenced}>
          <PhotoReviews role={role} />
        </TestOperationsProvider>
      </ShopAccessProvider>
    </DesignPreview.Provider>
  );
}
beforeEach(() => {
  history.replaceState({}, "", "/supplier/shop-photos");
  vi.stubGlobal("fetch", request);
  URL.createObjectURL = vi.fn(() => "blob:fixture");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  request.mockReset();
  upload.mockReset();
  replace.mockReset();
});
it("guards direct links and exposes only the matching preview navigation", () => {
  for (const role of ["ops_admin", "super_admin", "supplier"] as const) {
    expect(navForRole(role).some((i) => i.icon === "shop-photos")).toBe(false);
    expect(
      navForRole(role, { designPreview: true }).some((i) => i.icon === "shop-photos"),
    ).toBe(true);
  }
  expect(
    navForRole("ops_admin", { designPreview: true, testOperations: true }).some(
      (i) => i.icon === "shop-photos",
    ),
  ).toBe(false);
  expect(
    navForRole("supplier", { designPreview: true, shopManager: true }).some(
      (i) => i.icon === "shop-photos",
    ),
  ).toBe(false);
  render(owner(shop, false));
  render(owner({ ...shop, role: "manager" }));
  render(owner({ ...shop, role: "staff" }));
  render(owner({ ...shop, worker: { pinStaffId: "pin", role: "staff", name: "Staff" } }));
  render(desk("ops_admin", null));
  render(desk("ops_admin", "ops_admin", true));
  render(desk("super_admin", "ops_admin"));
  expect(request).not.toHaveBeenCalled();
});
it("requires a front, validates files, uploads separately, then patches only changed slots and returns home", async () => {
  history.replaceState({}, "", "/supplier/shop-photos?setup=photo");
  request
    .mockResolvedValueOnce(Response.json({ ...album, photos: [] }))
    .mockResolvedValueOnce(Response.json(album));
  upload
    .mockResolvedValueOnce(hostedFile("front_id"))
    .mockResolvedValueOnce(hostedFile("in_id"));
  render(owner());
  const save = await screen.findByText("Save");
  select("Inside");
  expect(save).toBeDisabled();
  select("Shopfront", new File(["x"], "bad.gif", { type: "image/gif" }));
  expect(screen.getByRole("alert")).toHaveTextContent("JPEG");
  select();
  fireEvent.click(save);
  expect(await screen.findByText("In review")).toBeVisible();
  expect(upload).toHaveBeenCalledTimes(2);
  for (const [url, form, headers] of upload.mock.calls) {
    expect(url).toMatch(/\/files$/);
    expect(form.get("purpose")).toBe("shop_photo");
    expect(form.get("file")).toBeInstanceOf(File);
    expect(headers).toMatchObject({
      "X-GRIDGO-Role": "supplier",
      "X-GRIDGO-Shop-Id": "one",
    });
  }
  for (const [url, init] of request.mock.calls) {
    expect(url).toMatch(/\/me\/shop-photos$/);
    expect(init.headers).toMatchObject({
      "X-GRIDGO-Role": "supplier",
      "X-GRIDGO-Shop-Id": "one",
    });
  }
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    expectedVersion: 2,
    front: "front_id",
    inside: "in_id",
  });
  expect(replace).toHaveBeenCalledWith("/supplier/dashboard");
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2));
});
it("keeps the approved map thumbnail alongside correction feedback, then requires a reload on conflict", async () => {
  const photos = [
    { ...photo, status: "approved", downloadUrl: "/old" },
    { ...photo, status: "rejected", reason: "Include the sign." },
  ];
  request
    .mockResolvedValueOnce(Response.json({ ...album, photos }))
    .mockResolvedValueOnce(Response.json({ error: "shop_photos_stale" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json(album));
  render(owner());
  expect(await screen.findByText("Include the sign.")).toBeVisible();
  expect(screen.getAllByRole("img").map((el) => el.getAttribute("src"))).toEqual([
    "/private/front",
    "/old",
  ]);
  fireEvent.click(screen.getByLabelText("Remove Shopfront"));
  fireEvent.click(screen.getByText("Save"));
  const reload = await screen.findByText("Reload photos");
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    expectedVersion: 2,
    front: null,
  });
  expect(screen.queryByText("Save")).toBeNull();
  fireEvent.click(reload);
  expect(await screen.findByText("In review")).toBeVisible();
  expect(screen.queryByText("Include the sign.")).toBeNull();
});
it("wipes private images and notifies the role gate on an upload withdrawal", async () => {
  const denied = vi.fn();
  const stop = onForbidden(denied);
  try {
    request.mockResolvedValueOnce(Response.json(album));
    upload.mockResolvedValueOnce({
      status: 404,
      text: JSON.stringify({ error: "not_found" }),
    });
    render(owner());
    await screen.findByText("In review");
    select();
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Shop photos unavailable")).toBeVisible();
    expect(screen.queryByRole("img")).toBeNull();
    expect(denied).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledOnce();
  } finally {
    stop();
  }
});
it("does not patch or start another upload after a shop switch", async () => {
  const pending = Promise.withResolvers<ReturnType<typeof hostedFile>>();
  request
    .mockResolvedValueOnce(Response.json(album))
    .mockResolvedValueOnce(Response.json({ ...album, shopId: "two", photos: [] }));
  upload.mockReturnValueOnce(pending.promise);
  const view = render(owner());
  await screen.findByText("In review");
  select();
  select("Inside");
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  view.rerender(owner({ ...shop, id: "two" }));
  await act(async () => pending.resolve(hostedFile("old")));
  expect(upload.mock.calls[0][3].aborted).toBe(true);
  expect(upload).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("img")).toBeNull();
});
it.each(["ops_admin", "super_admin"] as const)(
  "checks the image and sends a versioned decision as %s before refetching",
  async (role) => {
    history.replaceState(
      {},
      "",
      role === "ops_admin" ? "/ops/shop-photos" : "/admin/shop-photos",
    );
    request
      .mockResolvedValueOnce(Response.json({ photos: [photo] }))
      .mockResolvedValueOnce(Response.json(album))
      .mockResolvedValueOnce(Response.json({ photos: [] }));
    render(desk(role));
    const approve = await screen.findByText("Approve photo");
    expect(approve).toBeDisabled();
    fireEvent.load(screen.getByRole("img"));
    if (role === "ops_admin") {
      fireEvent.click(screen.getByText("Request changes"));
      const send = screen.getByText("Send feedback");
      expect(send).toBeDisabled();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "  Show the door. " },
      });
      fireEvent.click(send);
    } else fireEvent.click(approve);
    expect(await screen.findByText("No photos waiting")).toBeVisible();
    const [url, init] = request.mock.calls[1];
    expect(url).toMatch(/\/ops\/shop-photos\/file_front$/);
    expect(init.method).toBe("PATCH");
    expect(init.headers["X-GRIDGO-Role"]).toBe(role);
    expect(init.headers["X-GRIDGO-Shop-Id"]).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual(
      role === "ops_admin"
        ? { expectedVersion: 2, status: "rejected", reason: "Show the door." }
        : { expectedVersion: 2, status: "approved" },
    );
    expect(request.mock.calls[2][0]).toMatch(/\/ops\/shop-photos$/);
  },
);
it("uses initials for expired or failed images and erases the review when access is withdrawn", async () => {
  request.mockResolvedValueOnce(
    Response.json({
      photos: [
        { ...photo, downloadUrlExpiresAt: "2020-01-01" },
        { ...photo, fileId: "next" },
      ],
    }),
  );
  const view = render(desk("ops_admin"));
  expect(await screen.findByText("SA")).toBeVisible();
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByText("Next"));
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByText("SA")).toBeVisible();
  expect(screen.getByText("Approve photo")).toBeDisabled();
  view.rerender(desk("ops_admin", null));
  expect(screen.queryByText("Shop A")).toBeNull();
});

it("re-reads a stale decision without replaying it, and wipes the next photo on withdrawal", async () => {
  history.replaceState({}, "", "/ops/shop-photos");
  request
    .mockResolvedValueOnce(Response.json({ photos: [photo] }))
    .mockResolvedValueOnce(Response.json({ error: "shop_photos_stale" }, { status: 409 }))
    .mockResolvedValueOnce(
      Response.json({
        photos: [{ ...photo, version: 3, shopName: "Shop B", fileId: "next" }],
      }),
    )
    .mockResolvedValueOnce(Response.json({ error: "not_found" }, { status: 404 }));
  render(desk("ops_admin"));
  fireEvent.load(await screen.findByRole("img"));
  fireEvent.click(screen.getByText("Approve photo"));
  expect(await screen.findByText("Shop B")).toBeVisible();
  expect(screen.getByText(/This photo changed/)).toBeVisible();
  expect(request).toHaveBeenCalledTimes(3);
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Approve photo"));
  expect(await screen.findByText("Shop photos unavailable")).toBeVisible();
  expect(screen.queryByText("Shop B")).toBeNull();
  expect(screen.queryByRole("img")).toBeNull();
});

it("allows moderation when the selected photo has already loaded from cache", async () => {
  const complete = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  const width = vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(640);
  try {
    request.mockResolvedValueOnce(Response.json({ photos: [photo] }));
    render(desk("ops_admin"));
    expect(await screen.findByText("Approve photo")).toBeEnabled();
  } finally {
    complete.mockRestore();
    width.mockRestore();
  }
});

it.each([415, 422] as const)(
  "names the failing slot when a multi-photo upload returns %i",
  async (status) => {
    request.mockResolvedValueOnce(Response.json({ ...album, photos: [] }));
    upload
      .mockResolvedValueOnce(hostedFile("front_id"))
      .mockResolvedValueOnce({
        status,
        text: JSON.stringify({ error: "invalid_shop_photo" }),
      });
    render(owner());
    await screen.findByText("Save");
    select("Shopfront");
    select("Inside");
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Inside photo could not be read. Choose another JPEG, PNG or WebP.",
    );
    expect(request).toHaveBeenCalledOnce();
  },
);

it("keeps selected photo and typed feedback across refresh for the same pending version, requiring a loaded image", async () => {
  history.replaceState({}, "", "/ops/shop-photos");
  const second = {
    ...photo,
    shopId: "two",
    shopName: "Shop B",
    fileId: "file_second",
    version: 4,
    downloadUrl: "/private/second-old",
  };
  const secondFresh = {
    ...second,
    downloadUrl: "/private/second-fresh",
    downloadUrlExpiresAt: new Date(Date.now() + 250000).toISOString(),
  };
  request
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }))
    .mockResolvedValueOnce(Response.json({ photos: [photo, secondFresh] }))
    .mockResolvedValueOnce(Response.json(album))
    .mockResolvedValueOnce(Response.json({ photos: [photo] }));
  render(desk("ops_admin", "ops_admin", false, "ops-1"));
  await screen.findByText("Shop A");
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText("Shop B")).toBeVisible();
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Hide the phone number." },
  });
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("Shop B")).toBeVisible();
  expect(screen.getByText("2 of 2 · Oldest first")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Hide the phone number.");
  const send = screen.getByText("Send feedback");
  expect(send).toBeDisabled();
  fireEvent.load(screen.getByRole("img"));
  expect(send).toBeEnabled();
  fireEvent.click(send);
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  const [url, init] = request.mock.calls[2];
  expect(url).toMatch(/\/ops\/shop-photos\/file_second$/);
  expect(JSON.parse(init.body)).toEqual({
    expectedVersion: 4,
    status: "rejected",
    reason: "Hide the phone number.",
  });
});

it("keeps feedback across a transient refresh failure and retry, but clears it on access refusal", async () => {
  history.replaceState({}, "", "/ops/shop-photos");
  const second = {
    ...photo,
    shopId: "two",
    shopName: "Shop B",
    fileId: "file_second",
    version: 4,
  };
  request
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }))
    .mockResolvedValueOnce(Response.json({ error: "server_error" }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        photos: [photo, { ...second, downloadUrl: "/private/second-retry" }],
      }),
    )
    .mockResolvedValueOnce(Response.json({ error: "not_found" }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }));
  render(desk("ops_admin", "ops_admin", false, "ops-1"));
  await screen.findByText("Shop A");
  fireEvent.click(screen.getByText("Next"));
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Keep this after retry." },
  });
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("Shop photos unavailable")).toBeVisible();
  expect(screen.queryByText("Shop B")).toBeNull();
  fireEvent.click(screen.getByText("Try again"));
  expect(await screen.findByText("Shop B")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Keep this after retry.");
  expect(screen.getByText("Send feedback")).toBeDisabled();
  fireEvent.load(screen.getByRole("img"));
  expect(screen.getByText("Send feedback")).toBeEnabled();

  // An access refusal wipes selection and feedback before any retry.
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("Shop photos unavailable")).toBeVisible();
  expect(screen.queryByText("Shop B")).toBeNull();
  fireEvent.click(screen.getByText("Try again"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("disables decisions when the expiry timer fires while typing, and blocks decide if expiry passes before the timer", async () => {
  history.replaceState({}, "", "/ops/shop-photos");
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-09-01T00:00:00Z"));
    const expiring = {
      ...photo,
      shopId: "two",
      shopName: "Shop B",
      fileId: "file_expiring",
      version: 4,
      downloadUrlExpiresAt: "2026-09-01T00:01:00Z",
    };
    const refreshed = {
      ...expiring,
      downloadUrl: "/private/fresh",
      downloadUrlExpiresAt: "2026-09-01T00:05:00Z",
    };
    request
      .mockResolvedValueOnce(Response.json({ photos: [expiring] }))
      .mockResolvedValueOnce(Response.json({ photos: [refreshed] }));
    render(desk("ops_admin", "ops_admin", false, "ops-1"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.load(screen.getByRole("img"));
    fireEvent.click(screen.getByText("Request changes"));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Blur the face." },
    });
    expect(screen.getByText("Send feedback")).toBeEnabled();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("SB")).toBeVisible();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("Blur the face.");
    expect(screen.getByText("Send feedback")).toBeDisabled();

    fireEvent.click(screen.getByText("Refresh"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole("textbox")).toHaveValue("Blur the face.");
    expect(screen.getByText("Send feedback")).toBeDisabled();
    fireEvent.load(screen.getByRole("img"));
    expect(screen.getByText("Send feedback")).toBeEnabled();

    // Simulate a late timer where wall-clock time passed expiry before the callback ran.
    const now = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2026-09-01T00:06:00Z"));
    try {
      fireEvent.click(screen.getByText("Send feedback"));
      expect(screen.getByText("Send feedback")).toBeDisabled();
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  } finally {
    vi.useRealTimers();
  }
});

it("resets selected photo and typed feedback on version change, owner removal, item switch, account or role switch, and preview withdrawal", async () => {
  history.replaceState({}, "", "/ops/shop-photos");
  const second = {
    ...photo,
    shopId: "two",
    shopName: "Shop B",
    fileId: "file_second",
    version: 4,
  };
  request
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }))
    .mockResolvedValueOnce(
      Response.json({ photos: [photo, { ...second, version: 5 }] }),
    )
    .mockResolvedValueOnce(Response.json({ photos: [photo] }))
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }))
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }))
    .mockResolvedValueOnce(Response.json({ photos: [photo, second] }));
  const view = render(desk("ops_admin", "ops_admin", false, "ops-1"));
  await screen.findByText("Shop A");
  fireEvent.click(screen.getByText("Next"));
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Old version note" },
  });
  // Version bump on refresh drops selection and feedback and explains why.
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.getByText(/This photo changed/)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();

  // Owner removing the selected photo before refresh drops feedback and explains why.
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText("Shop B")).toBeVisible();
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Removed photo note" },
  });
  fireEvent.click(screen.getByText("Refresh"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.getByText(/This photo changed/)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();

  // Switching account resets typed feedback.
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Account 1 note" },
  });
  view.rerender(desk("ops_admin", "ops_admin", false, "ops-2"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();

  // Moving to another item clears feedback.
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Item A note" },
  });
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText("Shop B")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();

  // Switching role resets selection and feedback.
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Ops note" },
  });
  view.rerender(desk("super_admin", "super_admin", false, "ops-2"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();

  // Withdrawing preview and re-entering resets selection and feedback.
  fireEvent.click(screen.getByText("Next"));
  fireEvent.load(screen.getByRole("img"));
  fireEvent.click(screen.getByText("Request changes"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Before withdrawal" },
  });
  view.rerender(desk("super_admin", null, false, "ops-2"));
  expect(screen.queryByText("Shop B")).toBeNull();
  view.rerender(desk("super_admin", "super_admin", false, "ops-2"));
  expect(await screen.findByText("Shop A")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});
