import { projectPoint } from "@/components/maps/pinGroups";

/**
 * A small stand-in for the parts of Leaflet 1.9 the portal's maps use, for
 * jsdom tests: Web Mercator positions (the same numbers Leaflet uses), the
 * map's move/zoom event order, markers that build a DOM element while they
 * are on the map (a divIcon's element is reused on `setIcon`, as Leaflet
 * does), popups, and a log of every marker call. A change to an open popup,
 * or to a marker whose popup is open, counts an auto-pan request
 * (`map.autoPans`) unless that popup's `autoPan` is off at that moment, as
 * Leaflet's `_adjustPan` does. With `animate`, a `setView`
 * that may animate stays in motion until `finishMove()`, like a real zoom
 * animation; otherwise it settles at once (reduced motion).
 */

type Handler = (event: Record<string, unknown>) => void;

type DivIconOptions = {
  className: string;
  html: string;
  iconSize: [number, number];
  iconAnchor: [number, number];
  popupAnchor: [number, number];
};

class Events {
  private handlers = new Map<string, Set<Handler>>();
  on(type: string, handler: Handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
    return this;
  }
  off(type: string, handler: Handler) {
    this.handlers.get(type)?.delete(handler);
    return this;
  }
  fire(type: string, event: Record<string, unknown> = {}) {
    for (const handler of [...(this.handlers.get(type) ?? [])])
      handler({ type, ...event });
    return this;
  }
}

export type MarkerCall = "addTo" | "remove" | "setIcon" | "setLatLng";

export class FakeMarker extends Events {
  map: FakeMap | null = null;
  element: HTMLElement | null = null;
  popupHtml: string | null = null;
  popupOpen = false;
  /** The bound popup's options: Leaflet's `autoPan` defaults to on. */
  private readonly bound = { options: { autoPan: true } };
  calls: MarkerCall[] = [];
  constructor(
    public latlng: [number, number],
    public options: { icon: DivIconOptions; zIndexOffset?: number; alt?: string },
    private readonly world: FakeLeaflet,
  ) {
    super();
    world.markers.push(this);
  }
  get icon() {
    return this.options.icon;
  }
  addTo(map: FakeMap) {
    this.calls.push("addTo");
    if (this.map) return this;
    this.map = map;
    const element = document.createElement("div");
    element.className = `leaflet-marker-icon ${this.icon.className}`;
    element.innerHTML = this.icon.html;
    // Leaflet's markers are keyboard-focusable, and a click on the icon is the marker's click.
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    element.addEventListener("click", () => this.fire("click"));
    map.container.appendChild(element);
    this.element = element;
    this.fire("add");
    return this;
  }
  remove() {
    this.calls.push("remove");
    if (!this.map) return this;
    this.element?.remove();
    this.element = null;
    this.map = null;
    this.popupOpen = false;
    return this;
  }
  setIcon(icon: DivIconOptions) {
    this.calls.push("setIcon");
    this.options.icon = icon;
    if (this.element) {
      this.element.className = `leaflet-marker-icon ${icon.className}`;
      this.element.innerHTML = icon.html;
    }
  }
  setLatLng(latlng: [number, number]) {
    this.calls.push("setLatLng");
    this.latlng = latlng;
    // An open popup follows its marker, and Leaflet pans to keep it in view.
    if (this.popupOpen && this.bound.options.autoPan) this.map!.autoPans += 1;
  }
  setZIndexOffset(offset: number) {
    this.options.zIndexOffset = offset;
  }
  bindPopup(html: string) {
    this.popupHtml = html;
  }
  setPopupContent(html: string) {
    this.popupHtml = html;
    if (this.popupOpen && this.bound.options.autoPan) this.map!.autoPans += 1;
  }
  getPopup() {
    return this.popupHtml == null ? undefined : this.bound;
  }
  openPopup() {
    if (!this.map) return;
    this.world.closeAllPopups();
    this.popupOpen = true;
  }
  getElement() {
    return this.element ?? undefined;
  }
  /** Where the marker's icon is drawn, container px: its point less the anchor offset. */
  drawnCentre() {
    const at = this.map!.latLngToContainerPoint(this.latlng);
    const [w, h] = this.icon.iconSize;
    const [ax, ay] = this.icon.iconAnchor;
    return { x: at.x - ax + w / 2, y: at.y - ay + h / 2 };
  }
  click() {
    this.element!.click();
  }
}

export class FakePopup {
  latlng: [number, number] | null = null;
  options: Record<string, unknown> & { autoPan?: boolean };
  content: string | HTMLElement | null = null;
  map: FakeMap | null = null;
  element: HTMLElement | null = null;
  constructor(
    options: Record<string, unknown>,
    private readonly world: FakeLeaflet,
  ) {
    this.options = { autoPan: true, ...options };
  }
  setLatLng(latlng: [number, number]) {
    this.latlng = latlng;
    if (this.map && this.options.autoPan) this.map.autoPans += 1;
    return this;
  }
  setContent(content: string | HTMLElement) {
    this.content = content;
    if (this.map) {
      if (this.options.autoPan) this.map.autoPans += 1;
      this.element!.replaceChildren();
      if (typeof content === "string") this.element!.innerHTML = content;
      else this.element!.appendChild(content);
    }
    return this;
  }
  openOn(map: FakeMap) {
    this.world.closeAllPopups();
    this.map = map;
    const element = document.createElement("div");
    element.className = "leaflet-popup";
    if (typeof this.content === "string") element.innerHTML = this.content;
    else if (this.content) element.appendChild(this.content);
    map.container.appendChild(element);
    this.element = element;
    this.world.popups.push(this);
    return this;
  }
  remove() {
    if (!this.map) return;
    const map = this.map;
    this.element?.remove();
    this.element = null;
    this.map = null;
    map.fire("popupclose", { popup: this });
  }
}

