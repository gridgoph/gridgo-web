// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RiderLocation } from "@/lib/api/types";
import type { RiderLocationView } from "@/lib/rider-tracking";
import { FakeLeaflet, type FakeMarker } from "@/test/fakeLeaflet";
import { degreesPerPixel, UM_BOLTON, UM_MATINA } from "@/test/pinGroupFixtures";

// Riders whose pins overlap on the live rider map become one numbered pin
// (captain, 7 December 2026). Leaflet loads from a CDN, so these run against a
// stand-in with Leaflet's projection and event order (`@/test/fakeLeaflet`).

vi.stubGlobal("React", React);

const world = vi.hoisted(() => ({ L: null as unknown }));
const counts = vi.hoisted(() => ({ regroups: 0 }));

vi.mock("@/components/maps/leaflet", async (original) => ({
  ...(await original<typeof import("@/components/maps/leaflet")>()),
  ensureLeaflet: () => Promise.resolve(world.L),
}));

vi.mock("@/components/maps/pinGroups", async (original) => {
  const actual = await original<typeof import("@/components/maps/pinGroups")>();
  return {
    ...actual,
    pinGroupsByZoom: (...args: Parameters<typeof actual.pinGroupsByZoom>) => {
      counts.regroups += 1;
      return actual.pinGroupsByZoom(...args);
    },
  };
});

import { RiderMap } from "@/components/riders/RiderMap";

const LIVE: RiderLocationView = {
  freshness: "live",
  needsContact: false,
  ageSeconds: 5,
  lastUpdatedAt: "2026-12-07T08:00:00.000Z",
  hasPosition: true,
};

function rider(
  id: string,
  at: { lat: number; lng: number },
  extra: Partial<RiderLocation> = {},
): RiderLocation {
  return {
    riderId: id,
    name: `Rider ${id}`,
    vehicleType: "motorcycle",
    plateNumber: `PLT ${id}`,
    orderId: `order_${id}`,
    orderTitle: null,
    state: "picked_up",
    lat: at.lat,
    lng: at.lng,
    accuracy: 5,
    at: "2026-12-07T08:00:00.000Z",
    pickup: null,
    dropoff: null,
    ...extra,
  };
}

const MATINA = ["m1", "m2", "m3"].map((id) => rider(id, UM_MATINA));
const STREET = [
  rider("s1", { lat: 7.09, lng: 125.6 }),
  rider("s2", { lat: 7.09, lng: 125.6011 }),
];
const LONE = [
  rider("north", { lat: 7.1, lng: 125.62 }),
  rider("east", { lat: 7.08, lng: 125.64 }),
];
const FIXTURE = [...MATINA, ...STREET, ...LONE];

function viewsFor(riders: RiderLocation[]) {
  return Object.fromEntries(riders.map((row) => [row.riderId, LIVE]));
}

type MapProps = Partial<React.ComponentProps<typeof RiderMap>>;

function props(riders: RiderLocation[], extra: MapProps = {}) {
  return { riders, routes: {}, focusRiderId: null, views: viewsFor(riders), ...extra };
}

let L: FakeLeaflet;
let reduced = false;

beforeEach(() => {
  L = new FakeLeaflet();
  world.L = L;
  counts.regroups = 0;
  reduced = false;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("reduced-motion") ? reduced : false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
});

async function mount(riders: RiderLocation[], extra: MapProps = {}) {
  const view = render(<RiderMap {...props(riders, extra)} />);
  await waitFor(() => expect(L.maps).toHaveLength(1));
  await waitFor(() => expect(L.onMap().length).toBeGreaterThan(0));
  return { ...view, map: L.maps[0]! };
}

/** Put the camera somewhere at once, as a person zooming with reduced motion would. */
function look(
  map: FakeLeaflet["maps"][number],
  at: { lat: number; lng: number },
  zoom: number,
) {
  act(() => {
    map.setView([at.lat, at.lng], zoom, { animate: false });
  });
}

function riderMarker(id: string): FakeMarker {
  return L.markers.find((marker) => marker.options.alt?.startsWith(`Rider ${id},`))!;
}

function groupWith(count: number): FakeMarker | undefined {
  return L.groups().find((marker) => marker.icon.html.includes(`>${count}<`));
}

