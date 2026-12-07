/**
 * Map pins that would sit on top of each other become one numbered pin; a
 * click zooms in until they come apart, and pins that never come apart (one
 * spot) fan out round it, or are listed when a fan would not fit on the map.
 *
 * Pure: no React, no DOM, no Leaflet. A port of the client app's
 * `lib/pinGroups.ts` (gridgo-client#565, merged into dev), kept the same
 * wherever the dashboard allows, so the GRIDGO maps group alike. The
 * dashboard's live rider map uses it.
 *
 * Deliberate differences from the client's module:
 * - Pins are the rider map's round 40px vehicle pins, not price chips, so a
 *   pin's size is fixed (`PIN_SIZE`) and a group is a numbered pin of the
 *   same size, focus ring included (`GROUP_SIZE`); there is no label, price,
 *   open state, text scale or chip-width estimate. A rider pin carries no price, so the group shows the
 *   count only (the requester was told). `groupFace` says what a group of
 *   riders says instead: the count, whether every member's position is old,
 *   and whether it holds the focused rider.
 * - The focused rider is grouped like any other rider and its group is drawn
 *   focused (the rider app's later rule, gridgo-rider#257), rather than kept
 *   out of groups zoom can split (the client's): no two drawn pins ever
 *   overlap, focused or not, and the map's focus zooms to where it stands
 *   alone. Grouping therefore depends on positions only.
 * - A group stands on one of its members (`anchor`: the lowest id), not at
 *   their midpoint, and clusters merge by that point. Its pin therefore
 *   covers exactly what that rider's own pin covers: a group never hides a
 *   pickup or drop-off its riders were not already hiding (review of
 *   gridgo-web#410, finding 1).
 * - No `pinGroupsFor` cache: the map works the groups out again from the
 *   riders' current positions whenever it acts on them.
 * - `PinGroup` carries membership and geometry only; its face (`groupFace`)
 *   is worked out when it is drawn, because freshness and focus change
 *   between position updates.
 * - The fan is a round ring (riders' pins are round, not wide chips) and at
 *   most `MAX_FAN_RADIUS` px: a "small ring". Larger spots are listed.
 * - `partitionHolds` is new: the cheap check, on a live position update,
 *   that the groups drawn at the current zoom still hold, so a rider moving a
 *   few metres neither regroups the map nor makes groups flicker.
 *
 * Grouping is by on-screen overlap. In Web Mercator two points' pixel distance
 * depends on the zoom alone, not on where the map is panned, so the groups for
 * every whole zoom are worked out once per set of positions and a pan never
 * regroups anything. They are built from the deepest zoom outwards, merging
 * only, so groups nest: zooming in only ever splits one.
 */

/** What a pin needs for grouping: where it is, and what its group says about it. */
export type GroupablePin = {
  id: string;
  lat: number;
  lng: number;
  /** The rider the map is focused on: their group is drawn focused. */
  selected?: boolean;
  /** Said when this pin's group is the focused one. */
  name?: string;
  /** The position is a last known one, older than the freshness window. */
  stale?: boolean;
};

/** A pixel offset from a point, at the zoom it was worked out for. */
export type Offset = [number, number];

export type PinGroup = {
  /** Stable for the same members: their indices, sorted, joined. */
  key: string;
  /** Indices into the pins array. */
  members: number[];
  /** The member the numbered pin stands on: the one with the lowest id. */
  anchor: number;
  /** Where the numbered pin stands: the anchor's own point. */
  lat: number;
  lng: number;
  /** The first deeper zoom at which this group splits; null when it never does (one spot). */
  split: number | null;
  /** The pin's size, px. */
  width: number;
  height: number;
  /**
   * How far its members stand from its anchor at this zoom, px, when it was
   * worked out: a big group far out reaches further than touching.
   */
  reach: [number, number];
};

/** A same-spot group spread round its spot. */
export type PinFan = {
  /** Pin indices, in ring order. */
  members: number[];
  /** Each member's pin centre from the spot, px. */
  offsets: Offset[];
  /** Each member's click target, px (the pin, never under 44px). */
  targets: [number, number][];
  /** The ring's whole extent from the spot, px: [left, top, right, bottom]. */
  box: [number, number, number, number];
};

export type PinGroups = {
  /** The deepest zoom worked out (the map's own limit). */
  maxZoom: number;
  /** Below this zoom the groups at `lowZoom` stand for those zooms too. */
  lowZoom: number;
  /** Groups of two or more for each zoom from `lowZoom` to `maxZoom`. */
  zooms: Record<number, PinGroup[]>;
  /**
   * For each group that never splits: its fan, or null when no small ring
   * clears every target. The map lists those instead.
   */
  fans: Record<string, PinFan | null>;
  /** Every pin's size, px, for checking what a fan would cover. */
  sizes: [number, number][];
};

