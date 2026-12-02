// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { TopShopStickerList } from "@/lib/api/top-shop-stickers";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);

const api = vi.hoisted(() => ({
  listTopShopStickers: vi.fn(),
  deliverTopShopSticker: vi.fn(),
}));
vi.mock("@/lib/api/top-shop-stickers", () => api);

const { StickersDesk } = await import("@/components/top-shop-stickers/StickersDesk");

const dialog = () => within(screen.getByRole("alertdialog"));

function list(patch: Partial<TopShopStickerList> = {}): TopShopStickerList {
  return {
    month: "2026-10",
    closedAt: "2026-11-01T00:00:00.000Z",
    stickers: [
      {
        supplierId: "sup_a",
        name: "Alpha Print",
        printerType: "shop",
        month: "2026-10",
        status: "delivered",
        deliveredAt: "2026-11-02T02:00:00.000Z",
        deliveredBy: "user_ops",
      },
      {
        supplierId: "sup_b",
        name: "Barangay Press",
        printerType: "home",
        month: "2026-10",
        status: "pending",
        deliveredAt: null,
        deliveredBy: null,
      },
    ],
    ...patch,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Top Shop stickers", () => {
  it("lists stickers still to deliver first and links the shop", async () => {
    api.listTopShopStickers.mockResolvedValue(list());
    render(<StickersDesk tree="ops" />);

    const pending = await screen.findByRole("link", { name: "Barangay Press" });
    const delivered = screen.getByRole("link", { name: "Alpha Print" });
    expect(pending.compareDocumentPosition(delivered) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(pending).toHaveAttribute("href", "/ops/shop-performance/sup_b");
    expect(screen.getByText("Home printer")).toBeInTheDocument();
    expect(screen.getByText("Shop printer")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText(/Delivered/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Mark delivered" })).toHaveLength(1);
    expect(api.listTopShopStickers).toHaveBeenCalledWith(undefined);
  });

  it("uses the Super Admin shop page", async () => {
    api.listTopShopStickers.mockResolvedValue(list());
    render(<StickersDesk tree="admin" />);
    expect(await screen.findByRole("link", { name: "Alpha Print" })).toHaveAttribute(
      "href",
      "/admin/shop-performance/sup_a",
    );
  });

  it("explains an open month and a closed month with no winner", async () => {
    api.listTopShopStickers.mockResolvedValue(list({ closedAt: null, stickers: [] }));
    const { unmount } = render(<StickersDesk tree="ops" />);
    expect(await screen.findByText(/still open/)).toBeInTheDocument();
    expect(screen.getByText(/never rewrites a badge/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark delivered" })).not.toBeInTheDocument();

    unmount();
    api.listTopShopStickers.mockResolvedValue(list({ stickers: [] }));
    render(<StickersDesk tree="ops" />);
    expect(await screen.findByText("No Top Shop this month.")).toBeInTheDocument();
  });

  it("asks for a reason, then records delivery without touching the badge", async () => {
    api.listTopShopStickers.mockResolvedValue(list());
    api.deliverTopShopSticker.mockResolvedValue({ ok: true });
    render(<StickersDesk tree="ops" />);

    await userEvent.click(await screen.findByRole("button", { name: "Mark delivered" }));
    await userEvent.click(dialog().getByRole("button", { name: "Mark delivered" }));
    expect(screen.getByText("Write why, for the audit log.")).toBeInTheDocument();
    expect(api.deliverTopShopSticker).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Why"), "  On the door  ");
    expect(screen.getByText(/badge stays as it was/)).toBeInTheDocument();
    await userEvent.click(dialog().getByRole("button", { name: "Mark delivered" }));
    await waitFor(() =>
      expect(api.deliverTopShopSticker).toHaveBeenCalledWith(
        "2026-10",
        "sup_b",
        "On the door",
      ),
    );
  });

  it("shows the API's reason when delivery is refused", async () => {
    api.listTopShopStickers.mockResolvedValue(list());
    api.deliverTopShopSticker.mockRejectedValue(new ApiError(404, { error: "top_shop_sticker_not_found" }));
    render(<StickersDesk tree="ops" />);
    await userEvent.click(await screen.findByRole("button", { name: "Mark delivered" }));
    await userEvent.type(screen.getByLabelText("Why"), "On the door");
    await userEvent.click(dialog().getByRole("button", { name: "Mark delivered" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not on this month's list");
  });
});