describe("rider map: overlapping riders are one numbered pin", () => {
  it("draws one group with the right count where pins overlap, and leaves the others as they were", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    expect(L.groups()).toHaveLength(2);
    expect(groupWith(3)).toBeDefined();
    expect(groupWith(2)).toBeDefined();
    // The lone riders keep today's pin, anchor and popup.
    for (const id of ["north", "east"]) {
      const marker = riderMarker(id);
      expect(marker.map).toBe(map);
      expect(marker.icon.iconAnchor).toEqual([20, 20]);
      expect(marker.icon.popupAnchor).toEqual([0, -22]);
      expect(marker.icon.html).toMatch(/^<div class="gg-rider-pin">/);
      expect(marker.popupHtml).toContain(`Rider ${id}`);
      expect(marker.options.zIndexOffset).toBe(1000);
    }
    for (const id of ["m1", "m2", "m3", "s1", "s2"])
      expect(riderMarker(id).map).toBeNull();
    // The group says what it is, and is a keyboard control.
    const three = groupWith(3)!.element!;
    expect(three).toHaveAttribute("aria-label", "3 riders here, press Enter to zoom");
    expect(three).toHaveAttribute("role", "button");
    expect(three.tabIndex).toBe(0);
  });

  it("a click zooms and centres to where the riders separate", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(2)!.click());
    const last = map.setViewCalls.at(-1)!;
    expect(last.zoom).toBeGreaterThan(14);
    expect(last.latlng[0]).toBeCloseTo(7.09, 6);
    expect(last.latlng[1]).toBeCloseTo(125.60055, 6);
    expect(riderMarker("s1").map).toBe(map);
    expect(riderMarker("s2").map).toBe(map);
    expect(groupWith(2)).toBeUndefined();
    // The camera went one step at a time no deeper than needed: one zoom out regroups them.
    look(map, { lat: 7.09, lng: 125.60055 }, last.zoom - 1);
    expect(groupWith(2)).toBeDefined();
  });

  it("Enter and Space on a group do what a click does", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => {
      fireEvent.keyDown(groupWith(2)!.element!, { key: " " });
    });
    expect(map.zoom).toBeGreaterThan(14);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    const before = map.setViewCalls.length;
    act(() => {
      fireEvent.keyDown(groupWith(2)!.element!, { key: "Enter" });
    });
    expect(map.setViewCalls.length).toBe(before + 1);
  });

  it("riders at one spot fan out round it, with a line back, and the first takes focus", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(3)!.click());
    expect(map.zoom).toBe(18);
    expect(groupWith(3)).toBeUndefined();
    const fanned = ["m1", "m2", "m3"].map(riderMarker);
    for (const marker of fanned) {
      expect(marker.map).toBe(map);
      expect(marker.icon.className).toContain("gg-rider-fan");
      expect(marker.icon.html).toContain("gg-rider-fan__leader");
      // Still at the rider's own point: only the icon is drawn away from it.
      expect(marker.latlng).toEqual([UM_MATINA.lat, UM_MATINA.lng]);
      expect(marker.options.zIndexOffset).toBe(2000);
    }
    const centres = fanned.map((marker) => marker.drawnCentre());
    for (let i = 0; i < centres.length; i += 1)
      for (let j = i + 1; j < centres.length; j += 1) {
        const apart = Math.max(
          Math.abs(centres[i]!.x - centres[j]!.x),
          Math.abs(centres[i]!.y - centres[j]!.y),
        );
        expect(apart).toBeGreaterThanOrEqual(44);
      }
    expect(document.activeElement).toBe(fanned[0]!.element);
    // A fanned pin still opens its own popup, above the drawn pin.
    expect(fanned[1]!.icon.popupAnchor[1]).toBeLessThan(0);
    // Escape folds it back, focus on the group.
    act(() => {
      fireEvent.keyDown(fanned[0]!.element!, { key: "Escape" });
    });
    expect(groupWith(3)).toBeDefined();
    expect(document.activeElement).toBe(groupWith(3)!.element);
    for (const marker of fanned) {
      expect(marker.map).toBeNull();
      expect(marker.icon.iconAnchor).toEqual([20, 20]);
    }
  });

  it("lists the riders when the fan would not fit, and a row does what the rider's pin and the side list do", async () => {
    const crowd = Array.from({ length: 20 }, (_, index) => rider(`c${index}`, UM_BOLTON));
    const picked = vi.fn();
    const { map, rerender } = await mount([...crowd, ...LONE], { onFocusRider: picked });
    look(map, UM_BOLTON, 14);
    act(() => groupWith(20)!.click());
    expect(map.zoom).toBe(18);
    expect(groupWith(20)).toBeDefined();
    for (const row of crowd) expect(riderMarker(row.riderId).map).toBeNull();
    const list = L.openPopup()!;
    expect(list.element).toHaveTextContent("20 riders here");
    const rows = list.element!.querySelectorAll("button");
    expect(rows).toHaveLength(20);
    expect(document.activeElement).toBe(rows[0]);
    // Escape closes it, focus back on the group; the group opens it again.
    act(() => {
      fireEvent.keyDown(rows[0]!, { key: "Escape" });
    });
    expect(L.openPopup()).toBeNull();
    expect(document.activeElement).toBe(groupWith(20)!.element);
    act(() => {
      fireEvent.keyDown(groupWith(20)!.element!, { key: "Enter" });
    });
    expect(L.openPopup()!.element).toHaveTextContent("20 riders here");
    act(() =>
      (
        L.openPopup()!.element!.querySelectorAll("button")[4] as HTMLButtonElement
      ).click(),
    );
    expect(picked).toHaveBeenCalledWith("c4");
    // Its popup, on the group pin: the rider shares the spot, so no zoom separates them.
    const popup = L.openPopup()!;
    expect(popup.element).toHaveTextContent("Rider c4");
    expect(popup.latlng![0]).toBeCloseTo(UM_BOLTON.lat, 6);
    // The parent focuses the rider, as "Show on map" does: the group is drawn focused, with no second move.
    const moves = map.setViewCalls.length;
    rerender(
      <RiderMap
        {...props([...crowd, ...LONE], { onFocusRider: picked, focusRiderId: "c4" })}
      />,
    );
    expect(groupWith(20)!.icon.html).toContain("gg-rider-group--focused");
    expect(groupWith(20)!.element).toHaveAttribute(
      "aria-label",
      "20 riders here, including Rider c4, press Enter to show them",
    );
    expect(map.setViewCalls.length).toBe(moves);
  });

  it("never fans over a pickup or drop-off: it lists instead, and both keep today's stacking", async () => {
    const step = degreesPerPixel(18);
    const pair = [rider("p1", UM_MATINA), rider("p2", UM_MATINA)];
    // Another trip's drop-off 45px north of the spot at zoom 18: right where the top fanned pin would go.
    const other = rider(
      "far",
      { lat: 7.1, lng: 125.62 },
      {
        dropoff: {
          lat: UM_MATINA.lat + 45 * step.lat,
          lng: UM_MATINA.lng,
          label: "Client",
        },
        pickup: { lat: 7.1, lng: 125.6201, label: "Shop" },
      },
    );
    const { map } = await mount([...pair, other]);
    look(map, UM_MATINA, 14);
    act(() => groupWith(2)!.click());
    expect(map.zoom).toBe(18);
    expect(L.openPopup()!.element).toHaveTextContent("2 riders here");
    for (const marker of [riderMarker("p1"), riderMarker("p2")])
      expect(marker.map).toBeNull();
    const stops = L.onMap().filter((marker) => marker.icon.html.includes("gg-trip-pin"));
    expect(stops).toHaveLength(2);
    for (const stop of stops) expect(stop.options.zIndexOffset).toBeUndefined();
    expect(groupWith(2)!.options.zIndexOffset).toBe(1000);
    // Without the drop-off there, the same pair fans.
    cleanup();
    L = new FakeLeaflet();
    world.L = L;
    const second = await mount([...pair, rider("far", { lat: 7.1, lng: 125.62 })]);
    look(second.map, UM_MATINA, 14);
    act(() => groupWith(2)!.click());
    expect(riderMarker("p1").map).toBe(second.map);
    expect(L.openPopup()).toBeNull();
  });

  it("a fan at a pickup leaves the pickup uncovered: the leaders stop at its edge, with no dot over it", async () => {
    const waiting = MATINA.map((row, index) =>
      index === 0 ? { ...row, pickup: { ...UM_MATINA, label: "Shop" } } : row,
    );
    const { map } = await mount([...waiting, ...LONE]);
    look(map, UM_MATINA, 14);
    act(() => groupWith(3)!.click());
    const pickup = L.onMap().find((marker) =>
      marker.icon.html.includes("gg-trip-pin--pickup"),
    )!;
    expect(pickup.latlng).toEqual([UM_MATINA.lat, UM_MATINA.lng]);
    for (const id of ["m1", "m2", "m3"]) {
      const html = riderMarker(id).icon.html;
      expect(html).toContain("gg-rider-fan__leader");
      expect(html).not.toContain("gg-rider-fan__spot");
      const [x2, y2] = [...html.matchAll(/x2="([-\d.]+)" y2="([-\d.]+)"/g)][0]!
        .slice(1)
        .map(Number);
      const [ax, ay] = riderMarker(id).icon.iconAnchor;
      // The leader ends at least the pickup's half-size short of the rider's point.
      expect(Math.hypot(ax - 20 - x2, ay - 20 - y2)).toBeGreaterThanOrEqual(11);
    }
  });

  it("folds the fan when a live update leaves no room for it, and on any zoom out", async () => {
    const step = degreesPerPixel(18);
    const { map, rerender } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(3)!.click());
    expect(riderMarker("m1").icon.className).toContain("gg-rider-fan");
    // A rider arrives 60px north: the fan would cover them, so it folds. The camera does not move.
    const moves = map.setViewCalls.length;
    const arrived = [
      ...FIXTURE,
      rider("late", { lat: UM_MATINA.lat + 60 * step.lat, lng: UM_MATINA.lng }),
    ];
    rerender(<RiderMap {...props(arrived)} />);
    expect(groupWith(3)).toBeDefined();
    expect(riderMarker("m1").map).toBeNull();
    expect(riderMarker("late").map).toBe(map);
    expect(map.setViewCalls.length).toBe(moves);
    // Without the newcomer it fans again on a click; then a zoom out folds it.
    rerender(<RiderMap {...props(FIXTURE)} />);
    act(() => groupWith(3)!.click());
    expect(riderMarker("m2").icon.className).toContain("gg-rider-fan");
    look(map, UM_MATINA, 17);
    expect(riderMarker("m2").map).toBeNull();
    expect(groupWith(3)).toBeDefined();
  });

  it("folds the fan when a pan leaves it partly outside the map", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(3)!.click());
    expect(riderMarker("m1").icon.className).toContain("gg-rider-fan");
    act(() => map.panBy(0, 20));
    expect(riderMarker("m1").icon.className).toContain("gg-rider-fan");
    act(() => map.panBy(0, 230));
    expect(riderMarker("m1").map).toBeNull();
    expect(groupWith(3)).toBeDefined();
  });

  it("takes one group action per camera move: a second click while the map moves is ignored", async () => {
    L.animate = true;
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    const before = map.setViewCalls.length;
    act(() => groupWith(2)!.click());
    expect(map.moving).not.toBeNull();
    const target = map.moving!;
    act(() => groupWith(3)!.click());
    expect(map.setViewCalls.slice(before)).toHaveLength(1);
    expect(map.setViewCalls.at(-1)!.animate).toBe(true);
    act(() => map.finishMove());
    expect(map.zoom).toBe(target.zoom);
    // The street pair split; Matina was never fanned.
    expect(riderMarker("s1").map).toBe(map);
    expect(riderMarker("m1").map).toBeNull();
  });

  it("moves the camera instantly under reduced motion", async () => {
    reduced = true;
    L.animate = true;
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(2)!.click());
    expect(map.setViewCalls.at(-1)!.animate).toBe(false);
    expect(map.moving).toBeNull();
  });

  it("finds the focused rider inside a group: the group is drawn focused and the map zooms until they stand alone", async () => {
    const { map, rerender } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 12);
    rerender(<RiderMap {...props(FIXTURE, { focusRiderId: "s1" })} />);
    // At 15 the street pair still overlaps, so the map goes on to where s1 is alone, and opens its popup.
    const last = map.setViewCalls.at(-1)!;
    expect(last.zoom).toBeGreaterThan(15);
    expect(last.latlng).toEqual([7.09, 125.6]);
    expect(riderMarker("s1").map).toBe(map);
    expect(riderMarker("s1").popupOpen).toBe(true);
    // Zoomed back out, the pair's group is drawn focused and says so.
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    const pair = groupWith(2)!;
    expect(pair.icon.html).toContain("gg-rider-group--focused");
    expect(pair.element).toHaveAttribute(
      "aria-label",
      "2 riders here, including Rider s1, press Enter to zoom",
    );
    expect(groupWith(3)!.icon.html).not.toContain("focused");
  });

  it("shows a focused rider who shares a spot at that spot, with their popup on the group", async () => {
    const { map, rerender } = await mount(FIXTURE);
    rerender(<RiderMap {...props(FIXTURE, { focusRiderId: "m2" })} />);
    expect(map.zoom).toBe(18);
    expect(L.openPopup()!.element).toHaveTextContent("Rider m2");
    expect(groupWith(3)!.icon.html).toContain("gg-rider-group--focused");
  });

  it("a live update that does not change the overlap moves pins and redraws no rider marker", async () => {
    const { map, rerender } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    const groups = L.groups();
    const markers = L.markers.length;
    for (const marker of L.markers) marker.calls = [];
    const regroups = counts.regroups;
    const step = degreesPerPixel(14);
    const moved = FIXTURE.map((row, index) => ({
      ...row,
      lat: row.lat! + (index % 2 ? 2 : -2) * step.lat,
      lng: row.lng! + 3 * step.lng,
    }));
    rerender(<RiderMap {...props(moved)} />);
    expect(counts.regroups).toBe(regroups);
    expect(L.markers.length).toBe(markers);
    expect(L.groups()).toEqual(groups);
    for (const marker of L.markers) {
      expect(marker.calls.filter((call) => call !== "setLatLng")).toEqual([]);
    }
    // A move that does change the overlap regroups: a lone rider drives onto Matina.
    const onto = moved.map((row) =>
      row.riderId === "east" ? { ...row, ...UM_MATINA } : row,
    );
    rerender(<RiderMap {...props(onto)} />);
    expect(counts.regroups).toBe(regroups + 1);
    expect(groupWith(4)).toBeDefined();
  });
});

