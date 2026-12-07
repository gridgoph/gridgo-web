import type { GroupablePin } from "@/components/maps/pinGroups";

/**
 * Riders as the live rider map pins them, for the pin-grouping tests and
 * screenshots: three waiting at one building, two at another, a pair on the
 * same street, and a few on their own. Test names only; the coordinates are
 * public campus spots in Davao (the same as the client app's fixture).
 */
export const UM_MATINA = { lat: 7.06555, lng: 125.59595 };
export const UM_BOLTON = { lat: 7.07131, lng: 125.61284 };

export function pin(
  id: string,
  at: { lat: number; lng: number },
  overrides: Partial<GroupablePin> = {},
): GroupablePin {
  return { id, lat: at.lat, lng: at.lng, name: `Rider ${id}`, ...overrides };
}

/** Three riders at one building (UM Matina): no zoom ever separates them. */
export const MATINA_RIDERS = [
  pin("matina_a", UM_MATINA),
  pin("matina_b", UM_MATINA),
  pin("matina_c", UM_MATINA),
];

/** Two riders at one building (UM Bolton), one of them with an old position. */
export const BOLTON_RIDERS = [
  pin("bolton_a", UM_BOLTON),
  pin("bolton_b", UM_BOLTON, { stale: true }),
];

/** Two riders about 120 m apart on one street: one pin at the default zoom, two pins a few zooms in. */
export const STREET_PAIR = [
  pin("street_a", { lat: 7.09, lng: 125.6 }),
  pin("street_b", { lat: 7.09, lng: 125.6011 }),
];

/** Riders far from everything: never grouped at the default zoom. */
export const LONE_RIDERS = [
  pin("lone_north", { lat: 7.1, lng: 125.62 }),
  pin("lone_east", { lat: 7.08, lng: 125.64 }),
];

export const MAP_FIXTURE: GroupablePin[] = [
  ...MATINA_RIDERS,
  ...BOLTON_RIDERS,
  ...STREET_PAIR,
  ...LONE_RIDERS,
];

/** The fit the map opens on for this fixture: zoom 14 over Davao. */
export const DEFAULT_ZOOM = 14;

/** `count` riders scattered over downtown Davao, for timing the grouping. */
export function scatteredPins(count: number, seed = 7): GroupablePin[] {
  let state = seed;
  const next = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  return Array.from({ length: count }, (_, index) =>
    pin(`rider_${index}`, { lat: 7.04 + next() * 0.08, lng: 125.56 + next() * 0.1 }),
  );
}

/** Lat/lng degrees per screen pixel at a zoom, near the fixture (for "N px south"). */
export function degreesPerPixel(zoom: number): { lat: number; lng: number } {
  const lng = 360 / (256 * 2 ** zoom);
  // Mercator stretches latitude by 1 / cos(lat); Davao is near the equator.
  return { lat: lng * Math.cos((UM_MATINA.lat * Math.PI) / 180), lng };
}
