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
 * Live updates: positions arrive every few seconds. The groups are worked out
 * again only when `partitionHolds` says the overlap at the current zoom has
 * changed; otherwise markers just move. Markers are reused by key (rider id,
 * or the group's sorted rider ids), and nothing here moves the camera except
 * a click on a group or a request to show a rider.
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
  lat: number;
  lng: number;
  split: number | null;
  fan: PinFan | null;
  marker: LeafletMarker;
  iconSig: string;
  title: string;
  onMap: boolean;
};

type OpenFan = {
  key: string;
  /** Ring order. */
  ids: string[];
  offsets: Offset[];
  targets: [number, number][];
  /** The zoom it opened at: any zoom out folds it. */
  zoom: number;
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

function groupIcon(L: LeafletLike, count: number, stale: boolean, focused: boolean) {
  const classes = ["gg-rider-group"];
  if (stale) classes.push("gg-rider-group--stale");
  if (focused) classes.push("gg-rider-group--focused");
  const half = GROUP_SIZE.width / 2;
  return L.divIcon({
    className: "gg-pin-host",
    html: `<div class="${classes.join(" ")}"><span class="gg-rider-group__count">${count > 99 ? "99+" : count}</span></div>`,
    iconSize: [GROUP_SIZE.width, GROUP_SIZE.height],
    iconAnchor: [half, half],
    popupAnchor: [0, -half - 2],
  });
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export class RiderPinGroups {
  private readonly riders = new Map<string, Entry>();
  /** Rider ids in the order the current groups were worked out for (their indices). */
  private order: string[] = [];
  private result: PinGroups | null = null;
  private readonly drawn = new Map<string, DrawnGroup>();
  private fan: OpenFan | null = null;
  private list: { key: string; popup: LeafletPopup } | null = null;
  private moving = false;
  /** Runs when the camera move this class asked for settles. */
  private pending: (() => void) | null = null;
  private focusId: string | null = null;
  /** Positions or riders changed since the groups were last checked, or the zoom did. */
  private positionsChanged = true;
  private checkedZoom = Number.NaN;
  private readonly handlers: [string, LeafletHandler][];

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
    this.handlers = [
      ["movestart", () => (this.moving = true)],
      ["zoomend", () => this.onZoomEnd()],
      ["moveend", () => this.onMoveEnd()],
      ["click", () => this.closeAll()],
      ["popupclose", (event) => this.onPopupClose(event.popup)],
    ];
    for (const [type, handler] of this.handlers) map.on(type, handler);
  }

  destroy() {
    for (const [type, handler] of this.handlers) this.map.off(type, handler);
    this.closeList();
    for (const group of this.drawn.values()) group.marker.remove();
    this.drawn.clear();
    this.riders.clear();
    this.fan = null;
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
          entry.marker.setLatLng([input.lat, input.lng]);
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
   * with others is shown at that spot, their popup on the group pin.
   */
  showRider(riderId: string): boolean {
    const entry = this.riders.get(riderId);
    if (!entry) return false;
    this.closeAll();
    this.ensureGroups();
    const groups = this.result!;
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
    this.moveTo(
      this.centre(spot.members.map((member) => this.order[member]!)),
      zoom,
      () => this.openRiderPopup(riderId),
    );
    return true;
  }

  /** The rider's own popup on their pin, or on their group's pin while they are inside one. */
  private openRiderPopup(riderId: string) {
    const entry = this.riders.get(riderId);
    if (!entry) return;
    if (entry.onMap) {
      entry.marker.openPopup();
      return;
    }
    const group = [...this.drawn.values()].find((candidate) =>
      candidate.ids.includes(riderId),
    );
    if (!group) return;
    this.L.popup({ offset: [0, -GROUP_SIZE.height / 2 - 2] })
      .setLatLng([group.lat, group.lng])
      .setContent(entry.popupHtml)
      .openOn(this.map);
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

  /** Keep the groups if they still hold at this zoom, else work them out again. */
  private ensureGroups() {
    const zoom = this.map.getZoom();
    if (this.result && !this.positionsChanged && zoom === this.checkedZoom) return;
    this.positionsChanged = false;
    this.checkedZoom = zoom;
    const gone = this.order.some((id) => !this.riders.has(id));
    if (this.result && !gone) {
      // Riders who arrived join the end, so every index already worked out stays put.
      for (const id of this.riders.keys())
        if (!this.order.includes(id)) this.order.push(id);
      if (partitionHolds(this.pins(), groupsAtZoom(this.result, zoom), zoom)) {
        this.stats.holds += 1;
        return;
      }
    }
    this.order = [...this.riders.keys()];
    this.result = pinGroupsByZoom(this.pins(), { maxZoom: this.map.getMaxZoom() });
    this.stats.regroups += 1;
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
    const grouped = new Set<string>();
    for (const group of this.result ? groupsAtZoom(this.result, zoom) : []) {
      const ids = group.members.map((index) => this.order[index]!);
      const key = ids.slice().sort().join("\n");
      const [lat, lng] = this.centre(ids);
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
        drawn = {
          key,
          ids,
          lat,
          lng,
          split: group.split,
          fan: null,
          marker,
          iconSig,
          title: face.title,
          onMap: false,
        };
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
      Object.assign(drawn, { ids, lat, lng, split: group.split });
      drawn.fan = group.split == null ? (this.result!.fans[group.key] ?? null) : null;
      next.set(key, drawn);
      for (const id of ids) grouped.add(id);
    }
    // Its group is gone (a rider left or joined): the placing below puts every pin back.
    if (this.fan && !next.has(this.fan.key)) this.fan = null;
    if (this.list && !next.has(this.list.key)) this.closeList();
    for (const [key, group] of this.drawn) {
      if (!next.has(key)) group.marker.remove();
    }
    this.drawn.clear();
    for (const [key, group] of next) this.drawn.set(key, group);
    this.place(grouped);
    if (this.fan && !this.fanStillFits()) this.fold();
  }

  /** Which markers are on the map, and which icon each wears. */
  private place(grouped: Set<string>) {
    const fanned = new Map<string, Offset>();
    const clear = new Map<string, number>();
    if (this.fan) {
      const spot = this.map.latLngToContainerPoint(this.centre(this.fan.ids));
      const stops = this.options.obstacles().map((stop) => ({
        ...this.map.latLngToContainerPoint([stop.lat, stop.lng]),
        half: Math.max(stop.width, stop.height) / 2,
      }));
      this.fan.ids.forEach((id, index) => {
        const entry = this.riders.get(id)!;
        const own = this.map.latLngToContainerPoint([entry.lat, entry.lng]);
        const [dx, dy] = this.fan!.offsets[index]!;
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
      this.show(group, !(this.fan && this.fan.key === group.key), () => group.marker);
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

  private onGroupClick(key: string) {
    // One group action per camera move: a second click while the map moves is dropped.
    if (this.moving) return;
    const group = this.drawn.get(key);
    if (!group) return;
    this.closeAll();
    const zoom = this.map.getZoom();
    const tap = groupTap(group, zoom);
    this.moveTo([group.lat, group.lng], Math.min(tap.zoom, this.map.getMaxZoom()), () => {
      if (tap.fan) this.openSpot(key);
    });
  }

  /** After the zoom: fan the spot out where it fits, else list its riders. */
  private openSpot(key: string) {
    const group = this.drawn.get(key);
    if (!group) return;
    const zoom = this.map.getZoom();
    if (group.fan) {
      const order = group.fan.members.map((index) => this.order[index]!);
      const candidate: OpenFan = {
        key,
        ids: order,
        offsets: group.fan.offsets,
        targets: group.fan.targets,
        zoom,
      };
      if (this.fits(candidate)) {
        this.fan = candidate;
        this.place(new Set(this.grouped()));
        // Keyboard: the first fanned pin takes focus from the group that went away.
        this.riders.get(order[0]!)?.marker.getElement()?.focus();
        return;
      }
    }
    this.showList(group);
  }

  private grouped(): string[] {
    return [...this.drawn.values()].flatMap((group) => group.ids);
  }

  private fits(fan: OpenFan): boolean {
    const size = this.map.getSize();
    const spot = this.map.latLngToContainerPoint(this.centre(fan.ids));
    const others: { x: number; y: number; width: number; height: number }[] = [];
    for (const group of this.drawn.values()) {
      if (group.key === fan.key) continue;
      others.push({
        ...this.map.latLngToContainerPoint([group.lat, group.lng]),
        ...GROUP_SIZE,
      });
    }
    const inGroup = new Set(this.grouped());
    for (const entry of this.riders.values()) {
      if (inGroup.has(entry.id)) continue;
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
    return fanFits(fan, spot, { width: size.x, height: size.y }, others);
  }

  private fanStillFits(): boolean {
    return !!this.fan && this.fits(this.fan);
  }

  /** Fold the open fan back into its group pin; keyboard focus inside it goes to the group. */
  private fold() {
    const fan = this.fan;
    if (!fan) return;
    const focused =
      typeof document !== "undefined" &&
      fan.ids.some((id) => {
        const element = this.riders.get(id)?.marker.getElement();
        return !!element && element.contains(document.activeElement);
      });
    this.fan = null;
    this.place(new Set(this.grouped()));
    if (focused) this.drawn.get(fan.key)?.marker.getElement()?.focus();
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
    for (const id of group.ids) {
      const entry = this.riders.get(id);
      if (!entry) continue;
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gg-rider-list__row";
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
        this.closeList();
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
      this.closeList();
      this.drawn.get(group.key)?.marker.getElement()?.focus();
    });
    const popup = this.L.popup({
      className: "gg-rider-list-popup",
      offset: [0, -GROUP_SIZE.height / 2 - 2],
      maxHeight: 280,
      minWidth: 220,
    })
      .setLatLng([group.lat, group.lng])
      .setContent(content);
    this.list = { key: group.key, popup };
    popup.openOn(this.map);
    content.querySelector("button")?.focus();
  }

  private closeList() {
    const list = this.list;
    if (!list) return;
    this.list = null;
    this.map.closePopup(list.popup);
  }

  private closeAll() {
    this.closeList();
    this.fold();
  }

  private onPopupClose(popup: LeafletPopup | undefined) {
    if (this.list && popup === this.list.popup) this.list = null;
  }

  // Camera -----------------------------------------------------------------

  private moveTo(latlng: [number, number], zoom: number, then: () => void) {
    this.pending = then;
    this.moving = true;
    this.map.setView(latlng, zoom, { animate: !reducedMotion() });
  }

  private onZoomEnd() {
    // Any zoom out folds a fan; zooming in keeps it while it fits.
    if (this.fan && this.map.getZoom() < this.fan.zoom) this.fold();
    this.redraw();
  }

  private onMoveEnd() {
    this.moving = false;
    const then = this.pending;
    this.pending = null;
    if (this.fan && !this.fanStillFits()) this.fold();
    then?.();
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
        } else if (event.key === "Escape" && this.fan) {
          event.preventDefault();
          this.fold();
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
