/**
 * The route through the practice plan, drawn twice: once for wide screens and once, taller, for narrow ones.
 * The marker walks along the route to a room; how far along each room sits is worked out here from the drawing's
 * own coordinates, so the two can never drift apart.
 */

type Point = readonly [number, number];

export const WIDE_VIEWBOX = { w: 1000, h: 280 } as const;
export const TALL_VIEWBOX = { w: 350, h: 470 } as const;

/** The route as the corners it turns. Axis-aligned: every segment is horizontal or vertical. */
const WIDE_CORNERS: readonly Point[] = [
  [0, 140],
  [150, 140],
  [150, 108],
  [250, 108],
  [250, 148],
  [470, 148],
  [470, 104],
  [700, 104],
  [700, 208],
  [835, 208],
  [835, 140],
  [1000, 140],
];

const TALL_CORNERS: readonly Point[] = [
  [282, 0],
  [282, 65],
  [222, 65],
  [222, 155],
  [282, 155],
  [282, 245],
  [222, 245],
  [222, 335],
  [282, 335],
  [282, 425],
  [222, 425],
  [222, 470],
];

export type RoomId = "enquiry" | "matter" | "correspondence" | "billing" | "growth";

/** Where the marker stops in each room. */
const WIDE_STOPS: Record<RoomId, Point> = {
  enquiry: [100, 140],
  matter: [340, 148],
  correspondence: [550, 104],
  billing: [700, 160],
  growth: [890, 140],
};

const TALL_STOPS: Record<RoomId, Point> = {
  enquiry: [252, 65],
  matter: [252, 155],
  correspondence: [252, 245],
  billing: [252, 335],
  growth: [252, 425],
};

export const toPath = (corners: readonly Point[]): string =>
  corners
    .map(([x, y], i) => {
      if (i === 0) return `M${x} ${y}`;
      const [px, py] = corners[i - 1] as Point;
      return x === px ? `V${y}` : `H${x}`;
    })
    .join("");

/** How far along the route (0 to 1) a point on it sits. */
function fractionAlong(corners: readonly Point[], stop: Point): number {
  let travelled = 0;
  let found = -1;
  let total = 0;
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1] as Point;
    const [bx, by] = corners[i] as Point;
    const length = Math.abs(bx - ax) + Math.abs(by - ay);
    const [sx, sy] = stop;
    const onSegment =
      ax === bx
        ? sx === ax && sy >= Math.min(ay, by) && sy <= Math.max(ay, by)
        : sy === ay && sx >= Math.min(ax, bx) && sx <= Math.max(ax, bx);
    if (found < 0 && onSegment) found = travelled + Math.abs(sx - ax) + Math.abs(sy - ay);
    travelled += length;
    total = travelled;
  }
  if (found < 0) throw new Error(`Stop ${stop.join(",")} is not on the route`);
  return found / total;
}

export const WIDE_ROUTE = toPath(WIDE_CORNERS);
export const TALL_ROUTE = toPath(TALL_CORNERS);

export const WIDE_WALK = Object.fromEntries(
  (Object.keys(WIDE_STOPS) as RoomId[]).map((id) => [id, fractionAlong(WIDE_CORNERS, WIDE_STOPS[id])]),
) as Record<RoomId, number>;

export const TALL_WALK = Object.fromEntries(
  (Object.keys(TALL_STOPS) as RoomId[]).map((id) => [id, fractionAlong(TALL_CORNERS, TALL_STOPS[id])]),
) as Record<RoomId, number>;

export const WIDE_STATIONS = WIDE_STOPS;
export const TALL_STATIONS = TALL_STOPS;
