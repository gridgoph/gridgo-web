/**
 * A mixed shop board for tests and screenshots: Express and Regular, a Big
 * order, QR and counter cash, one job in GRIDGO checks, and a job that is
 * off the board. Every time is relative to `now`, so the same set draws a
 * live board in a screenshot and a fixed one in a test. Names are generic
 * products; nothing here is a real shop or client.
 */
import type { Order } from "@/lib/api/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function at(now: Date, offsetMs: number): string {
  return new Date(now.getTime() + offsetMs).toISOString();
}

function base(
  now: Date,
  extra: Partial<Order> & Pick<Order, "id" | "state" | "title">,
): Order {
  return {
    clientId: "client_1",
    supplierId: "shop_1",
    riderId: null,
    deadline: null,
    address: "Sample address",
    timeline: [],
    payoutHold: false,
    payoutMilestones: [],
    createdAt: at(now, -3 * HOUR),
    updatedAt: at(now, -HOUR),
    ...extra,
  } as unknown as Order;
}

function prints(pages: number, colour: "bw" | "colour" = "bw") {
  return [
    {
      fileId: "file_1",
      pages: { printed: pages, total: pages },
      copies: 1,
      paper: "a4",
      colour,
      sides: "one",
      layout: "fit_to_paper",
      note: "",
    },
  ];
}

const qr = { clientPayment: { methods: ["in_app_qr"] } } as unknown as Partial<Order>;
const cash = {
  clientPayment: { methods: ["counter_cash"] },
} as unknown as Partial<Order>;

export function boardFixtures(now: Date = new Date()): Order[] {
  const pending = (deadlineMs: number, extra: Record<string, unknown> = {}) => ({
    supplierId: "shop_1",
    assignedAt: at(now, deadlineMs - HOUR),
    deadlineAt: at(now, deadlineMs),
    workingMinutes: 60,
    status: "pending" as const,
    ...extra,
  });

  return [
    base(now, {
      id: "ord_e1a2b3c4d5e6",
      state: "supplier_assigned",
      title: "Document printing, A4",
      orderType: "express",
      fulfillmentMode: "pickup",
      ...qr,
      supplierPriceMinor: 7_500,
      readyBy: at(now, 30 * MINUTE),
      shopAcceptance: {
        ...pending(45_000),
        assignedAt: at(now, -15_000),
        windowSeconds: 60,
      },
      expressOrder: {
        status: "sending",
        acceptBy: at(now, 45_000),
        printSettings: prints(25),
      },
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_7c41a90b22d8",
      state: "supplier_assigned",
      title: "Document printing, thesis copies",
      quantity: 450,
      unit: "sheet",
      ...qr,
      supplierPriceMinor: 67_500,
      readyBy: at(now, 22 * HOUR),
      shopAcceptance: pending(52 * MINUTE),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_3b88f01c6a19",
      state: "supplier_assigned",
      title: "Calling cards, matte",
      quantity: 5,
      unit: "box100",
      ...qr,
      supplierPriceMinor: 68_000,
      readyBy: at(now, 24 * HOUR),
      shopAcceptance: pending(38 * MINUTE),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_91d0c3e7b544",
      state: "production",
      title: "Event lanyards with ID",
      quantity: 300,
      unit: "piece",
      ...qr,
      bigOrder: { isBigOrder: true, status: "active" },
      supplierPriceMinor: 1_650_000,
      readyBy: at(now, 50 * HOUR),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_5e2f7a8c0d13",
      state: "production",
      title: "Plans, A1 whiteprint",
      orderType: "express",
      fulfillmentMode: "pickup",
      ...qr,
      supplierPriceMinor: 60_000,
      readyBy: at(now, 40 * MINUTE),
      expressOrder: {
        status: "printing",
        acceptBy: null,
        printSettings: prints(10, "colour"),
      },
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_c6a4e2d0f981",
      state: "payment_authorized",
      title: "Tarpaulin, 3 x 6 ft",
      quantity: 2,
      unit: "piece",
      ...qr,
      supplierPriceMinor: 145_000,
      readyBy: at(now, 3 * HOUR),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_0f7d3c9a8b26",
      state: "supplier_self_qc",
      title: "Acrylic award plaques",
      quantity: 40,
      unit: "piece",
      ...qr,
      bigOrder: { isBigOrder: true, status: "active" },
      handoverFlow: "rider_packs",
      shopHandover: {
        finished: {
          at: at(now, -40 * MINUTE),
          by: "shop_1",
          supplierId: "shop_1",
          photoFileIds: ["file_photo"],
        },
        review: null,
      },
      supplierPriceMinor: 4_200_000,
      readyBy: at(now, 4 * HOUR),
    } as unknown as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_a83e6b1f4c70",
      state: "ready_for_dispatch",
      title: "Flyers, A5",
      quantity: 10,
      unit: "pack100",
      ...qr,
      supplierPriceMinor: 198_000,
      readyBy: at(now, 2 * HOUR),
      readyAt: at(now, -20 * MINUTE),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_d2b9f6e0a347",
      state: "ready_for_dispatch",
      title: "Document printing, colour",
      orderType: "express",
      fulfillmentMode: "pickup",
      ...cash,
      supplierPriceMinor: 9_600,
      readyBy: at(now, 15 * MINUTE),
      readyAt: at(now, -10 * MINUTE),
      expressOrder: {
        status: "ready",
        acceptBy: null,
        printSettings: prints(12, "colour"),
      },
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_4c1e8a6d2f95",
      state: "completed",
      title: "Die-cut stickers",
      quantity: 200,
      unit: "piece",
      ...qr,
      supplierPriceMinor: 90_000,
      readyBy: at(now, -5 * HOUR),
      readyAt: at(now, -6 * HOUR),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    base(now, {
      id: "ord_8e5a2c7b9d01",
      state: "ready_for_dispatch",
      title: "Document printing, A4",
      orderType: "express",
      fulfillmentMode: "pickup",
      ...cash,
      supplierPriceMinor: 12_000,
      readyBy: at(now, -2 * HOUR),
      readyAt: at(now, -3 * HOUR),
      expressOrder: { status: "picked_up", acceptBy: null, printSettings: prints(40) },
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
    // Cancelled: off the board, still in All jobs.
    base(now, {
      id: "ord_f00d1e2a3b4c",
      state: "cancelled",
      title: "Brochures, tri-fold",
      quantity: 100,
      unit: "piece",
      cancelledAt: at(now, -2 * HOUR),
    } as Partial<Order> & Pick<Order, "id" | "state" | "title">),
  ];
}

/** Where each fixture sits, by id: the board test's expectation. */
export const BOARD_FIXTURE_LANES = {
  new: ["ord_e1a2b3c4d5e6", "ord_3b88f01c6a19", "ord_7c41a90b22d8"],
  printing: ["ord_5e2f7a8c0d13", "ord_c6a4e2d0f981", "ord_91d0c3e7b544"],
  checks: ["ord_0f7d3c9a8b26"],
  ready: ["ord_d2b9f6e0a347", "ord_a83e6b1f4c70"],
  done: ["ord_4c1e8a6d2f95", "ord_8e5a2c7b9d01"],
} as const;