export type PinGroupOptions = {
  /** The map's deepest zoom; OSM tiles stop at 19. */
  maxZoom?: number;
};

/** The deepest zoom the map draws tiles for. */
export const PIN_GROUP_MAX_ZOOM = 19;
/** Where a click on a group that never splits takes the map before fanning it out: a street. */
export const FAN_ZOOM = 18;
/** Space kept between two pins, px. */
const GAP = 4;
/** A rider pin (`.gg-rider-pin`): a 40px disc. */
export const PIN_SIZE = { width: 40, height: 40 } as const;
/** A group pin (`.gg-rider-group`): a rider pin's disc; its focus ring is drawn inside it. */
export const GROUP_SIZE = { width: 40, height: 40 } as const;
/** The smallest click target. */
export const TOUCH = 44;
/** A ring wider than this is no longer small: list the riders instead. */
const MAX_FAN_RADIUS = 120;
/**
 * How far past touching a group's member may drift, px, before the groups
 * are worked out again: a rider idling at a group's edge does not flicker
 * in and out of it.
 */
const HOLD_SLACK = 8;

/** A pin's box, px, drawn centred on its point. */
export function pinSize(): { width: number; height: number } {
  return { ...PIN_SIZE };
}

/** A pin's click target: the pin, never under 44px either way. */
export function targetSize(size: { width: number; height: number }): {
  width: number;
  height: number;
} {
  return { width: Math.max(TOUCH, size.width), height: Math.max(TOUCH, size.height) };
}

/** Web Mercator, 256px tiles: where a point lands at a zoom, the same numbers Leaflet uses. */
export function projectPoint(
  lat: number,
  lng: number,
  zoom: number,
): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

type Box = { x: number; y: number; width: number; height: number };

/** Two boxes centred on their points touch, or come closer than `gap`. */
export function boxesOverlap(a: Box, b: Box, gap = GAP): boolean {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap &&
    Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap
  );
}

/**
 * What a group says, from what its members already say: "3 riders here", and
 * how a click answers. Old positions only when every member's is old.
 */
export function groupFace(
  pins: GroupablePin[],
  members: number[],
  action: "zoom" | "show" = "zoom",
): { count: number; stale: boolean; selected: boolean; title: string } {
  const rows = members.map((index) => pins[index]);
  const selected = rows.find((pin) => pin.selected);
  const stale = rows.length > 0 && rows.every((pin) => pin.stale);
  return {
    count: rows.length,
    stale,
    selected: !!selected,
    title: [
      `${rows.length} riders here`,
      stale ? "last known positions" : null,
      selected ? `including ${selected.name || "the rider shown"}` : null,
      action === "zoom" ? "press Enter to zoom" : "press Enter to show them",
    ]
      .filter(Boolean)
      .join(", "),
  };
}

type Cluster = {
  members: number[];
  /** The member it stands on: the lowest id. */
  anchor: number;
  lat: number;
  lng: number;
  width: number;
  height: number;
  x: number;
  y: number;
};

function groupBox(members: number[]): { width: number; height: number } {
  return members.length === 1 ? pinSize() : { ...GROUP_SIZE };
}

/** The member with the lowest id: where a group's pin stands. */
function anchorOf(pins: GroupablePin[], members: number[]): number {
  return members.reduce((best, index) =>
    pins[index]!.id < pins[best]!.id ? index : best,
  );
}

/** Merge every pair of clusters whose pins overlap at this zoom, until none do. */
function mergeAt(pins: GroupablePin[], clusters: Cluster[], zoom: number): Cluster[] {
  let live = clusters;
  for (const cluster of live)
    Object.assign(cluster, projectPoint(cluster.lat, cluster.lng, zoom));
  for (let pass = 0; pass < 50; pass += 1) {
    let merged = false;
    live.sort((a, b) => a.x - b.x);
    const widest = live.reduce((max, cluster) => Math.max(max, cluster.width), 0);
    const gone = new Set<Cluster>();
    for (let i = 0; i < live.length; i += 1) {
      const a = live[i];
      if (gone.has(a)) continue;
      for (let j = i + 1; j < live.length; j += 1) {
        const b = live[j];
        if (b.x - a.x >= (a.width + widest) / 2 + GAP) break;
        if (gone.has(b) || !boxesOverlap(a, b)) continue;
        // The merged pin stands on the lower-id anchor of the two.
        if (pins[b.anchor]!.id < pins[a.anchor]!.id) {
          a.anchor = b.anchor;
          a.lat = b.lat;
          a.lng = b.lng;
        }
        a.members = a.members.concat(b.members);
        Object.assign(a, groupBox(a.members), projectPoint(a.lat, a.lng, zoom));
        gone.add(b);
        merged = true;
      }
    }
    live = live.filter((cluster) => !gone.has(cluster));
    if (!merged) break;
  }
  return live;
}

