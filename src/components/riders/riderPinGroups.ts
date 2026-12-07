/**
 * Grouped rider pins on the live rider map (captain, 7 December 2026): riders
 * whose pins would overlap at the current zoom are one numbered pin. A click
 * zooms to where they come apart; riders at one spot fan out round it with a
 * line back to where each really is, or are listed when the fan would not fit
 * inside the map or would cover another pin, a pickup or a drop-off.
 *
 * This is the Leaflet side; the grouping itself is the pure
 * `@/components/maps/pinGroups` (shared with the client and rider apps).
 * It owns where each rider marker is, which icon it wears and whether it is on
 * the map; `RiderMap` owns the riders, their popups and the trip layers.
 *
 * Live updates: positions arrive every few seconds. What is drawn is worked
 * out again only when `partitionHolds` says the overlap at the current zoom
 * has changed; otherwise markers just move. Markers are reused by key (rider
 * id, or the group's sorted rider ids), and nothing here moves the camera
 * except a click on a group or a request to show a rider.
 *
 * Rules from the review of gridgo-web#410:
 * - What a click does (the zoom, fan or list) is worked out from where the
 *   riders are at that moment, never from the groups kept for drawing.
 * - An open fan or list closes as soon as any of its riders moves, goes
 *   stale, joins or leaves; a click opens a fresh one.
 * - A group stands on its lowest-id rider and is no bigger than a rider pin,
 *   so it never hides a stop its riders were not hiding.
 * - A live update never moves the camera and keeps an open rider popup current
 *   or closes it.
 * - Keyboard focus never falls to the page when its control goes away.
 */

import {
  FAN_ZOOM,
  fanFits,
  groupFace,
  groupsAtZoom,
  groupTap,
  GROUP_SIZE,
  partitionHolds,
  pinGroupsByZoom,
  PIN_SIZE,
  type GroupablePin,
  type Offset,
  type PinFan,
  type PinGroups,
} from "@/components/maps/pinGroups";
import type {
  LeafletHandler,
  LeafletLike,
  LeafletMap,
  LeafletMarker,
  LeafletPopup,
} from "@/components/maps/leaflet";

/** The zoom `RiderMap` has always shown a rider at; deeper only when that rider is still grouped there. */
export const FOCUS_ZOOM = 15;
/** Riders sit above pickups and drop-offs, as on dev; a fan sits above other riders. */
const RIDER_Z = 1000;
const FAN_Z = 2000;

export type RiderPinInput = {
  id: string;
  lat: number;
  lng: number;
  /** Spoken and listed. */
  name: string;
  /** Vehicle and plate, listed under the name. */
  summary: string;
  /** Position older than the freshness window. */
  stale: boolean;
  /** The pin as it is drawn today: `.gg-rider-pin` and its vehicle glyph. */
  pinHtml: string;
  /** The rider's popup, for showing them while their pin is inside a group. */
  popupHtml: string;
  marker: LeafletMarker;
};

/** Something on the map a fan must never cover. */
export type Obstacle = { lat: number; lng: number; width: number; height: number };

type Entry = RiderPinInput & {
  /** The icon last set: its html and anchor. */
  iconSig: string;
  onMap: boolean;
  /** Its pin's place in an open fan, px from its own point; null when not fanned. */
  fanned: Offset | null;
};

type DrawnGroup = {
  key: string;
  ids: string[];
  /** Its anchor's position: the lowest-id rider's. */
  lat: number;
  lng: number;
  marker: LeafletMarker;
  iconSig: string;
  title: string;
  onMap: boolean;
};

/** An open fan (riders' pins round their spot) or list (a popup on the group pin). */
type OpenSpot = {
  kind: "fan" | "list";
  key: string;
  /** Ring or list order. */
  ids: string[];
  /** Fan only: each pin's place round the spot, and its size. */
  offsets: Offset[];
  targets: [number, number][];
  /** Each rider's position and freshness when it opened: any change closes it. */
  seen: Map<string, string>;
  /** List only. */
  popup: LeafletPopup | null;
  content?: HTMLElement;
};

