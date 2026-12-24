/*
 * Small maths for the meter reader. All positions of a meter type are given in
 * "units": 1 unit is the radius of a dial, x to the right, y down, the meter
 * held upright. An affine map brings units to pixels of the photo, that covers
 * a rotated, tilted, smaller or larger meter.
 *   map = { x: [a, b, c], y: [d, e, f] }: px = a*u + b*v + c, py = d*u + e*v + f
 */

// Solves a linear system (Gauss with pivoting), null if there is no solution
export function solve(matrix, right) {
  const n = right.length;
  const m = matrix.map((row, i) => [...row, right[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) return null;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = m[j][i] / m[i][i];
      for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

export const determinant = (map) => map.x[0] * map.y[1] - map.x[1] * map.y[0];

// Pixels per unit
export const scaleOf = (map) => Math.sqrt(Math.abs(determinant(map)));

export const toPixel = (map, [u, v]) => [map.x[0] * u + map.x[1] * v + map.x[2], map.y[0] * u + map.y[1] * v + map.y[2]];

// Best affine map from units to pixels for three or more pairs of points
export function fitMap(units, pixels) {
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const bx = [0, 0, 0];
  const by = [0, 0, 0];
  units.forEach(([u, v], i) => {
    const row = [u, v, 1];
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) m[a][b] += row[a] * row[b];
      bx[a] += row[a] * pixels[i][0];
      by[a] += row[a] * pixels[i][1];
    }
  });
  const x = solve(m, bx);
  const y = solve(m, by);
  return x && y ? { x, y } : null;
}

// Mean distance between the mapped and the measured points, in units
export function fitError(map, units, pixels) {
  let sum = 0;
  units.forEach((u, i) => {
    const [x, y] = toPixel(map, u);
    sum += (x - pixels[i][0]) ** 2 + (y - pixels[i][1]) ** 2;
  });
  return Math.sqrt(sum / units.length) / scaleOf(map);
}

// How much the map squeezes: 2 = none (seen from the front), larger = tilted
export const tilt = (map) => (map.x[0] ** 2 + map.x[1] ** 2 + map.y[0] ** 2 + map.y[1] ** 2) / Math.abs(determinant(map));
