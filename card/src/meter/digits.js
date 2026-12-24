/*
 * Reads the row of number rolls: compares equally spaced windows with the
 * shapes of the digits (glyphs.js). The rolls lie deeper than the dials, so
 * the row moves a little with the direction of view and is searched for around
 * the place given in the meter type.
 *
 * Examples learned from corrections are compared as well. An example is
 * { digit, shape }: the cut-out of a digit as text, one hex digit per pixel.
 */
import { GLYPH_H, GLYPH_W, GLYPHS } from "./glyphs.js";
import { grey, straighten } from "./image.js";

// A digit counts as read with this similarity and this lead over the next one
const MIN_SCORE = 0.5;
const MIN_LEAD = 0.05;
const SIZE = GLYPH_W * GLYPH_H;

function blur(src, times) {
  let from = src;
  for (let n = 0; n < times; n++) {
    const to = new Float32Array(SIZE);
    for (let y = 0; y < GLYPH_H; y++) {
      for (let x = 0; x < GLYPH_W; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = Math.min(GLYPH_H - 1, Math.max(0, y + dy));
            const xx = Math.min(GLYPH_W - 1, Math.max(0, x + dx));
            sum += from[yy * GLYPH_W + xx] * (dx ? 1 : 2) * (dy ? 1 : 2);
          }
        }
        to[y * GLYPH_W + x] = sum / 16;
      }
    }
    from = to;
  }
  return from;
}

function normalize(src) {
  let mean = 0;
  for (const v of src) mean += v / SIZE;
  let sq = 0;
  for (const v of src) sq += (v - mean) ** 2;
  const k = Math.sqrt(sq);
  return src.map((v) => (v - mean) / k);
}

// Shapes as sharp, a little and quite blurred: photos differ in that too
let shapes = null;
function digitShapes() {
  shapes = shapes || [0, 3, 8].map((times) => GLYPHS.map((g) => normalize(blur(g, times))));
  return shapes;
}

// Cut-out as text, stretched to the full range from dark to light
function toText(pixels) {
  const low = Math.min(...pixels);
  const range = Math.max(...pixels) - low || 1;
  return Array.from(pixels, (v) => Math.round(((v - low) / range) * 15).toString(16)).join("");
}

function learnedShapes(examples) {
  return examples
    .filter((e) => e.digit >= 0 && e.digit <= 9 && typeof e.shape === "string" && e.shape.length === SIZE)
    .map((e) => ({ digit: e.digit, example: e.shape, shape: normalize(Float32Array.from(e.shape, (c) => parseInt(c, 16))) }));
}

export function readDigits(photo, search, map, row, examples = []) {
  // Pixels per unit so that a digit is as high as the shapes
  const perUnit = (GLYPH_H * 0.8667) / row.height;
  const halfW = GLYPH_W / 2 / perUnit;
  const halfH = GLYPH_H / 2 / perUnit;
  const last = row.count - 1;
  const box = [
    row.x - row.reach[0] - halfW,
    row.y - row.reach[1] - halfH - 0.1,
    row.x + row.reach[0] + last * row.pitch * 1.1 + halfW,
    row.y + row.reach[1] + last * Math.abs(row.slope) * 2 + halfH + 0.1,
  ];
  const cut = straighten(photo, search, map, box, perUnit);
  const pixels = grey(cut);
  const nx = cut.width - GLYPH_W;
  const ny = cut.height - GLYPH_H;

  // Similarity of every shape at every place
  const spread = new Float32Array(nx * ny);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let sum = 0;
      let sq = 0;
      for (let j = 0; j < GLYPH_H; j++) {
        for (let i = 0; i < GLYPH_W; i++) {
          const v = pixels[(y + j) * cut.width + x + i];
          sum += v;
          sq += v * v;
        }
      }
      // At least 3 grey levels, a plain surface is no digit
      spread[y * nx + x] = Math.sqrt(Math.max(sq - (sum * sum) / SIZE, SIZE * 9));
    }
  }
  const learned = learnedShapes(examples);
  let best = null;
  for (const set of digitShapes()) {
    const shapesNow = [...set.map((shape, digit) => ({ digit, shape })), ...learned];
    const maps = shapesNow.map(({ shape }) => {
      const out = new Float32Array(nx * ny);
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          let sum = 0;
          for (let j = 0; j < GLYPH_H; j++) {
            const from = (y + j) * cut.width + x;
            for (let i = 0; i < GLYPH_W; i++) sum += shape[j * GLYPH_W + i] * pixels[from + i];
          }
          out[y * nx + x] = sum / spread[y * nx + x];
        }
      }
      return out;
    });
    const top = new Float32Array(nx * ny);
    top.forEach((_, i) => {
      top[i] = Math.max(...maps.map((m) => m[i]));
    });
    // The row: first place, distance and slope that fit all windows best
    const x0 = Math.round(2 * row.reach[0] * perUnit);
    const y1 = Math.round((2 * row.reach[1] + 0.2) * perUnit);
    const pitch = row.pitch * perUnit;
    const slope = row.slope * perUnit;
    for (let x = 0; x <= x0; x++) {
      for (let y = 0; y <= y1; y++) {
        for (let p = pitch * 0.92; p <= pitch * 1.09; p += 0.5) {
          for (let s = slope - 2; s <= slope + 2; s += 0.5) {
            let sum = 0;
            for (let k = 0; k <= last; k++) {
              const px = Math.round(x + k * p);
              const py = Math.round(y + k * s);
              sum += px < nx && py >= 0 && py < ny ? top[py * nx + px] : -1;
            }
            if (!best || sum > best.sum) best = { sum, x, y, p, s, maps, shapesNow };
          }
        }
      }
    }
  }

  const digits = [];
  for (let k = 0; k <= last; k++) {
    const x = Math.round(best.x + k * best.p);
    const y = Math.round(best.y + k * best.s);
    const all = best.maps.map((m, i) => {
      let score = -1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = Math.min(nx - 1, Math.max(0, x + dx));
          const py = Math.min(ny - 1, Math.max(0, y + dy));
          score = Math.max(score, m[py * nx + px]);
        }
      }
      return { digit: best.shapesNow[i].digit, example: best.shapesNow[i].example, score };
    }).sort((a, b) => b.score - a.score);
    // Best shape of each digit
    const scores = all.filter((s, i) => all.findIndex((o) => o.digit === s.digit) === i);
    const cutout = [];
    for (let j = 0; j < GLYPH_H; j++) for (let i = 0; i < GLYPH_W; i++) cutout.push(pixels[(Math.min(ny - 1, Math.max(0, y)) + j) * cut.width + Math.min(nx - 1, x) + i]);
    digits.push({
      digit: scores[0].digit,
      sure: scores[0].score >= MIN_SCORE && scores[0].score - scores[1].score >= MIN_LEAD,
      score: scores[0].score,
      lead: scores[0].score - scores[1].score,
      // To learn from a correction: the cut-out, the example that decided and
      // how much it looks like each digit
      shape: toText(cutout),
      example: scores[0].example,
      likeness: Array.from({ length: 10 }, (_, d) => scores.find((s) => s.digit === d).score),
      // Centre in units, for the marks on the picture
      x: box[0] + (x + GLYPH_W / 2) / perUnit,
      y: box[1] + (y + GLYPH_H / 2) / perUnit,
    });
  }
  return digits;
}
