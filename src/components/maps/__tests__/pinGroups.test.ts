import { describe, expect, it } from "vitest";

import {
  boxesOverlap,
  FAN_ZOOM,
  fanFits,
  fanLayout,
  GROUP_SIZE,
  groupFace,
  groupsAtZoom,
  groupTap,
  partitionHolds,
  pinGroupsByZoom,
  pinSize,
  projectPoint,
  targetSize,
  type GroupablePin,
  type PinGroup,
} from "@/components/maps/pinGroups";
import {
  degreesPerPixel,
  DEFAULT_ZOOM,
  LONE_RIDERS,
  MAP_FIXTURE,
  MATINA_RIDERS,
  pin,
  scatteredPins,
  STREET_PAIR,
  UM_MATINA,
} from "@/test/pinGroupFixtures";

// Pins that sit on top of each other at the current zoom become one numbered
// pin (captain, 7 December 2026). Ported from the client app's tests
// (gridgo-client lib/__tests__/pinGroups.test.ts); the price, open-state and
// text-scale cases have no rider equivalent and are left out.

function ids(group: PinGroup, pins = MAP_FIXTURE): string[] {
  return group.members.map((index) => pins[index]!.id).sort();
}

function groupOf(
  groups: PinGroup[],
  id: string,
  pins = MAP_FIXTURE,
): PinGroup | undefined {
  return groups.find((group) => group.members.some((index) => pins[index]!.id === id));
}

const box = (row: GroupablePin, zoom: number) => ({
  ...projectPoint(row.lat, row.lng, zoom),
  ...pinSize(),
});

