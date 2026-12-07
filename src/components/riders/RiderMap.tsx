"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  RiderPinGroups,
  riderIcon,
  withoutAutoPan,
  type Obstacle,
  type RiderPinInput,
} from "@/components/riders/riderPinGroups";
import type { RiderRoutes } from "@/components/riders/useRiderRoutes";
import type { MapPoint, RiderLocation } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { presentOrderState } from "@/lib/order-state";
import { routeSummaryLabel } from "@/lib/osrm";
import { formatAge, type RiderLocationView } from "@/lib/rider-tracking";
import { vehicleGlyphSvg, vehicleSummary } from "@/lib/vehicle";
import {
  ensureLeaflet,
  escapeHtml,
  readToken,
  TILE_OPTIONS,
  TILE_URL,
  useDarkTheme,
  type LeafletLike,
  type LeafletMap,
  type LeafletMarker,
  type LeafletPolyline,
} from "@/components/maps/leaflet";

const DAVAO = { lat: 7.0731, lng: 125.6128 };

/**
 * Route colours come from the theme tokens at draw time, so the casing that
 * separates the line from the tiles is dark on the light map and light on the
 * dark one. The fallbacks are the light-theme token values.
 */
function routeStyles() {
  return {
    /** The rider app draws its road route in this same yellow. */
    casing: {
      color: readToken("--color-text-primary", "#1a1a1a"),
      weight: 8,
      opacity: 0.9,
      lineJoin: "round",
      lineCap: "round",
    },
    line: {
      color: readToken("--color-action-yellow", "#ffde58"),
      weight: 4,
      opacity: 1,
      lineJoin: "round",
      lineCap: "round",
    },
    /** Fallback: direct line, dashed so nobody mistakes it for a road. */
    direct: {
      color: readToken("--color-text-muted", "#7a7a7a"),
      weight: 3,
      opacity: 0.9,
      dashArray: "6 8",
      lineJoin: "round",
      lineCap: "round",
    },
  } as const;
}

/** A rider with a position the map can draw. */
type Placed = RiderLocation & { lat: number; lng: number };

type Props = {
  /** Riders without a position are skipped here; the lists above and below keep them. */
  riders: RiderLocation[];
  routes: RiderRoutes;
  /** Pan to this rider and open their pin. Changes are honoured once each. */
  focusRiderId: string | null;
  /** Freshness per rider id, from `presentRiderLocation`. */
  views: Record<string, RiderLocationView>;
  /** A rider chosen on the map from a group's list: the same as "Show on map" in the list. */
  onFocusRider?: (riderId: string) => void;
};

function placed(rider: RiderLocation): rider is Placed {
  return (
    rider.lat != null &&
    rider.lng != null &&
    Number.isFinite(rider.lat) &&
    Number.isFinite(rider.lng)
  );
}

type TripLayers = {
  rider: LeafletMarker;
  pickup: LeafletMarker | null;
  dropoff: LeafletMarker | null;
  casing: LeafletPolyline | null;
  line: LeafletPolyline | null;
  routeKey: string;
  /** Where the pickup and drop-off are drawn, for keeping a fan off them. */
  points: { pickup: MapPoint | null; dropoff: MapPoint | null };
};

/**
 * Live map of riders on active trips: each pin is the vehicle the rider
 * drives, the trip's pickup and drop-off are marked, and the road route from
 * the rider to the drop-off is drawn. The basemap follows the portal theme.
 *
 * Layers are diffed by rider id so a location update never resets the camera
 * or closes an open popup; the viewport is fitted once, on first data.
 *
 * Riders whose pins would overlap at the current zoom are one numbered pin
 * (`RiderPinGroups`): a click zooms in until they come apart, and riders at
 * one spot fan out round it or, when the fan would not fit, are listed.
 * Pickups, drop-offs and routes are never grouped.
 */
