/**
 * Parametric Stadium Oval Track Math & Analog Input Shaping.
 * Pure, allocation-free helpers for sampling positions, tangents, outward
 * normals, and -Z-aligned headings along the curved athletics oval.
 */

export const TRACK_STRAIGHT_LEN = 72;
export const TRACK_CURVE_RADIUS = 46;
export const TRACK_CURVE_LEN = Math.PI * TRACK_CURVE_RADIUS;
export const TRACK_TOTAL_LAP = 2 * TRACK_STRAIGHT_LEN + 2 * TRACK_CURVE_LEN;

export const LANE_COUNT = 4;
export const LANE_WIDTH = 2.4;
export const TRACK_WIDTH = LANE_COUNT * LANE_WIDTH; // 9.6m
export const TRACK_HALF_WIDTH = TRACK_WIDTH * 0.5; // 4.8m
export const RUNNER_MAX_LAT = TRACK_HALF_WIDTH - 0.65; // 4.15m

/** Center lateral offsets for the 4 lanes (-3.6, -1.2, +1.2, +3.6). */
export const LANE_CENTERS: readonly number[] = [-3.6, -1.2, 1.2, 3.6];

export interface TrackSample {
  x: number;
  z: number;
  tx: number; // unit forward tangent X
  tz: number; // unit forward tangent Z
  rx: number; // unit right/outward normal X
  rz: number; // unit right/outward normal Z
  rotY: number; // Y-rotation for a -Z facing entity to align with forward tangent
}

export function createTrackSample(): TrackSample {
  return {x: 0, z: 0, tx: 0, tz: -1, rx: 1, rz: 0, rotY: 0};
}

/**
 * Samples the closed curved stadium oval at arc-length `s` and lateral offset `lat`
 * (`lat < 0` toward inner green infield, `lat > 0` toward outer grandstands).
 * Writes into `out` to avoid any per-frame object allocations.
 */
export function sampleTrack(
  sRaw: number,
  lat: number,
  out: TrackSample,
): TrackSample {
  let s = sRaw % TRACK_TOTAL_LAP;
  if (s < 0) s += TRACK_TOTAL_LAP;

  const halfL = TRACK_STRAIGHT_LEN * 0.5;
  const R = TRACK_CURVE_RADIUS;
  const s1 = TRACK_STRAIGHT_LEN;
  const s2 = s1 + TRACK_CURVE_LEN;
  const s3 = s2 + TRACK_STRAIGHT_LEN;

  let cx = 0;
  let cz = 0;
  let tx = 0;
  let tz = -1;

  if (s < s1) {
    // Home straight heading -Z on +X side
    cx = R;
    cz = halfL - s;
    tx = 0;
    tz = -1;
  } else if (s < s2) {
    // North bend turning left (CCW) around (0, -halfL)
    const theta = (s - s1) / R;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    cx = R * cosT;
    cz = -halfL - R * sinT;
    tx = -sinT;
    tz = -cosT;
  } else if (s < s3) {
    // Backstretch heading +Z on -X side
    const u = s - s2;
    cx = -R;
    cz = -halfL + u;
    tx = 0;
    tz = 1;
  } else {
    // South bend turning left (CCW) around (0, +halfL)
    const theta = (s - s3) / R;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    cx = -R * cosT;
    cz = halfL + R * sinT;
    tx = sinT;
    tz = cosT;
  }

  // Right/outward perpendicular to forward tangent (tx, tz)
  const rx = -tz;
  const rz = tx;

  out.x = cx + rx * lat;
  out.z = cz + rz * lat;
  out.tx = tx;
  out.tz = tz;
  out.rx = rx;
  out.rz = rz;
  // Local -Z faces world (tx, tz) when rotated by rotY = atan2(-tx, -tz)
  out.rotY = Math.atan2(-tx, -tz);
  return out;
}

/** Analog input shaping with dead zone and exponential response curve. */
export function shapeAxis(raw: number, deadZone = 0.14, expo = 1.5): number {
  const a = Math.abs(raw);
  if (a <= deadZone) return 0;
  return (
    Math.sign(raw) * Math.pow(Math.min(1, (a - deadZone) / (1 - deadZone)), expo)
  );
}

/** Frame-rate independent exponential smoothing toward target. */
export function approach(
  current: number,
  target: number,
  rate: number,
  dt: number,
): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}