// Review of gridgo-web#410 (each case is the reviewer's reproduction).
describe("rider map groups: decided from where riders are now", () => {
  const fanned = () =>
    L.riders().filter((marker) => marker.icon.className.includes("gg-rider-fan"));

  it("never hides a stop its riders were not hiding: the group stands on one of them", async () => {
    const step = degreesPerPixel(18);
    const stop = UM_MATINA;
    const pair = [
      // (-21, -21) and (+21, +21) px from the drop-off at zoom 18.
      rider("a", { lat: stop.lat + 21 * step.lat, lng: stop.lng - 21 * step.lng }),
      rider(
        "b",
        { lat: stop.lat - 21 * step.lat, lng: stop.lng + 21 * step.lng },
        { dropoff: { ...stop, label: "Client" } },
      ),
    ];
    const { map } = await mount([...pair, ...LONE]);
    look(map, stop, 18);
    const group = groupWith(2)!;
    expect(group.latlng).toEqual([pair[0]!.lat, pair[0]!.lng]);
    const dropoff = L.onMap().find((marker) =>
      marker.icon.html.includes("gg-trip-pin--dropoff"),
    )!;
    const [w] = group.icon.iconSize;
    const centre = group.drawnCentre();
    const at = dropoff.drawnCentre();
    // The group's disc (half its 40px) and the 18px drop-off do not touch: it stays visible.
    expect(Math.hypot(centre.x - at.x, centre.y - at.y)).toBeGreaterThan(w / 2 + 9);
  });

  it("a click decides from the riders' current positions, not the groups kept for drawing", async () => {
    const step = degreesPerPixel(18);
    const at = (dx: number) => ({
      lat: UM_MATINA.lat,
      lng: UM_MATINA.lng + dx * step.lng,
    });
    const { map, rerender } = await mount([
      rider("p1", at(0)),
      rider("p2", at(24)),
      ...LONE,
    ]);
    look(map, at(12), 18);
    expect(groupWith(2)).toBeDefined();
    // They close to 4px apart: the drawn group holds, but zoom 19 would no longer separate them.
    rerender(<RiderMap {...props([rider("p1", at(0)), rider("p2", at(4)), ...LONE])} />);
    act(() => groupWith(2)!.click());
    expect(map.zoom).toBe(18);
    expect(fanned()).toHaveLength(2);
  });

  it("an open fan folds as soon as one of its riders moves, and on a zoom back out", async () => {
    const step = degreesPerPixel(18);
    const pair = [rider("p1", UM_MATINA), rider("p2", UM_MATINA)];
    const { map, rerender } = await mount([...pair, ...LONE]);
    look(map, UM_MATINA, 14);
    act(() => groupWith(2)!.click());
    expect(fanned()).toHaveLength(2);
    // p2 drives 80px east: nothing stays displaced, both pins stand where their riders are.
    const away = { lat: UM_MATINA.lat, lng: UM_MATINA.lng + 80 * step.lng };
    rerender(<RiderMap {...props([pair[0]!, rider("p2", away), ...LONE])} />);
    expect(fanned()).toEqual([]);
    for (const id of ["p1", "p2"]) {
      expect(riderMarker(id).map).toBe(map);
      expect(riderMarker(id).icon.iconAnchor).toEqual([20, 20]);
    }
    // 18 -> 19 -> 18: the zoom back out folds a fan that opened at 18.
    rerender(<RiderMap {...props([...pair, ...LONE])} />);
    act(() => groupWith(2)!.click());
    expect(fanned()).toHaveLength(2);
    look(map, UM_MATINA, 19);
    expect(fanned()).toHaveLength(2);
    look(map, UM_MATINA, 18);
    expect(fanned()).toEqual([]);
    expect(groupWith(2)!.map).toBe(map);
  });

  it("an open list closes when one of its riders goes stale or leaves", async () => {
    const crowd = Array.from({ length: 20 }, (_, index) => rider(`c${index}`, UM_BOLTON));
    const { map, rerender } = await mount([...crowd, ...LONE]);
    look(map, UM_BOLTON, 14);
    act(() => groupWith(20)!.click());
    expect(L.openPopup()!.element).toHaveTextContent("20 riders here");
    const views = viewsFor([...crowd, ...LONE]);
    views.c3 = { ...LIVE, freshness: "stale" } as RiderLocationView;
    rerender(<RiderMap {...props([...crowd, ...LONE], { views })} />);
    expect(L.openPopup()).toBeNull();
    expect(map.zoom).toBe(18);
  });

  it("a live refresh never pans the map to an open popup, with or without reduced motion", async () => {
    for (const motion of [false, true]) {
      cleanup();
      L = new FakeLeaflet();
      world.L = L;
      reduced = motion;
      const { map, rerender } = await mount(FIXTURE);
      look(map, { lat: 7.09, lng: 125.6005 }, 17);
      act(() => riderMarker("s1").openPopup());
      const step = degreesPerPixel(17);
      const moved = FIXTURE.map((row) =>
        row.riderId === "s1" ? { ...row, lat: row.lat! + 3 * step.lat } : row,
      );
      rerender(<RiderMap {...props(moved)} />);
      rerender(<RiderMap {...props(moved, { views: { ...viewsFor(moved) } })} />);
      expect(riderMarker("s1").popupOpen).toBe(true);
      expect(map.autoPans).toBe(0);
    }
  });

  it("a popup shown on a group closes when its rider leaves, and follows them while they stay", async () => {
    const { map, rerender } = await mount(FIXTURE);
    rerender(<RiderMap {...props(FIXTURE, { focusRiderId: "m2" })} />);
    expect(L.openPopup()!.element).toHaveTextContent("Rider m2");
    // Still there, a refresh keeps it open and current without panning.
    rerender(<RiderMap {...props([...FIXTURE], { focusRiderId: "m2" })} />);
    expect(L.openPopup()!.element).toHaveTextContent("Rider m2");
    expect(map.autoPans).toBe(0);
    const without = FIXTURE.filter((row) => row.riderId !== "m2");
    rerender(<RiderMap {...props(without, { focusRiderId: "m2" })} />);
    expect(L.openPopup()).toBeNull();
  });

  it("the map is a named region that takes focus when nothing else can", async () => {
    const { getByRole } = await mount(FIXTURE);
    const region = getByRole("region", {
      name: /Map of riders currently sharing location/,
    });
    expect(region).toBe(L.maps[0]!.container);
    expect(region.tabIndex).toBeLessThanOrEqual(0);
  });

  it("keeps keyboard focus on the map when a focused group splits", async () => {
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    const pair = groupWith(2)!;
    act(() => pair.element!.focus());
    act(() => {
      fireEvent.keyDown(pair.element!, { key: "Enter" });
    });
    expect(map.zoom).toBeGreaterThan(14);
    expect(pair.map).toBeNull();
    expect(document.activeElement).toBe(riderMarker("s1").element);
  });

  it("keeps keyboard focus on the map when a focused fanned rider leaves", async () => {
    const { map, rerender } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(3)!.click());
    expect(document.activeElement).toBe(riderMarker("m1").element);
    const without = FIXTURE.filter((row) => row.riderId !== "m1");
    rerender(<RiderMap {...props(without)} />);
    expect(fanned()).toEqual([]);
    expect(document.activeElement).toBe(groupWith(2)!.element);
    expect(map.zoom).toBe(18);
  });

  it("keeps keyboard focus on the map when a listed rider leaves, and when a row is chosen", async () => {
    const crowd = Array.from({ length: 20 }, (_, index) => rider(`c${index}`, UM_BOLTON));
    const { map, rerender } = await mount([...crowd, ...LONE]);
    look(map, UM_BOLTON, 14);
    act(() => groupWith(20)!.click());
    expect(document.activeElement?.textContent).toContain("Rider c0");
    const fewer = [...crowd.filter((row) => row.riderId !== "c5"), ...LONE];
    rerender(<RiderMap {...props(fewer)} />);
    expect(L.openPopup()).toBeNull();
    expect(document.activeElement).toBe(groupWith(19)!.element);
    // A row chosen: the rider's popup opens on the group, and focus stays on the group pin.
    act(() => groupWith(19)!.click());
    const row = L.openPopup()!.element!.querySelectorAll(
      "button",
    )[2] as HTMLButtonElement;
    act(() => row.focus());
    act(() => row.click());
    expect(L.openPopup()!.element).toHaveTextContent("Rider c2");
    expect(document.activeElement).toBe(groupWith(19)!.element);
    expect(map.zoom).toBe(18);
  });

  it("keeps keyboard focus on the map when the list is closed with its own close button", async () => {
    const crowd = Array.from({ length: 20 }, (_, index) => rider(`c${index}`, UM_BOLTON));
    const { map } = await mount([...crowd, ...LONE]);
    look(map, UM_BOLTON, 14);
    act(() => groupWith(20)!.click());
    // Leaflet's close button: the popup goes, and the focused row with it.
    await act(async () => {
      L.openPopup()!.remove();
      await Promise.resolve();
    });
    expect(document.activeElement).toBe(groupWith(20)!.element);
  });

  // Confirmation review of gridgo-web#410.
  it("an unchanged feed refresh never pans to an open pickup, drop-off or rider popup", async () => {
    for (const motion of [false, true]) {
      cleanup();
      L = new FakeLeaflet();
      world.L = L;
      reduced = motion;
      const trip = FIXTURE.map((row) =>
        row.riderId === "north"
          ? {
              ...row,
              pickup: { lat: 7.1005, lng: 125.6205, label: "Shop" },
              dropoff: { lat: 7.101, lng: 125.621, label: "Client" },
            }
          : row,
      );
      const { map, rerender } = await mount(trip);
      look(map, { lat: 7.1, lng: 125.62 }, 17);
      const stops = L.onMap().filter((marker) =>
        marker.icon.html.includes("gg-trip-pin"),
      );
      expect(stops).toHaveLength(2);
      for (const opened of [...stops, riderMarker("north")]) {
        act(() => opened.openPopup());
        // The same feed again, as new objects: nothing to change, so nothing pans.
        rerender(<RiderMap {...props(trip.map((row) => ({ ...row })))} />);
        expect(opened.popupOpen).toBe(true);
        expect(map.autoPans).toBe(0);
      }
      // A label that did change updates the open popup, still without a pan.
      const dropoff = stops.find((marker) => marker.icon.html.includes("dropoff"))!;
      act(() => dropoff.openPopup());
      const renamed = trip.map((row) =>
        row.riderId === "north"
          ? { ...row, dropoff: { ...row.dropoff!, label: "Client B" } }
          : row,
      );
      rerender(<RiderMap {...props(renamed)} />);
      expect(dropoff.popupHtml).toContain("Client B");
      expect(map.autoPans).toBe(0);
    }
  });

  it("the lowest-id rider leaving while a list row has focus throws nothing and keeps focus on the map", async () => {
    const crowd = Array.from({ length: 20 }, (_, index) => rider(`c${index}`, UM_BOLTON));
    const errors: unknown[] = [];
    const onError = (event: ErrorEvent) => errors.push(event.error);
    window.addEventListener("error", onError);
    const { map, rerender } = await mount([...crowd, ...LONE]);
    look(map, UM_BOLTON, 14);
    act(() => groupWith(20)!.click());
    const row = L.openPopup()!.element!.querySelectorAll(
      "button",
    )[3] as HTMLButtonElement;
    act(() => row.focus());
    expect(() =>
      rerender(<RiderMap {...props([...crowd.slice(1), ...LONE])} />),
    ).not.toThrow();
    window.removeEventListener("error", onError);
    expect(errors).toEqual([]);
    expect(L.openPopup()).toBeNull();
    expect(document.activeElement).toBe(groupWith(19)!.element);
  });

  it("closing a fan puts the pins back even when focus is elsewhere: a click on the map, or a pan", async () => {
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.appendChild(outside);
    const { map } = await mount(FIXTURE);
    look(map, { lat: 7.08, lng: 125.61 }, 14);
    act(() => groupWith(3)!.click());
    expect(fanned()).toHaveLength(3);
    act(() => outside.focus());
    act(() => map.clickBlank());
    expect(fanned()).toEqual([]);
    expect(groupWith(3)!.map).toBe(map);
    for (const id of ["m1", "m2", "m3"]) expect(riderMarker(id).map).toBeNull();
    // Again, folded by a pan that leaves it partly outside the map.
    act(() => groupWith(3)!.click());
    expect(fanned()).toHaveLength(3);
    act(() => outside.focus());
    act(() => map.panBy(-(L.width / 2 - 30), 0));
    expect(fanned()).toEqual([]);
    expect(groupWith(3)!.map).toBe(map);
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("shows the exact count, past 99", async () => {
    const crowd = Array.from({ length: 100 }, (_, index) =>
      rider(`k${index}`, UM_BOLTON),
    );
    const { map } = await mount([...crowd, ...LONE]);
    look(map, UM_BOLTON, 14);
    const group = groupWith(100)!;
    expect(group.icon.html).toContain("gg-rider-group--3");
    expect(group.icon.html).not.toContain("99+");
  });

  it("a focused group's ring is inside its footprint, so a rider just clear of it is not covered", async () => {
    const step = degreesPerPixel(18);
    const pair = [rider("p1", UM_MATINA), rider("p2", UM_MATINA)];
    const left = (px: number) =>
      rider("z", { lat: UM_MATINA.lat, lng: UM_MATINA.lng - px * step.lng });
    const { map, rerender } = await mount([...pair, left(48), ...LONE], {
      focusRiderId: "p1",
    });
    look(map, UM_MATINA, 18);
    rerender(
      <RiderMap {...props([...pair, left(42.5), ...LONE], { focusRiderId: "p1" })} />,
    );
    const group = groupWith(2)!;
    expect(group.icon.html).toContain("gg-rider-group--focused");
    expect(group.icon.iconSize).toEqual([40, 40]);
    const drawn = L.onMap().filter((marker) => !marker.icon.html.includes("gg-trip-pin"));
    for (const a of drawn)
      for (const b of drawn) {
        if (a === b) continue;
        const [p, q] = [a.drawnCentre(), b.drawnCentre()];
        const reach = (a.icon.iconSize[0] + b.icon.iconSize[0]) / 2;
        expect(Math.abs(p.x - q.x) >= reach || Math.abs(p.y - q.y) >= reach).toBe(true);
      }
  });
});