/** A rider's ordinary pin, or its pin in a fan (`fanned`: px from its own point, with a leader back). */
export function riderIcon(
  L: LeafletLike,
  pinHtml: string,
  fanned: Offset | null = null,
  /** A pickup or drop-off sits on the rider's point: stop the leader this far short of it, with no dot over it. */
  clearOf = 0,
) {
  const half = PIN_SIZE.width / 2;
  if (!fanned) {
    return L.divIcon({
      className: "gg-pin-host",
      html: pinHtml,
      iconSize: [PIN_SIZE.width, PIN_SIZE.height],
      iconAnchor: [half, half],
      popupAnchor: [0, -22],
    });
  }
  const [dx, dy] = fanned;
  // The leader runs from the pin's centre back to the rider's real point.
  const length = Math.hypot(dx, dy) || 1;
  const keep = Math.max(0, length - clearOf) / length;
  const [ex, ey] = [-dx * keep, -dy * keep].map((value) => Math.round(value * 10) / 10);
  const leader =
    `<svg class="gg-rider-fan__leader" aria-hidden="true" width="1" height="1" style="left:${half}px;top:${half}px">` +
    `<line class="gg-rider-fan__casing" x1="0" y1="0" x2="${ex}" y2="${ey}"/>` +
    `<line class="gg-rider-fan__line" x1="0" y1="0" x2="${ex}" y2="${ey}"/>` +
    (clearOf
      ? ""
      : `<circle class="gg-rider-fan__spot" cx="${-dx}" cy="${-dy}" r="3.5"/>`) +
    `</svg>`;
  return L.divIcon({
    className: "gg-pin-host gg-rider-fan",
    html: leader + pinHtml,
    iconSize: [PIN_SIZE.width, PIN_SIZE.height],
    iconAnchor: [half - dx, half - dy],
    popupAnchor: [dx, dy - 22],
  });
}

/** The exact count, its numeral sized to fit (three digits and more get a smaller face). */
function groupIcon(L: LeafletLike, count: number, stale: boolean, focused: boolean) {
  const digits = String(count).length;
  const classes = ["gg-rider-group"];
  if (digits >= 3) classes.push(`gg-rider-group--${Math.min(digits, 4)}`);
  if (stale) classes.push("gg-rider-group--stale");
  if (focused) classes.push("gg-rider-group--focused");
  const half = GROUP_SIZE.width / 2;
  return L.divIcon({
    className: "gg-pin-host",
    html: `<div class="${classes.join(" ")}"><span class="gg-rider-group__count">${count}</span></div>`,
    iconSize: [GROUP_SIZE.width, GROUP_SIZE.height],
    iconAnchor: [half, half],
    popupAnchor: [0, -22],
  });
}

/**
 * Change a marker or popup without Leaflet panning the map to keep its popup
 * in view: a live update never moves the camera (review of gridgo-web#410,
 * finding 3). Leaflet reads `autoPan` synchronously while it updates.
 */