export function RiderMap({
  riders: all,
  routes,
  focusRiderId,
  views,
  onFocusRider,
}: Props) {
  const riders = useMemo(() => all.filter(placed), [all]);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [instance, setInstance] = useState<{ map: LeafletMap; L: LeafletLike } | null>(
    null,
  );
  const tripsRef = useRef(new Map<string, TripLayers>());
  const fittedRef = useRef(false);
  const focusedRef = useRef<string | null>(null);
  const groupsRef = useRef<RiderPinGroups | null>(null);
  const pickRef = useRef(onFocusRider);
  pickRef.current = onFocusRider;
  const dark = useDarkTheme();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let map: LeafletMap | null = null;
    const trips = tripsRef.current;

    void ensureLeaflet()
      .then((L) => {
        if (cancelled || !hostRef.current) return;
        map = L.map(host).setView([DAVAO.lat, DAVAO.lng], 12);
        groupsRef.current = new RiderPinGroups(L, map, {
          obstacles: () => tripObstacles(tripsRef.current),
          onPick: (riderId) => {
            // Exactly what "Show on map" in the list does, without asking twice.
            focusedRef.current = riderId;
            groupsRef.current?.setFocus(riderId);
            groupsRef.current?.showRider(riderId);
            pickRef.current?.(riderId);
          },
        });
        setInstance({ map, L });
      })
      .catch(() => {
        /* Map tiles are optional; the roster below still works. */
      });

    return () => {
      cancelled = true;
      groupsRef.current?.destroy();
      groupsRef.current = null;
      map?.remove();
      trips.clear();
      fittedRef.current = false;
      focusedRef.current = null;
    };
  }, []);

  // Basemap.
  useEffect(() => {
    if (!instance) return;
    const tiles = instance.L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(instance.map);
    return () => tiles.remove();
  }, [instance]);

  // Riders, pickups and drop-offs.
  useEffect(() => {
    if (!instance) return;
    const { map, L } = instance;
    const trips = tripsRef.current;
    const activeIds = new Set(riders.map((rider) => rider.riderId));
    for (const [id, trip] of trips) {
      if (!activeIds.has(id)) {
        removeTrip(trip);
        trips.delete(id);
      }
    }
    const pins: RiderPinInput[] = [];
    const points = riders.map((rider) => {
      const point: [number, number] = [rider.lat, rider.lng];
      const view = views[rider.riderId];
      const stale = view ? view.freshness !== "live" : false;
      const pinHtml = riderPinHtml(rider, stale);
      const html = popupHtml(rider, view, routes[rider.riderId]);
      const summary = vehicleSummary(rider.vehicleType, rider.plateNumber);
      const existing = trips.get(rider.riderId);
      let marker: LeafletMarker;
      if (existing) {
        marker = existing.rider;
        setPopupQuietly(existing.rider, html);
        existing.points = { pickup: rider.pickup, dropoff: rider.dropoff };
        existing.pickup = syncEndpoint(L, map, existing.pickup, rider.pickup, "pickup");
        existing.dropoff = syncEndpoint(
          L,
          map,
          existing.dropoff,
          rider.dropoff,
          "dropoff",
        );
      } else {
        // Off the map until `RiderPinGroups` places it: alone, or inside a group.
        marker = L.marker(point, {
          icon: riderIcon(L, pinHtml),
          zIndexOffset: 1000,
          alt: `${rider.name}, ${summary}`,
        });
        marker.bindPopup(html);
        shown.set(marker, { html });
        trips.set(rider.riderId, {
          rider: marker,
          pickup: syncEndpoint(L, map, null, rider.pickup, "pickup"),
          dropoff: syncEndpoint(L, map, null, rider.dropoff, "dropoff"),
          casing: null,
          line: null,
          routeKey: "",
          points: { pickup: rider.pickup, dropoff: rider.dropoff },
        });
      }
      pins.push({
        id: rider.riderId,
        lat: rider.lat,
        lng: rider.lng,
        name: rider.name,
        summary,
        stale,
        pinHtml,
        popupHtml: html,
        marker,
      });
      return point;
    });
    groupsRef.current?.sync(pins);
    if (!fittedRef.current && points.length) {
      if (points.length === 1) map.setView(points[0], 14);
      else map.fitBounds(points, { padding: [32, 32] });
      fittedRef.current = true;
    }
  }, [instance, riders, routes, views]);

  // Road routes, redrawn when the route or the theme changes.
  useEffect(() => {
    if (!instance) return;
    const { map, L } = instance;
    const styles = routeStyles();
    for (const [id, trip] of tripsRef.current) {
      const route = routes[id];
      const routeKey =
        route && route.coordinates.length >= 2
          ? `${dark ? "dark" : "light"}:${route.routed ? "road" : "direct"}:${route.coordinates.length}:${route.coordinates[0]!.join(",")}`
          : "";
      if (trip.routeKey === routeKey) continue;
      trip.casing?.remove();
      trip.line?.remove();
      trip.casing = null;
      trip.line = null;
      trip.routeKey = routeKey;
      if (!route || !routeKey) continue;
      // GeoJSON is [lon, lat]; Leaflet wants [lat, lon].
      const latlngs = route.coordinates.map(([lng, lat]): [number, number] => [lat, lng]);
      if (route.routed) trip.casing = L.polyline(latlngs, styles.casing).addTo(map);
      trip.line = L.polyline(latlngs, route.routed ? styles.line : styles.direct).addTo(
        map,
      );
    }
  }, [instance, routes, riders, dark]);

  // The focused rider's group, if they are in one, is drawn focused.
  useEffect(() => {
    if (!instance) return;
    groupsRef.current?.setFocus(focusRiderId);
  }, [instance, focusRiderId]);

  // Focus: zoom to a rider once per request, when their pin exists, and open
  // their popup (on their group's pin while they share a spot with others).
  useEffect(() => {
    if (!instance || !focusRiderId || focusedRef.current === focusRiderId) return;
    if (!tripsRef.current.has(focusRiderId)) return;
    if (groupsRef.current?.showRider(focusRiderId)) focusedRef.current = focusRiderId;
  }, [instance, focusRiderId, riders]);

  return (
    // The wrapper carries the theme class; Leaflet owns the host's class list.
    <div className={dark ? "gg-map gg-map--dark" : "gg-map"}>
      <div
        ref={hostRef}
        className="gg-card h-[min(70vh,560px)] w-full overflow-hidden p-0"
        // A region, not an image: its pins, groups and lists are controls. Focus
        // lands here when the control it was on goes away.
        role="region"
        tabIndex={-1}
        aria-label="Map of riders currently sharing location, with each trip's pickup, drop-off and road route"
      />
    </div>
  );
}