/**
 * Where each member of a group that never splits goes when it fans out: a
 * ring round the spot, grown until no click target touches another or covers
 * the spot. Null when that takes a ring wider than a small one: list them instead.
 */
export function fanLayout(
  sizes: { width: number; height: number }[],
): Pick<PinFan, "offsets" | "targets" | "box"> | null {
  const count = sizes.length;
  const targets = sizes.map(targetSize);
  for (let radius = 40; radius <= MAX_FAN_RADIUS; radius += 6) {
    const spots = targets.map((size, index) => {
      // From the top, clockwise.
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      return {
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(angle) * radius),
        ...size,
      };
    });
    const clear = spots.every(
      (spot, index) =>
        !boxesOverlap(spot, { x: 0, y: 0, width: 12, height: 12 }, 0) &&
        spots.slice(index + 1).every((other) => !boxesOverlap(spot, other, 0)),
    );
    if (!clear) continue;
    const box: [number, number, number, number] = [
      Math.min(...spots.map((spot) => spot.x - spot.width / 2)),
      Math.min(...spots.map((spot) => spot.y - spot.height / 2)),
      Math.max(...spots.map((spot) => spot.x + spot.width / 2)),
      Math.max(...spots.map((spot) => spot.y + spot.height / 2)),
    ];
    return {
      offsets: spots.map((spot) => [spot.x, spot.y]),
      targets: targets.map((size) => [Math.round(size.width), Math.round(size.height)]),
      box: box.map(Math.round) as [number, number, number, number],
    };
  }
  return null;
}

/** The groups for every zoom, from the positions alone. */
export function pinGroupsByZoom(
  pins: GroupablePin[],
  options: PinGroupOptions = {},
): PinGroups {
  const maxZoom = options.maxZoom ?? PIN_GROUP_MAX_ZOOM;
  const zooms: Record<number, PinGroup[]> = {};
  const fans: Record<string, PinFan | null> = {};
  const sizes = pins.map(() => [PIN_SIZE.width, PIN_SIZE.height] as [number, number]);
  const placed = (pin: GroupablePin) =>
    Number.isFinite(pin.lat) && Number.isFinite(pin.lng);
  const fanFor = (key: string, members: number[]) => {
    if (key in fans) return;
    const layout = fanLayout(members.map(() => pinSize()));
    fans[key] = layout ? { members, ...layout } : null;
  };
  let clusters: Cluster[] = [];
  pins.forEach((pin, index) => {
    if (!placed(pin)) return;
    clusters.push({
      members: [index],
      anchor: index,
      lat: pin.lat,
      lng: pin.lng,
      x: 0,
      y: 0,
      ...pinSize(),
    });
  });
  let deeper = new Map<string, PinGroup>();
  let lowZoom = maxZoom;
  for (let zoom = maxZoom; zoom >= 0; zoom -= 1) {
    clusters = mergeAt(pins, clusters, zoom);
    const here = new Map<string, PinGroup>();
    const drawn: PinGroup[] = [];
    for (const cluster of clusters) {
      if (cluster.members.length < 2) continue;
      const members = cluster.members.slice().sort((a, b) => a - b);
      const key = members.join("-");
      const same = deeper.get(key);
      const reach: [number, number] = [0, 0];
      for (const index of members) {
        const at = projectPoint(pins[index]!.lat, pins[index]!.lng, zoom);
        reach[0] = Math.max(reach[0], Math.abs(at.x - cluster.x));
        reach[1] = Math.max(reach[1], Math.abs(at.y - cluster.y));
      }
      const group: PinGroup = {
        key,
        members,
        anchor: cluster.anchor,
        lat: cluster.lat,
        lng: cluster.lng,
        ...groupBox(members),
        split: zoom === maxZoom ? null : same ? same.split : zoom + 1,
        reach,
      };
      here.set(key, group);
      drawn.push(group);
      if (group.split == null) fanFor(key, members);
    }
    zooms[zoom] = drawn;
    deeper = here;
    lowZoom = zoom;
    if (clusters.length <= 1 || zoom === 0) break;
  }
  return { maxZoom, lowZoom, zooms, fans, sizes };
}