export function withoutAutoPan(popup: LeafletPopup | undefined, change: () => void) {
  const options = popup?.options;
  if (!options) {
    change();
    return;
  }
  const was = options.autoPan;
  options.autoPan = false;
  try {
    change();
  } finally {
    options.autoPan = was;
  }
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** What an open fan or list shows: a rider's id, position and freshness. */
function snapshot(entry: Entry): string {
  return `${entry.lat},${entry.lng},${entry.stale}`;
}

export class RiderPinGroups {
  private readonly riders = new Map<string, Entry>();
  /** Rider ids in the order the current groups were worked out for (their indices). */
  private order: string[] = [];
  /** Only for what is drawn, and kept while `partitionHolds` says so; never for what a click does. */
  private result: PinGroups | null = null;
  private readonly drawn = new Map<string, DrawnGroup>();
  /** The open fan or list, and what its riders looked like when it opened. */
  private open: OpenSpot | null = null;
  /** A rider's popup shown on their group's pin ("Show on map" while they share a spot). */
  private riderPopup: { id: string; popup: LeafletPopup } | null = null;
  private moving = false;
  /** Runs when the camera move this class asked for settles. */
  private pending: (() => void) | null = null;
  /** The zoom the map last settled at: a lower one is a zoom out. */
  private settledZoom: number;
  private focusId: string | null = null;
  /** Positions or riders changed since the groups were last checked, or the zoom did. */
  private positionsChanged = true;
  private checkedZoom = Number.NaN;
  /** The map control keyboard focus was last on, and the riders it stood for. */
  private lastFocus: { element: Element; ids: string[] } | null = null;
  /** Focus to place once the next redraw has put the pins back. */
  private refocus: string[] | null = null;
  private readonly handlers: [string, LeafletHandler][];
  private readonly domHandlers: [string, (event: Event) => void][];

  /** For the performance note: full regroups, and cheap checks that kept the groups as they were. */
  readonly stats = { regroups: 0, holds: 0 };

  constructor(
    private readonly L: LeafletLike,
    private readonly map: LeafletMap,
    private readonly options: {
      /** Pickups and drop-offs drawn now: a fan never covers them. */
      obstacles: () => Obstacle[];
      /** A rider chosen from a group's list: what choosing them in the side list does. */
      onPick: (riderId: string) => void;
    },
  ) {
    this.settledZoom = map.getZoom();
    this.handlers = [
      ["movestart", () => (this.moving = true)],
      ["zoomend", () => this.onZoomEnd()],
      ["moveend", () => this.onMoveEnd()],
      ["click", () => this.closeOpen()],
      ["popupclose", (event) => this.onPopupClose(event.popup)],
    ];
    for (const [type, handler] of this.handlers) map.on(type, handler);
    this.domHandlers = [
      ["focusin", (event) => this.onFocusIn(event)],
      ["focusout", (event) => this.onFocusOut(event)],
    ];
    const container = map.getContainer?.();
    for (const [type, handler] of this.domHandlers)
      container?.addEventListener(type, handler);
  }

  destroy() {
    for (const [type, handler] of this.handlers) this.map.off(type, handler);
    const container = this.map.getContainer?.();
    for (const [type, handler] of this.domHandlers)
      container?.removeEventListener(type, handler);
    this.closeOpen();
    this.closeRiderPopup();
    for (const group of this.drawn.values()) group.marker.remove();
    this.drawn.clear();
    this.riders.clear();
    this.lastFocus = null;
  }

  /** The riders now drawn, with their positions. Markers are created by the caller, off the map. */
  sync(inputs: RiderPinInput[]) {
    const seen = new Set<string>();
    for (const input of inputs) {
      seen.add(input.id);
      const entry = this.riders.get(input.id);
      if (entry) {
        const moved = entry.lat !== input.lat || entry.lng !== input.lng;
        Object.assign(entry, input);
        if (moved) {
          withoutAutoPan(entry.marker.getPopup?.(), () =>
            entry.marker.setLatLng([input.lat, input.lng]),
          );
          this.positionsChanged = true;
        }
      } else {
        this.positionsChanged = true;
        // The caller made the marker with `riderIcon(L, pinHtml)`.
        this.riders.set(input.id, {
          ...input,
          iconSig: input.pinHtml,
          onMap: false,
          fanned: null,
        });
        this.decorate(
          input.marker,
          () => {
            const current = this.riders.get(input.id);
            return current ? `${current.name}, ${current.summary}` : "";
          },
          false,
        );
        input.marker.setZIndexOffset(RIDER_Z);
      }
    }
    // A rider who left: the caller has removed their marker with the rest of the trip.
    for (const id of this.riders.keys()) {
      if (seen.has(id)) continue;
      this.riders.delete(id);
      this.positionsChanged = true;
    }
    // An open fan or list is for the riders as they were: any change closes it.
    if (
      this.open &&
      this.open.ids.some(
        (id) =>
          !this.riders.has(id) ||
          this.open!.seen.get(id) !== snapshot(this.riders.get(id)!),
      )
    )
      // Focus moves only after the redraw below has replaced the old group.
      this.closeOpen(false);
    this.redraw();
  }

  /** The rider shown from the side list: their group, if any, is drawn focused. */
  setFocus(riderId: string | null) {
    if (this.focusId === riderId) return;
    this.focusId = riderId;
    this.redraw();
  }

  /**
   * Show one rider: zoom to where their pin stands alone (never less than
   * `FOCUS_ZOOM`, as before) and open their popup. A rider who shares a spot
   * with others is shown at that spot, their popup on the group pin. Worked
   * out from where the riders are now.
   */
  showRider(riderId: string): boolean {
    const entry = this.riders.get(riderId);
    if (!entry) return false;
    this.closeOpen();
    this.closeRiderPopup();
    const groups = this.regroup();
    const index = this.order.indexOf(riderId);
    let alone: number | null = null;
    for (let zoom = FOCUS_ZOOM; zoom <= groups.maxZoom; zoom += 1) {
      if (!groupsAtZoom(groups, zoom).some((group) => group.members.includes(index))) {
        alone = zoom;
        break;
      }
    }
    if (alone != null) {
      this.moveTo([entry.lat, entry.lng], alone, () => this.openRiderPopup(riderId));
      return true;
    }
    const zoom = Math.max(FAN_ZOOM, FOCUS_ZOOM);
    const spot = groupsAtZoom(groups, zoom).find((group) =>
      group.members.includes(index),
    )!;
    this.moveTo([spot.lat, spot.lng], zoom, () => this.openRiderPopup(riderId));
    return true;
  }

  /** The rider's own popup on their pin, or on their group's pin while they are inside one. */
  private openRiderPopup(riderId: string) {
    const entry = this.riders.get(riderId);
    if (!entry) return;
    if (entry.onMap) {
      entry.marker.openPopup();
      this.focusTarget([riderId]);
      return;
    }
    const group = this.groupOf(riderId);
    if (!group) return;
    const popup = this.L.popup({ offset: [0, -GROUP_SIZE.height / 2 - 2] })
      .setLatLng([group.lat, group.lng])
      .setContent(entry.popupHtml);
    this.riderPopup = { id: riderId, popup };
    popup.openOn(this.map);
    this.focusTarget([riderId]);
  }

  private closeRiderPopup() {
    const open = this.riderPopup;
    if (!open) return;
    this.riderPopup = null;
    this.map.closePopup(open.popup);
  }

  /** A popup on a group pin follows its rider: closed when they leave or stand alone, else kept current. */
  private keepRiderPopup() {
    const open = this.riderPopup;
    if (!open) return;
    const entry = this.riders.get(open.id);
    const group = entry && !entry.onMap ? this.groupOf(open.id) : undefined;
    if (!entry || !group) {
      this.closeRiderPopup();
      return;
    }
    withoutAutoPan(open.popup, () =>
      open.popup.setLatLng([group.lat, group.lng]).setContent(entry.popupHtml),
    );
  }

  // Groups -----------------------------------------------------------------

  private pins(): GroupablePin[] {
    return this.order.map((id) => {
      const entry = this.riders.get(id)!;
      return {
        id,
        lat: entry.lat,
        lng: entry.lng,
        name: entry.name,
        stale: entry.stale,
        selected: id === this.focusId,
      };
    });
  }

  /** The groups for every zoom from where the riders are now. */
  private regroup(): PinGroups {
    this.order = [...this.riders.keys()];
    this.result = pinGroupsByZoom(this.pins(), { maxZoom: this.map.getMaxZoom() });
    this.positionsChanged = false;
    this.checkedZoom = this.map.getZoom();
    this.stats.regroups += 1;
    return this.result;
  }

  /** What is drawn: kept while the overlap at this zoom holds (no flicker), else worked out again. */
  private ensureGroups() {
    const zoom = this.map.getZoom();
    if (this.result && !this.positionsChanged && zoom === this.checkedZoom) return;
    const gone = this.order.some((id) => !this.riders.has(id));
    if (this.result && !gone) {
      // Riders who arrived join the end, so every index already worked out stays put.
      for (const id of this.riders.keys())
        if (!this.order.includes(id)) this.order.push(id);
      if (partitionHolds(this.pins(), groupsAtZoom(this.result, zoom), zoom)) {
        this.positionsChanged = false;
        this.checkedZoom = zoom;
        this.stats.holds += 1;
        return;
      }
    }
    this.regroup();
  }

  private centre(ids: string[]): [number, number] {
    let lat = 0;
    let lng = 0;
    for (const id of ids) {
      const entry = this.riders.get(id)!;
      lat += entry.lat;
      lng += entry.lng;
    }
    return [lat / ids.length, lng / ids.length];
  }

  /** The member a group stands on: the lowest id, as in `pinGroups`. */
  private anchorOf(ids: string[]): Entry {
    return this.riders.get(ids.reduce((best, id) => (id < best ? id : best)))!;
  }

  private groupOf(riderId: string): DrawnGroup | undefined {
    return [...this.drawn.values()].find((group) => group.ids.includes(riderId));
  }

  private redraw() {
    if (this.riders.size === 0) {
      this.order = [];
      this.result = null;
    } else {
      this.ensureGroups();
    }
    const zoom = this.map.getZoom();
    const pins = this.pins();
    const next = new Map<string, DrawnGroup>();
    for (const group of this.result ? groupsAtZoom(this.result, zoom) : []) {
      const ids = group.members.map((index) => this.order[index]!);
      const key = ids.slice().sort().join("\n");
      const anchor = this.anchorOf(ids);
      const [lat, lng] = [anchor.lat, anchor.lng];
      // Words only: what a click does is worked out when it happens.
      const atSpot = group.split == null && zoom >= FAN_ZOOM;
      const face = groupFace(pins, group.members, atSpot ? "show" : "zoom");
      const iconSig = `${face.count}|${face.stale}|${face.selected}`;
      let drawn = this.drawn.get(key);
      if (!drawn) {
        const marker = this.L.marker([lat, lng], {
          icon: groupIcon(this.L, face.count, face.stale, face.selected),
          zIndexOffset: RIDER_Z,
          keyboard: true,
        });
        drawn = { key, ids, lat, lng, marker, iconSig, title: face.title, onMap: false };
        const self = drawn;
        marker.on("click", () => this.onGroupClick(self.key));
        this.decorate(
          marker,
          () => self.title,
          true,
          () => this.onGroupClick(self.key),
        );
      } else {
        if (drawn.lat !== lat || drawn.lng !== lng) drawn.marker.setLatLng([lat, lng]);
        if (drawn.iconSig !== iconSig) {
          drawn.marker.setIcon(groupIcon(this.L, face.count, face.stale, face.selected));
          drawn.iconSig = iconSig;
        }
        if (drawn.title !== face.title) this.label(drawn.marker, face.title, true);
        drawn.title = face.title;
      }
      Object.assign(drawn, { ids, lat, lng });
      next.set(key, drawn);
    }
    // A rider joined or left the open group: close it; the placing below puts every pin back.
    if (this.open && !next.has(this.open.key)) this.closeOpen(false);
    for (const [key, group] of this.drawn) {
      if (!next.has(key)) group.marker.remove();
    }
    this.drawn.clear();
    for (const [key, group] of next) this.drawn.set(key, group);
    this.place();
    if (this.open?.kind === "fan" && !this.fits(this.open)) this.closeOpen();
    this.keepRiderPopup();
    const refocus = this.refocus;
    this.refocus = null;
    if (refocus) this.focusTarget(refocus);
    else this.restoreFocus();
  }

  /** Which markers are on the map, and which icon each wears. */
  private place() {
    const grouped = new Set([...this.drawn.values()].flatMap((group) => group.ids));
    const fanned = new Map<string, Offset>();
    const clear = new Map<string, number>();
    const fan = this.open?.kind === "fan" ? this.open : null;
    if (fan) {
      const spot = this.map.latLngToContainerPoint(this.spotOf(fan));
      const stops = this.options.obstacles().map((stop) => ({
        ...this.map.latLngToContainerPoint([stop.lat, stop.lng]),
        half: Math.max(stop.width, stop.height) / 2,
      }));
      fan.ids.forEach((id, index) => {
        const entry = this.riders.get(id)!;
        const own = this.map.latLngToContainerPoint([entry.lat, entry.lng]);
        const [dx, dy] = fan.offsets[index]!;
        // The ring is laid out round the spot; each pin is anchored at its rider's own point.
        fanned.set(id, [
          Math.round(spot.x + dx - own.x),
          Math.round(spot.y + dy - own.y),
        ]);
        // A pickup or drop-off at the rider's point stays uncovered: the leader stops at its edge.
        const under = stops.find(
          (stop) =>
            Math.abs(stop.x - own.x) < stop.half && Math.abs(stop.y - own.y) < stop.half,
        );
        if (under) clear.set(id, Math.ceil(under.half));
      });
    }
    for (const group of this.drawn.values()) {
      this.show(group, fan?.key !== group.key, () => group.marker);
    }
    for (const entry of this.riders.values()) {
      const offset = fanned.get(entry.id) ?? null;
      const clearOf = clear.get(entry.id) ?? 0;
      const iconSig = offset
        ? `${entry.pinHtml}@${offset.join(",")}/${clearOf}`
        : entry.pinHtml;
      if (entry.iconSig !== iconSig) {
        const wasFanned = entry.fanned != null;
        entry.marker.setIcon(riderIcon(this.L, entry.pinHtml, offset, clearOf));
        if (wasFanned !== (offset != null))
          entry.marker.setZIndexOffset(offset ? FAN_Z : RIDER_Z);
        entry.iconSig = iconSig;
      }
      entry.fanned = offset;
      this.show(entry, offset != null || !grouped.has(entry.id), () => entry.marker);
    }
  }

  private show(item: { onMap: boolean }, visible: boolean, marker: () => LeafletMarker) {
    if (visible === item.onMap) return;
    if (visible) marker().addTo(this.map);
    else marker().remove();
    item.onMap = visible;
  }

  // Clicks -----------------------------------------------------------------

  /**
   * Zoom to where the group's riders come apart, or open their spot. Worked out
   * from where they are at the moment of the click, never from what was drawn.
   */
  private onGroupClick(key: string) {
    // One group action per camera move: a second click while the map moves is dropped.
    if (this.moving) return;
    const drawn = this.drawn.get(key);
    if (!drawn) return;
    const anchorId = this.anchorOf(drawn.ids).id;
    this.closeOpen();
    this.closeRiderPopup();
    const zoom = this.map.getZoom();
    const groups = this.regroup();
    this.redraw();
    const index = this.order.indexOf(anchorId);
    const group = groupsAtZoom(groups, zoom).find((candidate) =>
      candidate.members.includes(index),
    );
    // They have already come apart where they are now: the redraw shows them.
    if (!group) return;
    const tap = groupTap(group, zoom);
    // The camera centres on the riders; the pin stands on one of them.
    this.moveTo(
      this.centre(group.members.map((member) => this.order[member]!)),
      Math.min(tap.zoom, this.map.getMaxZoom()),
      () => {
        if (tap.fan) this.openSpot(anchorId);
      },
    );
  }

  /** After the zoom, from where the riders are now: fan the spot out where it fits, else list them. */
  private openSpot(anchorId: string) {
    if (!this.riders.has(anchorId)) return;
    const zoom = this.map.getZoom();
    const groups = this.regroup();
    this.redraw();
    const index = this.order.indexOf(anchorId);
    const group = groupsAtZoom(groups, zoom).find((candidate) =>
      candidate.members.includes(index),
    );
    // They moved apart, or no longer share one spot, on the way: what is drawn is what there is.
    if (!group || group.split != null) return;
    const key = group.members
      .map((member) => this.order[member]!)
      .sort()
      .join("\n");
    const drawn = this.drawn.get(key);
    if (!drawn) return;
    const layout = groups.fans[group.key];
    if (layout) {
      const candidate = this.spot("fan", drawn, {
        ids: layout.members.map((member) => this.order[member]!),
        offsets: layout.offsets,
        targets: layout.targets,
      });
      if (this.fits(candidate)) {
        this.open = candidate;
        this.place();
        // Keyboard: the first fanned pin takes focus from the group that went away.
        this.focusTarget([candidate.ids[0]!, ...candidate.ids]);
        return;
      }
    }
    this.showList(drawn);
  }

  private spot(
    kind: OpenSpot["kind"],
    group: DrawnGroup,
    fan: { ids: string[]; offsets: Offset[]; targets: [number, number][] } = {
      ids: group.ids,
      offsets: [],
      targets: [],
    },
  ): OpenSpot {
    const seen = new Map<string, string>();
    for (const id of fan.ids) seen.set(id, snapshot(this.riders.get(id)!));
    return { kind, key: group.key, ...fan, seen, popup: null };
  }

  /** Where an open spot's ring is laid out: the rider its group pin stands on. */
  private spotOf(open: OpenSpot): [number, number] {
    const anchor = this.anchorOf(open.ids);
    return [anchor.lat, anchor.lng];
  }

  /** The fan fits wholly inside the map and covers no other pin, group, pickup or drop-off. */
  private fits(fan: OpenSpot): boolean {
    const size = this.map.getSize();
    const spot = this.map.latLngToContainerPoint(this.spotOf(fan));
    const others: { x: number; y: number; width: number; height: number }[] = [];
    // A group's footprint is GROUP_SIZE, its focused ring included (drawn inside it).
    for (const group of this.drawn.values()) {
      if (group.key === fan.key) continue;
      others.push({
        ...this.map.latLngToContainerPoint([group.lat, group.lng]),
        ...GROUP_SIZE,
      });
    }
    const grouped = new Set([...this.drawn.values()].flatMap((group) => group.ids));
    for (const entry of this.riders.values()) {
      if (grouped.has(entry.id)) continue;
      others.push({
        ...this.map.latLngToContainerPoint([entry.lat, entry.lng]),
        ...PIN_SIZE,
      });
    }
    for (const stop of this.options.obstacles()) {
      others.push({
        ...this.map.latLngToContainerPoint([stop.lat, stop.lng]),
        width: stop.width,
        height: stop.height,
      });
    }
    const layout: PinFan = {
      members: [],
      offsets: fan.offsets,
      targets: fan.targets,
      box: [0, 0, 0, 0],
    };
    return fanFits(layout, spot, { width: size.x, height: size.y }, others);
  }

  private showList(group: DrawnGroup) {
    const content = document.createElement("div");
    content.className = "gg-rider-list";
    const heading = document.createElement("p");
    heading.className = "gg-rider-list__title";
    heading.textContent = `${group.ids.length} riders here`;
    content.appendChild(heading);
    const rows = document.createElement("ul");
    rows.className = "gg-rider-list__rows";
    const ids = group.ids;
    for (const id of ids) {
      const entry = this.riders.get(id);
      if (!entry) continue;
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gg-rider-list__row";
      button.dataset.riderId = id;
      const name = document.createElement("span");
      name.className = "gg-rider-list__name";
      name.textContent = entry.name;
      const summary = document.createElement("span");
      summary.className = "gg-rider-list__summary";
      summary.textContent = entry.stale
        ? `${entry.summary} · last known position`
        : entry.summary;
      button.append(name, summary);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.closeOpen();
        this.options.onPick(id);
      });
      row.appendChild(button);
      rows.appendChild(row);
    }
    content.appendChild(rows);
    // Escape closes the list and gives focus back to the group pin.
    content.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      this.closeOpen();
    });
    const popup = this.L.popup({
      className: "gg-rider-list-popup",
      offset: [0, -GROUP_SIZE.height / 2 - 2],
      maxHeight: 280,
      minWidth: 220,
    })
      .setLatLng([group.lat, group.lng])
      .setContent(content);
    this.open = { ...this.spot("list", group), ids, popup, content };
    popup.openOn(this.map);
    content.querySelector("button")?.focus();
  }

  /**
   * Fold the open fan, or close the open list. Keyboard focus that was inside
   * it goes to the group pin, else the riders' own pins, else the map.
   */
  private closeOpen(redraw = true) {
    const open = this.open;
    if (!open) return;
    this.open = null;
    const inside = this.focusInside(open);
    if (open.popup) this.map.closePopup(open.popup);
    // The pins always go back; only where focus goes depends on it having been inside.
    if (redraw) {
      this.place();
      if (inside) this.focusTarget(open.ids);
    } else if (inside) {
      // The redraw that follows puts the pins back and replaces the old group first.
      this.refocus = open.ids;
    }
  }

  private focusInside(open: OpenSpot): boolean {
    if (typeof document === "undefined") return false;
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    if (open.content?.contains(active)) return true;
    return open.ids.some((id) => {
      const element = this.riders.get(id)?.marker.getElement();
      return !!element && element.contains(active);
    });
  }

  private onPopupClose(popup: LeafletPopup | undefined) {
    const list = this.open?.popup && popup === this.open.popup ? this.open : null;
    if (list) {
      // Closed by Leaflet (its close button, a click on the map): focus left with it goes to the group.
      this.open = null;
      queueMicrotask(() => {
        const active = document.activeElement;
        if (!active || active === document.body) this.focusTarget(list.ids);
      });
    }
    if (this.riderPopup && popup === this.riderPopup.popup) this.riderPopup = null;
  }

  // Camera -----------------------------------------------------------------

  private moveTo(latlng: [number, number], zoom: number, then: () => void) {
    this.pending = then;
    this.moving = true;
    this.map.setView(latlng, zoom, { animate: !reducedMotion() });
  }

  private onZoomEnd() {
    const zoom = this.map.getZoom();
    // Any zoom out from where the map last settled folds a fan (or closes a list).
    if (zoom < this.settledZoom) this.closeOpen(false);
    this.settledZoom = zoom;
    this.redraw();
  }

  private onMoveEnd() {
    this.moving = false;
    this.settledZoom = this.map.getZoom();
    const then = this.pending;
    this.pending = null;
    if (this.open?.kind === "fan" && !this.fits(this.open)) this.closeOpen();
    then?.();
  }

  // Keyboard focus ---------------------------------------------------------

  /** The first of these riders' own pins on the map, else the group holding one, else the map itself. */
  private focusTarget(ids: string[]) {
    if (typeof document === "undefined") return;
    const size = this.map.getSize();
    // A pin out of view would make Leaflet pan to it on focus: the map takes focus instead.
    const inView = (lat: number, lng: number) => {
      const at = this.map.latLngToContainerPoint([lat, lng]);
      return at.x >= 0 && at.y >= 0 && at.x <= size.x && at.y <= size.y;
    };
    for (const id of ids) {
      const entry = this.riders.get(id);
      if (!entry) continue;
      const element = entry.onMap ? entry.marker.getElement() : undefined;
      if (element && inView(entry.lat, entry.lng)) {
        (element as HTMLElement).focus();
        return;
      }
      const group = this.groupOf(id);
      const groupElement = group?.onMap ? group.marker.getElement() : undefined;
      if (group && groupElement && inView(group.lat, group.lng)) {
        groupElement.focus();
        return;
      }
    }
    this.map.getContainer?.()?.focus();
  }

  private onFocusIn(event: Event) {
    const target = event.target as Element | null;
    if (!target) return;
    const row = target.closest?.("[data-rider-id]") as HTMLElement | null;
    if (row && this.open?.content?.contains(row)) {
      this.lastFocus = { element: target, ids: [row.dataset.riderId!, ...this.open.ids] };
      return;
    }
    for (const group of this.drawn.values()) {
      if (group.marker.getElement()?.contains(target)) {
        // Ids only: a rider in it may already have left (the group is replaced on the next redraw).
        this.lastFocus = { element: target, ids: group.ids.slice().sort() };
        return;
      }
    }
    for (const entry of this.riders.values()) {
      if (entry.marker.getElement()?.contains(target)) {
        const group = this.open?.ids.includes(entry.id) ? this.open.ids : [];
        this.lastFocus = { element: target, ids: [entry.id, ...group] };
        return;
      }
    }
    this.lastFocus = null;
  }

  private onFocusOut(event: Event) {
    const target = event.target as Element | null;
    // Focus that moved away on purpose (still on the page) is not ours to bring back.
    queueMicrotask(() => {
      if (this.lastFocus?.element === target && target?.isConnected)
        this.lastFocus = null;
    });
  }

  /** The focused control went away with a redraw: focus never falls to the page. */
  private restoreFocus() {
    const last = this.lastFocus;
    if (!last || last.element.isConnected || typeof document === "undefined") return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) {
      this.lastFocus = null;
      return;
    }
    this.focusTarget(last.ids);
  }

  // Accessibility ----------------------------------------------------------

  /** Name the marker's element whenever Leaflet (re)creates it; groups also answer Enter and Space. */
  private decorate(
    marker: LeafletMarker,
    title: () => string,
    hover: boolean,
    activate?: () => void,
  ) {
    marker.on("add", () => {
      const element = marker.getElement();
      if (!element) return;
      // Leaflet already makes the element a focusable button (`keyboard: true`).
      this.label(marker, title(), hover);
      element.addEventListener("keydown", (event) => {
        if (activate && (event.key === "Enter" || event.key === " ")) {
          // Leaflet turns Enter's keypress into a click; take it here once, for both keys.
          event.preventDefault();
          event.stopPropagation();
          activate();
        } else if (event.key === "Escape" && this.open?.kind === "fan") {
          event.preventDefault();
          this.closeOpen();
        }
      });
    });
  }

  /** The accessible name; a group also shows it on hover (a rider pin keeps today's behaviour: none). */
  private label(marker: LeafletMarker, title: string, hover: boolean) {
    const element = marker.getElement();
    if (!element || !title) return;
    element.setAttribute("aria-label", title);
    if (hover) element.title = title;
  }
}