function removeTrip(trip: TripLayers) {
  trip.rider.remove();
  trip.pickup?.remove();
  trip.dropoff?.remove();
  trip.casing?.remove();
  trip.line?.remove();
}

function riderPinHtml(rider: RiderLocation, stale: boolean): string {
  return `<div class="gg-rider-pin${stale ? " gg-rider-pin--stale" : ""}">${vehicleGlyphSvg(rider.vehicleType, 22)}</div>`;
}

const ENDPOINT_SIZE = { pickup: 14, dropoff: 18 } as const;

/** Every pickup and drop-off drawn now, so a fan never covers one. */
function tripObstacles(trips: Map<string, TripLayers>): Obstacle[] {
  const stops: Obstacle[] = [];
  for (const trip of trips.values()) {
    for (const kind of ["pickup", "dropoff"] as const) {
      const at = trip.points[kind];
      if (!trip[kind] || !at) continue;
      // Their own size and a little room, so a fanned pin never even touches one.
      const size = ENDPOINT_SIZE[kind] + 8;
      stops.push({ lat: at.lat, lng: at.lng, width: size, height: size });
    }
  }
  return stops;
}

function endpointIcon(L: LeafletLike, kind: "pickup" | "dropoff") {
  const size = ENDPOINT_SIZE[kind];
  return L.divIcon({
    className: "gg-pin-host",
    html: `<div class="gg-trip-pin gg-trip-pin--${kind}"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 2],
  });
}

function syncEndpoint(
  L: LeafletLike,
  map: LeafletMap,
  marker: LeafletMarker | null,
  point: MapPoint | null,
  kind: "pickup" | "dropoff",
): LeafletMarker | null {
  if (!point) {
    marker?.remove();
    return null;
  }
  const latlng: [number, number] = [point.lat, point.lng];
  const title = kind === "pickup" ? "Pickup" : "Drop-off";
  const html = `<strong>${title}</strong><br/>${escapeHtml(point.label || "")}`;
  if (marker) {
    const was = shown.get(marker);
    if (!was?.latlng || was.latlng[0] !== latlng[0] || was.latlng[1] !== latlng[1])
      withoutAutoPan(marker.getPopup?.(), () => marker.setLatLng(latlng));
    setPopupQuietly(marker, html);
    shown.set(marker, { latlng, html });
    return marker;
  }
  const created = L.marker(latlng, {
    icon: endpointIcon(L, kind),
    alt: `${title}: ${point.label || "location"}`,
  }).addTo(map);
  created.bindPopup(html);
  shown.set(created, { latlng, html });
  return created;
}

/** What each marker last showed: a live refresh touches a marker only when that changed. */
const shown = new WeakMap<LeafletMarker, { latlng?: [number, number]; html: string }>();

/**
 * A popup's content, changed only when it differs, and never with Leaflet's
 * auto-pan: a live refresh must not move the camera to an open popup (review
 * of gridgo-web#410).
 */
function setPopupQuietly(marker: LeafletMarker, html: string) {
  const was = shown.get(marker);
  if (was?.html === html) return;
  withoutAutoPan(marker.getPopup?.(), () => marker.setPopupContent(html));
  shown.set(marker, { ...was, html });
}

function popupHtml(
  rider: RiderLocation,
  view: RiderLocationView | undefined,
  route: RiderRoutes[string],
): string {
  const status = presentOrderState(rider.state).label;
  const order = rider.orderTitle
    ? `${rider.orderTitle} · Order ${rider.orderId}`
    : `Order ${rider.orderId}`;
  const ping =
    view && view.freshness !== "live"
      ? `Last known position, ${formatDateTime(rider.at)} (${formatAge(view.ageSeconds ?? 0)} ago)`
      : `Last ping ${formatDateTime(rider.at)}`;
  return [
    `<strong>${escapeHtml(rider.name)}</strong>`,
    escapeHtml(vehicleSummary(rider.vehicleType, rider.plateNumber)),
    `${escapeHtml(order)} · ${escapeHtml(status)}`,
    escapeHtml(routeSummaryLabel(route)),
    escapeHtml(ping),
  ].join("<br/>");
}

/**
 * One delivery pin on the same Leaflet map the rider desk uses.
 * The basemap, tiles and theme class stay with that map.
 */
export function PinMap({
  point,
  label,
  onReady,
  onFailed,
}: {
  point: { lat: number; lng: number; label?: string };
  label: string;
  onReady?: () => void;
  onFailed?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const dark = useDarkTheme();
  const readyRef = useRef(onReady);
  const failedRef = useRef(onFailed);
  readyRef.current = onReady;
  failedRef.current = onFailed;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let map: LeafletMap | null = null;
    void ensureLeaflet()
      .then((L) => {
        if (cancelled || !hostRef.current) return;
        map = L.map(host).setView([point.lat, point.lng], 16);
        L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map);
        const marker = L.marker([point.lat, point.lng], {
          icon: endpointIcon(L, "dropoff"),
          alt: label,
        }).addTo(map);
        marker.bindPopup(`<strong>${escapeHtml(label)}</strong>`);
        readyRef.current?.();
      })
      .catch(() => {
        if (!cancelled) failedRef.current?.();
      });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [point.lat, point.lng, label]);

  return (
    <div className={dark ? "gg-map gg-map--dark" : "gg-map"}>
      <div
        ref={hostRef}
        className="gg-card h-64 w-full overflow-hidden p-0"
        role="img"
        aria-label={label}
      />
    </div>
  );
}