/** The zoom whose groups stand for a map zoom, clamped to the zooms worked out. */
export function groupZoom(
  groups: Pick<PinGroups, "maxZoom" | "lowZoom">,
  zoom: number,
): number {
  return Math.min(groups.maxZoom, Math.max(groups.lowZoom, Math.round(zoom)));
}

/** The groups to draw at a zoom. */
export function groupsAtZoom(groups: PinGroups, zoom: number): PinGroup[] {
  return groups.zooms[groupZoom(groups, zoom)] ?? [];
}

/** What a click on a group does: zoom to where it splits, or (one spot) zoom to its street and fan it out. */
export function groupTap(
  group: Pick<PinGroup, "split">,
  zoom: number,
): { zoom: number; fan: boolean } {
  if (group.split != null)
    return { zoom: Math.max(group.split, Math.round(zoom) + 1), fan: false };
  return { zoom: Math.max(FAN_ZOOM, Math.round(zoom)), fan: true };
}

/**
 * Whether a fan fits where the map shows it: every target inside the visible
 * map (`margin` in from each edge, less any panel) and clear of every other
 * pin drawn there. Positions are container pixels.
 */
export function fanFits(
  fan: Pick<PinFan, "offsets" | "targets">,
  spot: { x: number; y: number },
  view: {
    width: number;
    height: number;
    padTop?: number;
    padBottom?: number;
    margin?: number;
  },
  others: Box[] = [],
): boolean {
  const margin = view.margin ?? 8;
  const top = (view.padTop ?? 0) + margin;
  const bottom = view.height - (view.padBottom ?? 0) - margin;
  return fan.offsets.every(([dx, dy], index) => {
    const [width, height] = fan.targets[index];
    const box = { x: spot.x + dx, y: spot.y + dy, width, height };
    const inside =
      box.x - width / 2 >= margin &&
      box.x + width / 2 <= view.width - margin &&
      box.y - height / 2 >= top &&
      box.y + height / 2 <= bottom;
    return inside && others.every((other) => !boxesOverlap(box, other, 0));
  });
}

/**
 * Whether the groups drawn at a zoom still hold for new positions, so a live
 * update can keep them as they are: no two drawn pins touch, and every member
 * of a group is still within reach of the group's anchor (touching it, or as
 * far as the group reached when it was worked out, plus `HOLD_SLACK` so a
 * rider at the edge does not flicker in and out). One projection per pin and
 * one sweep: no grouping is redone. False means work the groups out again.
 */
export function partitionHolds(
  pins: GroupablePin[],
  drawn: Pick<PinGroup, "members" | "reach">[],
  zoom: number,
): boolean {
  const grouped = new Set<number>();
  const boxes: Box[] = [];
  const placed = (pin: GroupablePin | undefined): pin is GroupablePin =>
    !!pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lng);
  const at = pins.map((pin) =>
    placed(pin) ? projectPoint(pin.lat, pin.lng, zoom) : null,
  );
  const touch = (PIN_SIZE.width + GROUP_SIZE.width) / 2 + GAP;
  for (const group of drawn) {
    if (group.members.length < 2) return false;
    for (const index of group.members) {
      if (!placed(pins[index]) || grouped.has(index)) return false;
      grouped.add(index);
    }
    // The pin stands on the lowest-id member, where it is now.
    const anchor = { ...at[anchorOf(pins, group.members)]!, ...groupBox(group.members) };
    const reachX = Math.max(touch, group.reach[0]) + HOLD_SLACK;
    const reachY = Math.max(touch, group.reach[1]) + HOLD_SLACK;
    for (const index of group.members) {
      const point = at[index]!;
      if (Math.abs(point.x - anchor.x) > reachX || Math.abs(point.y - anchor.y) > reachY)
        return false;
    }
    boxes.push(anchor);
  }
  at.forEach((point, index) => {
    if (point && !grouped.has(index)) boxes.push({ ...point, ...PIN_SIZE });
  });
  boxes.sort((a, b) => a.x - b.x);
  const widest = boxes.reduce((max, box) => Math.max(max, box.width), 0);
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (boxes[j]!.x - boxes[i]!.x >= (boxes[i]!.width + widest) / 2) break;
      // Touching at all, not just within the gap: drawn pins that only came near stay apart.
      if (boxesOverlap(boxes[i]!, boxes[j]!, 0)) return false;
    }
  }
  return true;
}
