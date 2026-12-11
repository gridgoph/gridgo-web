// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { JoinQrDialog } from "@/components/shop-team/JoinQrDialog";
import { RENEW_LEAD_MS } from "@/lib/join-qr";

const api = vi.hoisted(() => ({ issueJoinQr: vi.fn(), replaceShopInvite: vi.fn() }));

vi.stubGlobal("React", React);
vi.mock("@/lib/api/shop-team", () => ({
  issueJoinQr: api.issueJoinQr,
  replaceShopInvite: api.replaceShopInvite,
}));

const START = Date.parse("2026-12-12T02:00:00.000Z");
let serial = 0;

/** A token the join page accepts: 43 base64url characters. */
function token(n: number) {
  return `${"t".repeat(40)}${String(n).padStart(3, "0")}`;
}

function issued(refreshSeconds: number | undefined, role: "staff" | "manager" = "staff") {
  serial += 1;
  const createdAt = new Date(Date.now()).toISOString();
  const lifetime = refreshSeconds ? refreshSeconds * 1000 : 24 * 3_600_000;
  return {
    invite: {
      id: `invite_${serial}`,
      shopId: "shop_1",
      kind: "qr",
      identity: null,
      role,
      createdAt,
      expiresAt: new Date(Date.now() + lifetime).toISOString(),
      status: "open",
    },
    token: token(serial),
    refreshSeconds,
  };
}

let visibility: DocumentVisibilityState = "visible";

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  serial = 0;
  visibility = "visible";
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.setSystemTime(START);
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function qrValue(): string | null {
  return screen.queryByTestId("invite-qr")?.innerHTML ?? null;
}

describe("the rotating join QR", () => {
  it("asks GRIDGO for a new code just before refreshSeconds runs out, and shows it", async () => {
    api.issueJoinQr.mockImplementation(async (role: "staff" | "manager") =>
      issued(60, role),
    );
    render(
      <JoinQrDialog
        open
        onOpenChange={() => undefined}
        roles={["staff"]}
        shopName="Test Shop"
      />,
    );
    await flush();
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);
    expect(api.issueJoinQr).toHaveBeenLastCalledWith("staff");
    expect(screen.getByTestId("join-qr-countdown")).toHaveTextContent("1:00");
    expect(screen.getByText(/changes every minute/)).toBeVisible();
    const first = qrValue();

    await act(async () => {
      vi.advanceTimersByTime(18_000);
    });
    expect(screen.getByTestId("join-qr-countdown")).toHaveTextContent("0:42");
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);

    // Not yet: the renewal waits for the lead before the deadline.
    await act(async () => {
      vi.advanceTimersByTime(60_000 - RENEW_LEAD_MS - 18_000 - 1);
    });
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await flush();
    expect(api.issueJoinQr).toHaveBeenCalledTimes(2);
    expect(qrValue()).not.toBe(first);
    expect(screen.getByTestId("join-qr-countdown")).toHaveTextContent("1:00");
  });

  it("reads the length from GRIDGO: a 30-second setting renews twice as often", async () => {
    api.issueJoinQr.mockImplementation(async () => issued(30));
    render(<JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />);
    await flush();
    expect(screen.getByText(/changes every 30 seconds/)).toBeVisible();
    await act(async () => {
      vi.advanceTimersByTime(30_000 - RENEW_LEAD_MS);
    });
    await flush();
    await act(async () => {
      vi.advanceTimersByTime(30_000 - RENEW_LEAD_MS);
    });
    await flush();
    expect(api.issueJoinQr).toHaveBeenCalledTimes(3);
  });

  it("lets a code lapse while the tab is hidden, then asks for a new one when looked at", async () => {
    api.issueJoinQr.mockImplementation(async () => issued(60));
    render(<JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />);
    await flush();
    visibility = "hidden";
    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000);
    });
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);
    expect(qrValue()).toBeNull();
    expect(screen.getByText("This code ran out.")).toBeVisible();

    visibility = "visible";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flush();
    expect(api.issueJoinQr).toHaveBeenCalledTimes(2);
    expect(qrValue()).not.toBeNull();
  });

  it("keeps an older GRIDGO's 24-hour QR still, with New code instead of a countdown", async () => {
    api.issueJoinQr.mockImplementation(async () => issued(undefined));
    api.replaceShopInvite.mockImplementation(async () => issued(undefined));
    render(<JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />);
    await flush();
    expect(screen.queryByTestId("join-qr-countdown")).toBeNull();
    expect(screen.getByText(/Expires in 24 h/)).toBeVisible();
    await act(async () => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "New code" }));
    await flush();
    expect(api.replaceShopInvite).toHaveBeenCalledWith("invite_1");
  });

  it("says what went wrong and offers a new code when GRIDGO refuses", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.issueJoinQr.mockRejectedValueOnce(
      new ApiError(403, { error: "shop_invite_issuer_unavailable" }),
    );
    api.issueJoinQr.mockImplementation(async () => issued(60));
    render(<JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />);
    await flush();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Only an Owner or Manager of an open shop can show a join code.",
    );
    expect(qrValue()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show a new code" }));
    await flush();
    expect(qrValue()).not.toBeNull();
  });

  it("stops asking once closed", async () => {
    api.issueJoinQr.mockImplementation(async () => issued(60));
    const { rerender } = render(
      <JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />,
    );
    await flush();
    rerender(
      <JoinQrDialog open={false} onOpenChange={() => undefined} roles={["staff"]} />,
    );
    await act(async () => {
      vi.advanceTimersByTime(5 * 60_000);
    });
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);
  });
});

describe("join QR rights", () => {
  it("lets an Owner choose Manager, which asks GRIDGO for a Manager code", async () => {
    api.issueJoinQr.mockImplementation(async (role: "staff" | "manager") =>
      issued(60, role),
    );
    render(
      <JoinQrDialog open onOpenChange={() => undefined} roles={["staff", "manager"]} />,
    );
    await flush();
    expect(api.issueJoinQr).toHaveBeenLastCalledWith("staff");
    fireEvent.click(screen.getByRole("button", { name: "Manager" }));
    await flush();
    expect(api.issueJoinQr).toHaveBeenLastCalledWith("manager");
    expect(screen.getByTestId("join-qr-role")).toHaveTextContent("Manager.");
  });

  it("gives a Manager a Staff code with no role choice", async () => {
    api.issueJoinQr.mockImplementation(async (role: "staff" | "manager") =>
      issued(60, role),
    );
    render(<JoinQrDialog open onOpenChange={() => undefined} roles={["staff"]} />);
    await flush();
    expect(screen.queryByRole("button", { name: "Manager" })).toBeNull();
    expect(api.issueJoinQr).toHaveBeenCalledTimes(1);
    expect(api.issueJoinQr).toHaveBeenLastCalledWith("staff");
  });
});
