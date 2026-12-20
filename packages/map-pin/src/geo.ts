/**
 * Geometry on the map of Nepal: distances in km, point-in-polygon, and the
 * flat projection the board is drawn in. Coordinates are [lon, lat] in degrees.
 */

/** A ring as [lon, lat, lon, lat, ...]; a polygon is its outer ring then holes. */
export type Ring = number[];
export type Polygon = Ring[];

export interface District {
  /** Stable id, e.g. "kathmandu". */
  id: string;
  name: string;
  province: string;
  /** A point inside the district: the answer pin and the bots' aim. */
  label: [number, number];
  polygons: Polygon[];
}

export interface MapData {
  districts: District[];
  provinces: { name: string; polygons: Polygon[] }[];
  outline: Polygon[];
}

export type LonLat = [number, number];

const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180;

/** Great-circle distance in km. */
export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

function inRing(p: LonLat, ring: Ring): boolean {
  let inside = false;
  const n = ring.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[2 * i],
      yi = ring[2 * i + 1];
    const xj = ring[2 * j],
      yj = ring[2 * j + 1];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

export function inPolygons(p: LonLat, polygons: Polygon[]): boolean {
  return polygons.some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h)));
}

/**
 * Shortest distance in km from p to the edges of the polygons. Uses a flat
 * projection around p (good to well under 1% across Nepal).
 */
export function distanceToEdgesKm(p: LonLat, polygons: Polygon[]): number {
  const kx = EARTH_KM * RAD * Math.cos(p[1] * RAD);
  const ky = EARTH_KM * RAD;
  let best = Infinity;
  for (const poly of polygons) {
    for (const ring of poly) {
      const n = ring.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = (ring[2 * j] - p[0]) * kx,
          ay = (ring[2 * j + 1] - p[1]) * ky;
        const bx = (ring[2 * i] - p[0]) * kx,
          by = (ring[2 * i + 1] - p[1]) * ky;
        const dx = bx - ax,
          dy = by - ay;
        const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

/** 0 when p is inside the area, otherwise how far it is from its border. */
export function distanceToAreaKm(p: LonLat, polygons: Polygon[]): number {
  return inPolygons(p, polygons) ? 0 : distanceToEdgesKm(p, polygons);
}

// ---- the flat board ---------------------------------------------------

/** Board projection: plain lon/lat, with longitude squeezed by cos(28.4°). */
export const BOARD = {
  minLon: 79.95,
  maxLon: 88.3,
  minLat: 26.25,
  maxLat: 30.55,
  /** Board units per degree of latitude. */
  scale: 100,
  squeeze: Math.cos(28.4 * RAD),
};
export const BOARD_WIDTH = Math.round((BOARD.maxLon - BOARD.minLon) * BOARD.squeeze * BOARD.scale);
export const BOARD_HEIGHT = Math.round((BOARD.maxLat - BOARD.minLat) * BOARD.scale);

export function toBoard([lon, lat]: LonLat): [number, number] {
  return [(lon - BOARD.minLon) * BOARD.squeeze * BOARD.scale, (BOARD.maxLat - lat) * BOARD.scale];
}

export function fromBoard(x: number, y: number): LonLat {
  return [x / (BOARD.squeeze * BOARD.scale) + BOARD.minLon, BOARD.maxLat - y / BOARD.scale];
}

/** An SVG path ("M x y L ... Z") for polygons, in board units. */
export function svgPath(polygons: Polygon[]): string {
  const parts: string[] = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      let d = "";
      for (let i = 0; i < ring.length; i += 2) {
        const [x, y] = toBoard([ring[i], ring[i + 1]]);
        d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      parts.push(d + "Z");
    }
  }
  return parts.join("");
}