describe("pin groups", () => {
  it("the fixture really overlaps at the default zoom: same building and same street", () => {
    expect(
      boxesOverlap(
        box(MAP_FIXTURE[0]!, DEFAULT_ZOOM),
        box(MAP_FIXTURE[1]!, DEFAULT_ZOOM),
      ),
    ).toBe(true);
    expect(
      boxesOverlap(
        box(MAP_FIXTURE[5]!, DEFAULT_ZOOM),
        box(MAP_FIXTURE[6]!, DEFAULT_ZOOM),
      ),
    ).toBe(true);
    expect(
      boxesOverlap(
        box(MAP_FIXTURE[0]!, DEFAULT_ZOOM),
        box(MAP_FIXTURE[7]!, DEFAULT_ZOOM),
      ),
    ).toBe(false);
  });

  it("groups the pins that overlap at the default zoom and leaves the rest alone", () => {
    const groups = groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM);
    expect(groups.map((group) => ids(group))).toEqual(
      expect.arrayContaining([
        ["matina_a", "matina_b", "matina_c"],
        ["bolton_a", "bolton_b"],
        ["street_a", "street_b"],
      ]),
    );
    expect(groups).toHaveLength(3);
    for (const lone of LONE_RIDERS) expect(groupOf(groups, lone.id)).toBeUndefined();
  });

  it("shows the count and says it, with how a click answers", () => {
    const matina = groupOf(
      groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM),
      "matina_a",
    )!;
    expect(matina.members).toHaveLength(3);
    expect(groupFace(MAP_FIXTURE, matina.members)).toEqual({
      count: 3,
      stale: false,
      selected: false,
      title: "3 riders here, press Enter to zoom",
    });
    expect(groupFace(MAP_FIXTURE, matina.members, "show").title).toBe(
      "3 riders here, press Enter to show them",
    );
  });

  it("reads old positions only when every member's is old", () => {
    const bolton = groupOf(
      groupsAtZoom(pinGroupsByZoom(MAP_FIXTURE), DEFAULT_ZOOM),
      "bolton_a",
    )!;
    expect(groupFace(MAP_FIXTURE, bolton.members).stale).toBe(false);
    const old = MAP_FIXTURE.map((row) =>
      row.id.startsWith("bolton") ? { ...row, stale: true } : row,
    );
    expect(groupFace(old, bolton.members)).toMatchObject({
      stale: true,
      title: "2 riders here, last known positions, press Enter to zoom",
    });
  });

  // Review of gridgo-web#410, finding 1: a group drawn at its riders' midpoint
  // covered a drop-off neither rider's own pin covered.
  it("stands a group on its lowest-id rider, so it covers only what that rider's pin covers", () => {
    const stop = UM_MATINA;
    const step = degreesPerPixel(18);
    const pins = [
      pin("b", { lat: stop.lat + 21 * step.lat, lng: stop.lng - 21 * step.lng }),
      pin("a", { lat: stop.lat - 21 * step.lat, lng: stop.lng + 21 * step.lng }),
    ];
    const [group] = groupsAtZoom(pinGroupsByZoom(pins), 18);
    expect(group!.members).toEqual([0, 1]);
    expect(pins[group!.anchor]!.id).toBe("a");
    expect([group!.lat, group!.lng]).toEqual([pins[1]!.lat, pins[1]!.lng]);
    // The drop-off (18px, a 9px radius) stays clear of the group pin's 20px disc.
    const drawn = projectPoint(group!.lat, group!.lng, 18);
    const centre = projectPoint(stop.lat, stop.lng, 18);
    expect(Math.hypot(drawn.x - centre.x, drawn.y - centre.y)).toBeGreaterThan(
      GROUP_SIZE.width / 2 + 9,
    );
  });

  // Dashboard rule (and the rider app's, gridgo-rider#257): the focused rider is
  // grouped like any other, and the group says so. No two drawn pins overlap.
  it("groups the focused rider like any other and draws its group focused", () => {
    const pins = MAP_FIXTURE.map((row) =>
      row.id === "street_a" ? { ...row, selected: true } : row,
    );
    const groups = pinGroupsByZoom(pins);
    const street = groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "street_a", pins)!;
    expect(ids(street, pins)).toEqual(["street_a", "street_b"]);
    expect(groupFace(pins, street.members)).toMatchObject({
      selected: true,
      title: "2 riders here, including Rider street_a, press Enter to zoom",
    });
    // Zoomed in to its split, the focused rider stands alone.
    expect(
      groupOf(groupsAtZoom(groups, street.split!), "street_a", pins),
    ).toBeUndefined();
  });

  it("changes nothing when no pins overlap", () => {
    const groups = pinGroupsByZoom(LONE_RIDERS);
    for (let zoom = 12; zoom <= 19; zoom += 1)
      expect(groupsAtZoom(groups, zoom)).toEqual([]);
  });

  it("is worked out per zoom: zooming in splits a street pair, never a building", () => {
    const groups = pinGroupsByZoom(MAP_FIXTURE);
    const street = groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "street_a")!;
    expect(street.split).toBeGreaterThan(DEFAULT_ZOOM);
    expect(groupOf(groupsAtZoom(groups, street.split!), "street_a")).toBeUndefined();
    const matina = groupOf(groupsAtZoom(groups, DEFAULT_ZOOM), "matina_a")!;
    expect(matina.split).toBeNull();
    expect(groupOf(groupsAtZoom(groups, 19), "matina_a")!.members).toHaveLength(3);
    // Zoomed far out, everything is one pin.
    expect(groupsAtZoom(groups, 3)).toHaveLength(1);
    expect(groupsAtZoom(groups, 3)[0]!.members).toHaveLength(MAP_FIXTURE.length);
  });

  it("groups nest: every group at a zoom is a union of the groups one zoom in", () => {
    const groups = pinGroupsByZoom(scatteredPins(120));
    for (let zoom = groups.lowZoom; zoom < groups.maxZoom; zoom += 1) {
      const inner = groupsAtZoom(groups, zoom + 1);
      for (const group of groupsAtZoom(groups, zoom)) {
        for (const child of inner) {
          const shared = child.members.filter((index) => group.members.includes(index));
          expect(shared.length === 0 || shared.length === child.members.length).toBe(
            true,
          );
        }
      }
    }
  });

  it("leaves no two drawn pins overlapping at any zoom", () => {
    const pins = scatteredPins(200);
    const groups = pinGroupsByZoom(pins);
    for (let zoom = 10; zoom <= 19; zoom += 1) {
      const drawn = groupsAtZoom(groups, zoom);
      const grouped = new Set(drawn.flatMap((group) => group.members));
      const boxes = [
        ...drawn.map((group) => ({
          ...projectPoint(group.lat, group.lng, zoom),
          ...GROUP_SIZE,
        })),
        ...pins.filter((_, index) => !grouped.has(index)).map((row) => box(row, zoom)),
      ];
      for (let i = 0; i < boxes.length; i += 1)
        for (let j = i + 1; j < boxes.length; j += 1)
          expect(boxesOverlap(boxes[i]!, boxes[j]!)).toBe(false);
    }
  });

  it("fans a same-spot group out so no two targets touch, each at least 44px, clear of the spot", () => {
    const groups = pinGroupsByZoom(MAP_FIXTURE);
    const matina = groupOf(groupsAtZoom(groups, 19), "matina_a")!;
    const fan = groups.fans[matina.key]!;
    expect(fan.members.map((index) => MAP_FIXTURE[index]!.id).sort()).toEqual([
      "matina_a",
      "matina_b",
      "matina_c",
    ]);
    const boxes = fan.offsets.map(([x, y], index) => ({
      x,
      y,
      width: fan.targets[index]![0],
      height: fan.targets[index]![1],
    }));
    for (const target of boxes) {
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect(target.width).toBeGreaterThanOrEqual(44);
    }
    for (let i = 0; i < boxes.length; i += 1) {
      expect(boxesOverlap(boxes[i]!, { x: 0, y: 0, width: 12, height: 12 }, 0)).toBe(
        false,
      );
      for (let j = i + 1; j < boxes.length; j += 1)
        expect(boxesOverlap(boxes[i]!, boxes[j]!, 0)).toBe(false);
    }
    // A small ring: it fits the dashboard's map with room to spare.
    expect(fanFits(fan, { x: 560, y: 280 }, { width: 1120, height: 560 })).toBe(true);
  });

  // Review of gridgo-client#565, finding 1: a dense fan grew off the screen.
  it("gives no fan when no small ring clears every target: those riders are listed", () => {
    const hundred = Array.from({ length: 100 }, (_, index) =>
      pin(`dense_${index}`, UM_MATINA),
    );
    const groups = pinGroupsByZoom(hundred);
    const [group] = groupsAtZoom(groups, 19);
    expect(group!.split).toBeNull();
    expect(groups.fans[group!.key]).toBeNull();
    expect(fanLayout(Array.from({ length: 100 }, () => pinSize()))).toBeNull();
  });

  it("does not fit a fan whose spot is near the map's edge", () => {
    const fan = fanLayout(MATINA_RIDERS.map(() => pinSize()))!;
    expect(fanFits(fan, { x: 30, y: 280 }, { width: 1120, height: 560 })).toBe(false);
    expect(fanFits(fan, { x: 560, y: 20 }, { width: 1120, height: 560 })).toBe(false);
  });

  // Review of gridgo-client#565, finding 2: a pin 43px north sat under a fanned pin.
  it("does not fit a fan that would cover a pin drawn nearby, or a pickup", () => {
    const fan = fanLayout([pinSize(), pinSize()])!;
    const spot = { x: 560, y: 280 };
    const view = { width: 1120, height: 560 };
    expect(fanFits(fan, spot, view)).toBe(true);
    const third = { x: 560, y: 280 - 43, ...targetSize(pinSize()) };
    expect(fanFits(fan, spot, view, [third])).toBe(false);
    const [dx, dy] = fan.offsets[0]!;
    expect(
      fanFits(fan, spot, view, [{ x: 560 + dx, y: 280 + dy, width: 14, height: 14 }]),
    ).toBe(false);
  });

  it("a click zooms to where the group splits, or (one spot) to its street and fans out", () => {
    expect(groupTap({ split: 17 }, 14)).toEqual({ zoom: 17, fan: false });
    expect(groupTap({ split: null }, 14)).toEqual({ zoom: FAN_ZOOM, fan: true });
    expect(groupTap({ split: null }, 19)).toEqual({ zoom: 19, fan: true });
  });

  describe("partitionHolds: a live update keeps the groups when overlap has not changed", () => {
    const zoom = DEFAULT_ZOOM;
    const drawnFor = (pins: GroupablePin[]) => groupsAtZoom(pinGroupsByZoom(pins), zoom);

    it("holds for the positions it was worked out from, at every zoom", () => {
      for (const pins of [MAP_FIXTURE, scatteredPins(200), scatteredPins(60, 11)]) {
        const groups = pinGroupsByZoom(pins);
        for (let at = groups.lowZoom; at <= groups.maxZoom; at += 1)
          expect(partitionHolds(pins, groupsAtZoom(groups, at), at)).toBe(true);
      }
    });

    it("holds when riders move a little inside their groups and alone", () => {
      const drawn = drawnFor(MAP_FIXTURE);
      const step = degreesPerPixel(zoom);
      const moved = MAP_FIXTURE.map((row, index) => ({
        ...row,
        lat: row.lat + (index % 2 ? 3 : -3) * step.lat,
        lng: row.lng + 2 * step.lng,
      }));
      expect(partitionHolds(moved, drawn, zoom)).toBe(true);
    });

    it("fails when a lone rider drives onto a group", () => {
      const drawn = drawnFor(MAP_FIXTURE);
      const moved = MAP_FIXTURE.map((row) =>
        row.id === "lone_east" ? { ...row, ...UM_MATINA } : row,
      );
      expect(partitionHolds(moved, drawn, zoom)).toBe(false);
    });

    it("fails when a member drives away from its group", () => {
      const drawn = drawnFor(MAP_FIXTURE);
      const moved = MAP_FIXTURE.map((row) =>
        row.id === "matina_c" ? { ...row, lat: row.lat + 0.01 } : row,
      );
      expect(partitionHolds(moved, drawn, zoom)).toBe(false);
    });

    it("fails when a grouped rider is gone or an index is unknown", () => {
      const drawn = drawnFor(MAP_FIXTURE);
      expect(partitionHolds(MAP_FIXTURE.slice(0, 2), drawn, zoom)).toBe(false);
    });
  });

  it("works out 200 pins quickly, and the live check is far cheaper", () => {
    const pins = scatteredPins(200);
    pinGroupsByZoom(pins);
    let started = performance.now();
    for (let run = 0; run < 10; run += 1) pinGroupsByZoom(pins);
    const each = (performance.now() - started) / 10;
    const drawn = groupsAtZoom(pinGroupsByZoom(pins), DEFAULT_ZOOM);
    started = performance.now();
    for (let run = 0; run < 10; run += 1) partitionHolds(pins, drawn, DEFAULT_ZOOM);
    const check = (performance.now() - started) / 10;
    // On this laptop's Node grouping is a few milliseconds; the budget leaves room for a slow PC.
    expect(each).toBeLessThan(50);
    expect(check).toBeLessThan(each);
  });

  it("groups only the pins given", () => {
    expect(pinGroupsByZoom([]).zooms[19]).toEqual([]);
    expect(pinGroupsByZoom([STREET_PAIR[0]!]).zooms[19]).toEqual([]);
    expect(
      pinGroupsByZoom([pin("nowhere", { lat: Number.NaN, lng: 1 }), ...MATINA_RIDERS])
        .zooms[19]![0]!.members,
    ).toEqual([1, 2, 3]);
  });
});
