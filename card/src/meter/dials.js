/*
 * Finds the meter by its coloured pointers and reads them.
 *
 * 1. Spots in the pointer colour are collected.
 * 2. The spots whose arrangement fits the dials of the meter type give the map
 *    from the type to the photo: position, rotation, size and tilt.
 * 3. The long axis of each spot, seen without rotation and tilt, is the angle
 *    of the pointer. Which end is the tip follows from its shape and from the
 *    next finer dial: at 0.52 the x0.1 pointer stands just after the 5.
 */
import { determinant, fitError, fitMap, scaleOf, tilt } from "./geometry.js";

const MIN_PIXELS = 40;
const MAX_SPOTS = 16;
const MAX_TILT = 3.2;
// Above these limits a reading is not trusted (units, squared digits)
const MAX_ERROR = 0.055;
const MAX_MISMATCH = 0.12;
const DEG = 180 / Math.PI;

// Is a pixel in the pointer colour? The limit is how far the other colours
// have to stay behind; light and camera differ, so several are tried
const COLOURS = {
  red: (r, g, b, limit) => r > 28 && r - g > limit * r && r - b > (limit - 0.08) * r && g - b < 0.2 * r,
};
const LIMITS = [0.48, 0.4, 0.56, 0.33];

function findSpots({ data, width, height }, isColour, limit) {
  const mark = new Uint8Array(width * height);
  for (let i = 0; i < mark.length; i++) if (isColour(data[4 * i], data[4 * i + 1], data[4 * i + 2], limit)) mark[i] = 1;
  const spots = [];
  const stack = [];
  for (let start = 0; start < mark.length; start++) {
    if (mark[start] !== 1) continue;
    mark[start] = 2;
    stack.push(start);
    const pixels = [];
    let sx = 0;
    let sy = 0;
    while (stack.length) {
      const at = stack.pop();
      const x = at % width;
      const y = (at - x) / width;
      pixels.push([x, y]);
      sx += x;
      sy += y;
      // Two pixels wide, so printed digits do not cut a pointer in two
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const next = at + dy * width + dx;
          if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height || mark[next] !== 1) continue;
          mark[next] = 2;
          stack.push(next);
        }
      }
    }
    if (pixels.length >= MIN_PIXELS) spots.push({ pixels, size: pixels.length, centre: [sx / pixels.length, sy / pixels.length] });
  }
  return spots.sort((a, b) => b.size - a.size).slice(0, MAX_SPOTS);
}

// Angle of a pointer (0 = up, clockwise) and how lopsided it is
function pointerAngle(spot, map) {
  const d = determinant(map);
  let xx = 0;
  let yy = 0;
  let xy = 0;
  const points = spot.pixels.map(([px, py]) => {
    const dx = px - spot.centre[0];
    const dy = py - spot.centre[1];
    const u = (map.y[1] * dx - map.x[1] * dy) / d;
    const v = (map.x[0] * dy - map.y[0] * dx) / d;
    xx += u * u;
    yy += v * v;
    xy += u * v;
    return [u, v];
  });
  const axis = Math.atan2(2 * xy, xx - yy) / 2;
  let u = Math.cos(axis);
  let v = Math.sin(axis);
  let cubes = 0;
  for (const p of points) cubes += (p[0] * u + p[1] * v) ** 3;
  // The thin tip reaches further from the centre than the wide end
  if (cubes < 0) [u, v] = [-u, -v];
  const n = points.length;
  return { angle: (Math.atan2(u, -v) * DEG + 360) % 360, direction: [u, v], skew: Math.abs(cubes) / n / ((xx + yy) / n) ** 1.5 };
}

// Every way to give the dials (their positions) different spots of similar size
function* assignments(spots, count, chosen = []) {
  if (chosen.length === count) {
    yield chosen;
    return;
  }
  for (const spot of spots) {
    if (chosen.includes(spot)) continue;
    if (chosen.some((c) => c.size > 3 * spot.size || spot.size > 3 * c.size)) continue;
    yield* assignments(spots, count, [...chosen, spot]);
  }
}

// Turns pointers round where that fits the next finer dial better. Returns the
// mismatch between the dials
function turnPointers(pointers, present) {
  let best = null;
  for (let turned = 0; turned < 1 << pointers.length; turned++) {
    const at = pointers.map((p, i) => (p.angle / 36 + (turned >> i & 1 ? 5 : 0)) % 10);
    let cost = 0;
    for (let i = 0; i + 1 < at.length; i++) {
      if (present[i + 1] !== present[i] + 1) continue;
      const rest = at[i] - at[i + 1] / 10;
      cost += (rest - Math.round(rest)) ** 2;
    }
    pointers.forEach((p, i) => {
      if (turned >> i & 1) cost += 0.02 + 0.6 * Math.max(0, p.skew - 0.12);
    });
    if (!best || cost < best.cost) best = { cost, at };
  }
  return best;
}

function match(spots, type, present) {
  const units = present.map((i) => [type.dials[i].x, type.dials[i].y]);
  const { size, offset } = type.pointer;
  let best = null;
  for (const group of assignments(spots, present.length)) {
    const map = fitMap(units, group.map((s) => s.centre));
    // A negative determinant would be a mirrored meter
    if (!map || determinant(map) <= 0) continue;
    const squeeze = tilt(map);
    if (squeeze > MAX_TILT) continue;
    const area = group.reduce((sum, s) => sum + s.size, 0) / group.length / determinant(map);
    if (area < size[0] || area > size[1]) continue;
    const cost = fitError(map, units, group.map((s) => s.centre)) + 0.1 * (squeeze - 2);
    if (!best || cost < best.cost) best = { cost, group, map };
  }
  if (!best) return null;
  // The centre of a spot lies a little towards the tip, not on the axle
  let { map } = best;
  let pointers;
  let axles;
  for (let i = 0; i < 6; i++) {
    const from = map;
    pointers = best.group.map((s) => pointerAngle(s, from));
    axles = best.group.map((s, k) => {
      const [u, v] = pointers[k].direction;
      return [s.centre[0] - offset * (from.x[0] * u + from.x[1] * v), s.centre[1] - offset * (from.y[0] * u + from.y[1] * v)];
    });
    map = fitMap(units, axles) || map;
  }
  const { cost, at } = turnPointers(pointers, present);
  const error = fitError(map, units, axles);
  return { map, at, present, error, mismatch: cost, score: best.cost + cost / 2, scale: scaleOf(map), ok: error <= MAX_ERROR && cost <= MAX_MISMATCH };
}

// The spots in the pointer colour, one list per limit
export function pointerSpots(image, type) {
  return LIMITS.map((limit) => findSpots(image, COLOURS[type.pointer.colour], limit));
}

function bestMatch(spotLists, type, present) {
  let best = null;
  for (const spots of spotLists) {
    const found = match(spots, type, present);
    if (found && (!best || (found.ok && !best.ok) || (found.ok === best.ok && found.score < best.score))) best = found;
  }
  return best;
}

// All dials: { map, at: position 0-10 of each pointer, ... }, null if not found
export function findDials(spotLists, type) {
  const found = bestMatch(spotLists, type, type.dials.map((_, i) => i));
  return found?.ok ? found : null;
}

// With one dial out of sight: the matches for each dial that may be missing
export function findDialsWithoutOne(spotLists, type) {
  if (type.dials.length < 4) return [];
  return type.dials
    .map((_, missing) => ({ missing, found: bestMatch(spotLists, type, type.dials.map((d, i) => i).filter((i) => i !== missing)) }))
    .filter((m) => m.found && m.found.mismatch <= MAX_MISMATCH);
}
