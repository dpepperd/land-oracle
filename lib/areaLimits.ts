// Limits on a drawn search area. A hand-drawn shape has a few dozen points; a shape with thousands of points can only come from a script,
// and makes the database do needless work. The map stops adding points at MAX_DRAW_POINTS; the server refuses more than MAX_AREA_POINTS.

/** The map stops adding points here (a person clicking by hand never gets close). */
export const MAX_DRAW_POINTS = 500;
/** The search and export refuse a drawn area with more points than this (leaves room for shapes made by other tools). */
export const MAX_AREA_POINTS = 2000;

export const AREA_TOO_COMPLEX = `That search area has too many points (the limit is ${MAX_AREA_POINTS}). Draw a simpler shape with fewer corners.`;
export const DRAW_LIMIT_NOTE = `Point limit reached (${MAX_DRAW_POINTS}). Click APPLY SEARCH AREA, or cancel and draw a simpler shape.`;

/** Number of coordinates in a drawn area (GeoJSON Feature or Geometry); 0 for circles, points or anything unrecognised. */
export function shapePointCount(shape: unknown): number {
  const geom: any = (shape as any)?.geometry || shape;
  if (!geom || geom.type !== 'Polygon' || !Array.isArray(geom.coordinates)) return 0;
  return geom.coordinates.reduce((n: number, ring: unknown) => n + (Array.isArray(ring) ? ring.length : 0), 0);
}

/** True when the drawn area is small enough to search. */
export function areaWithinLimits(shape: unknown): boolean {
  return shapePointCount(shape) <= MAX_AREA_POINTS;
}

/** The area message if this validation error is about the point limit, otherwise undefined. Lets the routes show a plain message. */
export function areaMessageFrom(issues: { message?: string }[] | undefined): string | undefined {
  return issues?.some((i) => i.message === AREA_TOO_COMPLEX) ? AREA_TOO_COMPLEX : undefined;
}