export class FakeMap extends Events {
  zoom = 0;
  center: [number, number] = [0, 0];
  /** A move in progress (animated): where it ends. */
  moving: { center: [number, number]; zoom: number } | null = null;
  setViewCalls: { latlng: [number, number]; zoom: number; animate: boolean }[] = [];
  /** Pans Leaflet would make to keep a popup in view. */
  autoPans = 0;
  removed = false;
  constructor(
    public container: HTMLElement,
    private readonly world: FakeLeaflet,
  ) {
    super();
  }
  setView(latlng: [number, number], zoom: number, opts: { animate?: boolean } = {}) {
    const animate = opts.animate !== false;
    this.setViewCalls.push({ latlng, zoom, animate });
    const zoomChanged = zoom !== this.zoom;
    if (zoomChanged) this.fire("zoomstart");
    this.fire("movestart");
    this.moving = { center: latlng, zoom };
    if (!(animate && this.world.animate)) this.finishMove();
    return this;
  }
  /** Settle the move in progress: `zoomend` (if the zoom changed), then `moveend`. */
  finishMove() {
    const move = this.moving;
    if (!move) return;
    this.moving = null;
    const zoomChanged = move.zoom !== this.zoom;
    this.center = move.center;
    this.zoom = move.zoom;
    if (zoomChanged) this.fire("zoomend");
    this.fire("moveend");
  }
  /** The person drags the map by (dx, dy) px. */
  panBy(dx: number, dy: number) {
    const at = projectPoint(this.center[0], this.center[1], this.zoom);
    this.fire("movestart");
    this.center = this.unproject(at.x - dx, at.y - dy);
    this.fire("moveend");
  }
  fitBounds(points: [number, number][], opts: { padding: [number, number] }) {
    const lat = points.reduce((sum, [a]) => sum + a, 0) / points.length;
    const lng = points.reduce((sum, [, b]) => sum + b, 0) / points.length;
    let zoom = this.getMaxZoom();
    for (; zoom > 0; zoom -= 1) {
      const xs = points.map(([a, b]) => projectPoint(a, b, zoom));
      const width = Math.max(...xs.map((p) => p.x)) - Math.min(...xs.map((p) => p.x));
      const height = Math.max(...xs.map((p) => p.y)) - Math.min(...xs.map((p) => p.y));
      if (
        width <= this.world.width - 2 * opts.padding[0] &&
        height <= this.world.height - 2 * opts.padding[1]
      )
        break;
    }
    this.setView([lat, lng], zoom, { animate: false });
  }
  remove() {
    this.removed = true;
  }
  getContainer() {
    return this.container;
  }
  getZoom() {
    return this.zoom;
  }
  getMaxZoom() {
    return 19;
  }
  getSize() {
    return { x: this.world.width, y: this.world.height };
  }
  latLngToContainerPoint(latlng: [number, number]) {
    const at = projectPoint(latlng[0], latlng[1], this.zoom);
    const centre = projectPoint(this.center[0], this.center[1], this.zoom);
    return {
      x: at.x - centre.x + this.world.width / 2,
      y: at.y - centre.y + this.world.height / 2,
    };
  }
  closePopup(popup?: FakePopup) {
    if (popup) popup.remove();
    else this.world.closeAllPopups();
    return this;
  }
  /** A click on the map's blank tiles. */
  clickBlank() {
    this.fire("click");
  }
  private unproject(x: number, y: number): [number, number] {
    const scale = 256 * 2 ** this.zoom;
    const lng = (x / scale) * 360 - 180;
    const n = Math.PI - (2 * Math.PI * y) / scale;
    return [(180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng];
  }
}

export class FakeLeaflet {
  maps: FakeMap[] = [];
  markers: FakeMarker[] = [];
  popups: FakePopup[] = [];
  constructor(
    public width = 1120,
    public height = 560,
    /** Leave animated moves in progress until `finishMove()`. */
    public animate = false,
  ) {}
  map = (element: HTMLElement) => {
    const map = new FakeMap(element, this);
    this.maps.push(map);
    return map;
  };
  tileLayer = () => ({ addTo: () => ({ remove() {} }), remove() {} });
  polyline = () => {
    const line = { addTo: () => line, remove() {} };
    return line;
  };
  marker = (latlng: [number, number], options: { icon: DivIconOptions }) =>
    new FakeMarker(latlng, options, this);
  divIcon = (options: DivIconOptions) => options;
  popup = (options: Record<string, unknown> = {}) => new FakePopup(options, this);
  closeAllPopups() {
    for (const marker of this.markers) marker.popupOpen = false;
    for (const popup of this.popups) if (popup.map) popup.remove();
  }
  /** Markers on the map now. */
  onMap() {
    return this.markers.filter((marker) => marker.map);
  }
  /** Group pins on the map now. */
  groups() {
    return this.onMap().filter((marker) => marker.icon.html.includes("gg-rider-group"));
  }
  /** Rider pins on the map now. */
  riders() {
    return this.onMap().filter((marker) => marker.icon.html.includes("gg-rider-pin"));
  }
  /** The open popup, if any. */
  openPopup() {
    return this.popups.find((popup) => popup.map) ?? null;
  }
}
