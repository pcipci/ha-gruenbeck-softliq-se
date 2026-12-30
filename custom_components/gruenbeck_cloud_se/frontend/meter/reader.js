/* Gruenbeck card - built file. Edit the sources in card/src/, then run card/build.mjs. */

// src/meter/geometry.js
function solve(matrix, right) {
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
var determinant = (map) => map.x[0] * map.y[1] - map.x[1] * map.y[0];
var scaleOf = (map) => Math.sqrt(Math.abs(determinant(map)));
var toPixel = (map, [u, v]) => [map.x[0] * u + map.x[1] * v + map.x[2], map.y[0] * u + map.y[1] * v + map.y[2]];
function fitMap(units, pixels) {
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
function fitError(map, units, pixels) {
  let sum = 0;
  units.forEach((u, i) => {
    const [x, y] = toPixel(map, u);
    sum += (x - pixels[i][0]) ** 2 + (y - pixels[i][1]) ** 2;
  });
  return Math.sqrt(sum / units.length) / scaleOf(map);
}
var tilt = (map) => (map.x[0] ** 2 + map.x[1] ** 2 + map.y[0] ** 2 + map.y[1] ** 2) / Math.abs(determinant(map));

// src/meter/dials.js
var MIN_PIXELS = 40;
var MAX_SPOTS = 16;
var MAX_TILT = 3.2;
var MAX_ERROR = 0.055;
var MAX_MISMATCH = 0.12;
var TIP = 0.05;
var DEG = 180 / Math.PI;
var COLOURS = {
  red: (r, g, b, limit) => r > 28 && r - g > limit * r && r - b > (limit - 0.08) * r && g - b < 0.2 * r
};
var LIMITS = [0.48, 0.4, 0.56, 0.33];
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
var angleOf = (u, v) => (Math.atan2(u, -v) * DEG + 360) % 360;
function pointerAxis(spot, map) {
  const d = determinant(map);
  let xx = 0;
  let yy = 0;
  let xy = 0;
  const points = spot.pixels.map(([px, py]) => {
    const dx = px - spot.centre[0];
    const dy = py - spot.centre[1];
    const u2 = (map.y[1] * dx - map.x[1] * dy) / d;
    const v2 = (map.x[0] * dy - map.y[0] * dx) / d;
    xx += u2 * u2;
    yy += v2 * v2;
    xy += u2 * v2;
    return [u2, v2];
  });
  const axis = Math.atan2(2 * xy, xx - yy) / 2;
  let u = Math.cos(axis);
  let v = Math.sin(axis);
  let cubes = 0;
  for (const p of points) cubes += (p[0] * u + p[1] * v) ** 3;
  if (cubes < 0) [u, v] = [-u, -v];
  const n = points.length;
  return { points, direction: [u, v], skew: Math.abs(cubes) / n / ((xx + yy) / n) ** 1.5 };
}
function pointerEnds({ points, direction: [u, v] }, spot, axle, map) {
  const d = determinant(map);
  const [dx, dy] = [spot.centre[0] - axle[0], spot.centre[1] - axle[1]];
  const from = [(map.y[1] * dx - map.x[1] * dy) / d, (map.x[0] * dy - map.y[0] * dx) / d];
  const along = points.map((p) => [p[0] * u + p[1] * v, p]).sort((a, b) => b[0] - a[0]);
  const count = Math.max(3, Math.round(points.length * TIP));
  return [along.slice(0, count), along.slice(-count)].map((end) => {
    const sum = (k) => end.reduce((total, [, p]) => total + p[k], 0) / end.length;
    return angleOf(from[0] + sum(0), from[1] + sum(1));
  });
}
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
function turnPointers(pointers, present) {
  let best = null;
  for (let turned = 0; turned < 1 << pointers.length; turned++) {
    const at = pointers.map((p, i) => p.ends[turned >> i & 1] / 36);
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
    const map2 = fitMap(units, group.map((s) => s.centre));
    if (!map2 || determinant(map2) <= 0) continue;
    const squeeze = tilt(map2);
    if (squeeze > MAX_TILT) continue;
    const area = group.reduce((sum, s) => sum + s.size, 0) / group.length / determinant(map2);
    if (area < size[0] || area > size[1]) continue;
    const cost2 = fitError(map2, units, group.map((s) => s.centre)) + 0.1 * (squeeze - 2);
    if (!best || cost2 < best.cost) best = { cost: cost2, group, map: map2 };
  }
  if (!best) return null;
  let { map } = best;
  let pointers;
  let axles;
  for (let i = 0; i < 6; i++) {
    const from = map;
    pointers = best.group.map((s) => pointerAxis(s, from));
    axles = best.group.map((s, k) => {
      const [u, v] = pointers[k].direction;
      return [s.centre[0] - offset * (from.x[0] * u + from.x[1] * v), s.centre[1] - offset * (from.y[0] * u + from.y[1] * v)];
    });
    map = fitMap(units, axles) || map;
  }
  const ends = pointers.map((p, k) => ({ skew: p.skew, ends: pointerEnds(p, best.group[k], toPixel(map, units[k]), map) }));
  const { cost, at } = turnPointers(ends, present);
  const error = fitError(map, units, axles);
  return { map, at, present, error, mismatch: cost, score: best.cost + cost / 2, scale: scaleOf(map), ok: error <= MAX_ERROR && cost <= MAX_MISMATCH };
}
function pointerSpots(image, type) {
  return LIMITS.map((limit) => findSpots(image, COLOURS[type.pointer.colour], limit));
}
function bestMatch(spotLists, type, present) {
  let best = null;
  for (const spots of spotLists) {
    const found = match(spots, type, present);
    if (found && (!best || found.ok && !best.ok || found.ok === best.ok && found.score < best.score)) best = found;
  }
  return best;
}
function findDials(spotLists, type) {
  const found = bestMatch(spotLists, type, type.dials.map((_, i) => i));
  return found?.ok ? found : null;
}
function findDialsInDoubt(spotLists, type) {
  const found = bestMatch(spotLists, type, type.dials.map((_, i) => i));
  return found && found.error <= MAX_ERROR ? found : null;
}
function findDialsWithoutOne(spotLists, type) {
  if (type.dials.length < 4) return [];
  return type.dials.map((_, missing) => ({ missing, found: bestMatch(spotLists, type, type.dials.map((d, i) => i).filter((i) => i !== missing)) })).filter((m) => m.found && m.found.mismatch <= MAX_MISMATCH);
}

// src/meter/glyphs.js
var GLYPH_W = 17;
var GLYPH_H = 30;
var SHAPES = [
  "00000000000000000000000000000000000000028ced920000000003efffffe300000001dfffffffd00000007fffffffff6000000dffe404effc000002fff80008fff200005fff40004fff500008fff10001fff80000affe00000fffa0000bffd00000effb0000cffd00000dffc0000dffc00000dffd0000dffc00000cffd0000dffc00000cffd0000dffc00000dffd0000cffd00000dffc0000bffd00000effb0000affe00000fff900008fff10002fff700005fff40004fff400002fff80009fff100000cffe404fffb0000006fffffffff50000000dfffffffc000000002efffffd200000000029dfd81000000000000000000000000000000000000000",
  "00000000000000000000000000000000000000007eee7000000000008ffff800000000009fffff8000000000affffff8000000008fffdfff8000000009ffa3fff8000000009f802fff80000000086002fff80000000010002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff80000000000002fff8000000009ddddfffeddda0000bfffffffffffb0000bfffffffffffb0000bfffffffffffb000000000000000000000000000000000000",
  "0000000000000000000000000000000000000003adeda40000000007fffffff900000004fffffffff7000000dfffffffffe100004fffe625efff500008fff70006fff80000afff20002fffa0000478900001fffa0000000000003fff90000000000007fff7000000000001efff200000000000afffb000000000006ffff300000000004ffff900000000003efffc10000000001dfffe20000000000bfffe300000000006ffff400000000002efff600000000000afff9000000000002fffe1000000000009fffa333333330000efffffffffffe0000efffffffffffe0000efffffffffffe0000efffffffffffe000000000000000000000000000000000000",
  "00000000000000000000000000000000000000039deda50000000006fffffffa00000005fffffffff9000000dffffffffff200005fffe414dfff700009fff50005fffa0000bfff00001fffb0000013400000fffa0000000000002fff80000000000009fff400000000145afffb0000000006fffffb10000000006ffff7000000000006fffffb20000000004ccffffe1000000000001afff90000000000000dffe0000000000000afff200168a8000009fff3000fffd00000afff2000cfff40001efff10008fffe635cfffc00002fffffffffff6000007fffffffffc00000007fffffffc10000000028cdca5000000000000000000000000000000000000000",
  "0000000000000000000000000000000000000000002eeee2000000000009ffff200000000002fffff200000000008fffff20000000001efffff20000000007ffbfff2000000000eff6fff2000000006ffa5fff200000000dff35fff200000005ffb05fff20000000cff405fff20000004ffc005fff2000000bff5005fff2000003ffd0005fff200000aff60005fff200002ffd00005fff200009ff822226fff42100bfffffffffffff900bfffffffffffff900bfffffffffffff9008bbbbbbbcfffbb700000000005fff20000000000005fff20000000000005fff20000000000005fff20000000000005fff20000000000000000000000000000000000000",
  "0000000000000000000000000000000000000eeeeeeeeeee100001fffffffffff100002fffffffffff100002fffeddddddd100003fff50000000000004fff40000000000004fff30000000000005fff20000000000006fff20343000000006fff4dfffd40000007fffeffffff4000008ffffffffffd000008ffffedfffff600009fffb101cfffb0000477710002fffe0000000000000cfff1000000000000afff2000000000000afff2000001100000bfff1001cefa00000effe0000effe10005fffb0000afffc315efff700005ffffffffffe100000bfffffffff60000001bfffffff70000000006befda3000000000000000000000000000000000000000",
  "00000000000000000000000000000000000000005bedb50000000000affffff9000000009ffffffff50000003fffffffffc000000afff813dfff300000effb0004fff500004fff50000741000007fff10000000000009ffd0000000000000bffb0169830000000dffa3effff9000000effbeffffff700000efffffffffff20000effff725efff70000efff70005fffb0000efff10000effd0000dffe00000bfff0000bffe00000bfff00009fff00000bffe00006fff40000dffd00002fff90003fffa00000cfff602cfff6000006fffffffffe1000000cffffffff700000002dffffff900000000018dfeb5000000000000000000000000000000000000000",
  "000000000000000000000000000000000000beeeeeeeeeeeb0000cfffffffffffc0000cfffffffffffc0000cfffffffffffc0000455555555dffa0000000000003fff3000000000000affb0000000000002fff50000000000009ffd0000000000002fff70000000000008fff1000000000000effa0000000000005fff4000000000000bffe0000000000001fff90000000000006fff5000000000000bfff1000000000000effb0000000000003fff80000000000007fff50000000000009fff2000000000000cfff0000000000000effd0000000000000fffc0000000000001fffb0000000000001fffb000000000000000000000000000000000000000000",
  "0000000000000000000000000000000000000005adeda4000000001bfffffffa00000009fffffffff8000002ffffc9dffff100007fff9000bfff50000afff30005fff80000bfff10003fff90000afff10003fff900008fff30004fff600003fff80009fff200000bfff969fff90000001cfffffffb100000002cfffffc200000005effffffff5000002effd536effe200009fff30004fff90000effc00000effd0001fffa00000bfff0002fffa00000bfff1002fffb00000cfff1000fffe00001fffe0000cfff60007fffa00006ffffb9bffff500000cfffffffffb0000002cfffffffc1000000006befeb6000000000000000000000000000000000000000",
  "0000000000000000000000000000000000000003aded920000000008ffffffe300000006ffffffffe1000001efffffffff8000006fffe416fffe00000afff50008fff40000cfff10003fff80000effd00000effa0000effc00000dffc0000effd00000dffe0000cfff00000ffff0000afff50005ffff00007fffd203dffff10002fffffdffffff000009fffffffcfff000001cfffff89ffe00000007cdb40affd0000000000000cffb0000000000000eff90000025700004fff600008fff3000afff200004fffc207fffb000000efffffffff50000007ffffffffb00000000affffffc10000000006befc70000000000000000000000000000000000000000"
];
var GLYPHS = SHAPES.map((s) => Float32Array.from(s, (c) => -parseInt(c, 16)));

// src/meter/image.js
var SEARCH_SIZE = 1600;
function canvas(width, height) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const ctx = el.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  return [el, ctx];
}
function searchImage(photo) {
  const width = photo.naturalWidth || photo.width;
  const height = photo.naturalHeight || photo.height;
  const k = Math.min(1, SEARCH_SIZE / Math.max(width, height));
  const [el, ctx] = canvas(Math.max(1, Math.floor(width * k)), Math.max(1, Math.floor(height * k)));
  ctx.drawImage(photo, 0, 0, el.width, el.height);
  return { width: el.width, height: el.height, data: ctx.getImageData(0, 0, el.width, el.height).data };
}
function straighten(photo, search, map, [left, top, right, bottom], perUnit) {
  const [el, ctx] = canvas(Math.round((right - left) * perUnit), Math.round((bottom - top) * perUnit));
  const d = determinant(map);
  const [a, b, c, e] = [map.y[1] / d, -map.y[0] / d, -map.x[1] / d, map.x[0] / d];
  ctx.setTransform(
    perUnit * a,
    perUnit * b,
    perUnit * c,
    perUnit * e,
    -perUnit * (a * map.x[2] + c * map.y[2] + left),
    -perUnit * (b * map.x[2] + e * map.y[2] + top)
  );
  ctx.drawImage(photo, 0, 0, search.width, search.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return el;
}
function grey(el) {
  const { data } = el.getContext("2d").getImageData(0, 0, el.width, el.height);
  const out = new Float32Array(el.width * el.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2];
  return out;
}

// src/meter/digits.js
var MIN_SCORE = 0.5;
var MIN_LEAD = 0.05;
var SIZE = GLYPH_W * GLYPH_H;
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
  let mean2 = 0;
  for (const v of src) mean2 += v / SIZE;
  let sq = 0;
  for (const v of src) sq += (v - mean2) ** 2;
  const k = Math.sqrt(sq);
  return src.map((v) => (v - mean2) / k);
}
var shapes = null;
function digitShapes() {
  shapes = shapes || [0, 3, 8].map((times) => GLYPHS.map((g) => normalize(blur(g, times))));
  return shapes;
}
function toText(pixels) {
  const low = Math.min(...pixels);
  const range = Math.max(...pixels) - low || 1;
  return Array.from(pixels, (v) => Math.round((v - low) / range * 15).toString(16)).join("");
}
function learnedShapes(examples) {
  return examples.filter((e) => e.digit >= 0 && e.digit <= 9 && typeof e.shape === "string" && e.shape.length === SIZE).map((e) => ({ digit: e.digit, example: e.shape, shape: normalize(Float32Array.from(e.shape, (c) => parseInt(c, 16))) }));
}
function readDigits(photo, search, map, row, examples = []) {
  const perUnit = GLYPH_H * 0.8667 / row.height;
  const halfW = GLYPH_W / 2 / perUnit;
  const halfH = GLYPH_H / 2 / perUnit;
  const last = row.count - 1;
  const box = [
    row.x - row.reach[0] - halfW,
    row.y - row.reach[1] - halfH - 0.1,
    row.x + row.reach[0] + last * row.pitch * 1.1 + halfW,
    row.y + row.reach[1] + last * Math.abs(row.slope) * 2 + halfH + 0.1
  ];
  const cut = straighten(photo, search, map, box, perUnit);
  const pixels = grey(cut);
  const nx = cut.width - GLYPH_W;
  const ny = cut.height - GLYPH_H;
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
      spread[y * nx + x] = Math.sqrt(Math.max(sq - sum * sum / SIZE, SIZE * 9));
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
      y: box[1] + (y + GLYPH_H / 2) / perUnit
    });
  }
  return digits;
}

// src/meter/value.js
function dialDigits(at) {
  const digits = [];
  let below = null;
  for (let i = at.length - 1; i >= 0; i--) {
    let digit;
    if (below === null) {
      digit = Math.floor(at[i]) % 10;
      below = at[i] / 10;
    } else {
      digit = (Math.round(at[i] - below) + 10) % 10;
      below = (digit + below) / 10;
    }
    digits.unshift(digit);
  }
  return digits;
}
function hiddenDial(at, i, known) {
  const below = Number(`0.${dialDigits(at.slice(i + 1)).join("")}`);
  const about = known != null ? known * 10 ** (i + 1) % 10 : i ? at[i - 1] % 1 * 10 : below;
  return (Math.round(about - below) + 10) % 10 + below;
}
function toValue(digits, decimals) {
  const scale = 10 ** decimals.length;
  return Math.round((Number(digits.join("")) + Number(decimals.join("")) / scale) * scale) / scale;
}
function combine(digits, decimals, known) {
  const rest = toValue([], decimals);
  const count = digits.length;
  const number = (list) => Number(list.map((d) => d.digit).join("") || 0);
  let out = digits.map((d) => ({ digit: d.digit, sure: d.sure }));
  let filled = false;
  const last = out[count - 1];
  const near = known == null ? null : Math.max(0, Math.round(known - rest));
  const expected = near == null || near >= 10 ** count ? null : [...String(near).padStart(count, "0")].map(Number);
  if (last && rest >= 0.9 && expected && number(out) === near + 1) {
    out = expected.map((digit) => ({ digit, sure: true }));
  } else if (last && rest >= 0.9 && !expected) {
    last.sure = false;
  }
  if (expected && out.some((d) => !d.sure)) {
    const agrees = out.every((d, i) => !d.sure || d.digit === expected[i]);
    if (agrees) {
      out = out.map((d, i) => d.sure ? d : { digit: expected[i], sure: false });
      filled = true;
    }
  }
  return { value: toValue(out.map((d) => d.digit), decimals), digits: out, filled };
}

// src/meter/exif.js
var TAKEN = 36867;
var ZONE = 36881;
var DETAILS = 34665;
function photoTime(buffer) {
  try {
    const exif = findExif(new DataView(buffer));
    const main = exif && readTags(exif, exif.getUint32(4, little(exif)));
    const tags = main?.[DETAILS] ? readTags(exif, main[DETAILS]) : {};
    const at = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(tags[TAKEN] || "");
    if (!at) return null;
    const zone = /^[+-]\d\d:\d\d/.exec(tags[ZONE] || "")?.[0] || "";
    const date = /* @__PURE__ */ new Date(`${at[1]}-${at[2]}-${at[3]}T${at[4]}:${at[5]}:${at[6]}${zone}`);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}
var little = (exif) => exif.getUint16(0) === 18761;
function findExif(view) {
  if (view.getUint16(0) !== 65496) return null;
  let at = 2;
  while (at + 4 < view.byteLength) {
    const marker = view.getUint16(at);
    const length = view.getUint16(at + 2);
    if (marker === 65505 && view.getUint32(at + 4) === 1165519206) return new DataView(view.buffer, at + 10, Math.min(length - 8, view.byteLength - at - 10));
    if (marker === 65498 || marker >> 8 !== 255) return null;
    at += 2 + length;
  }
  return null;
}
function readTags(exif, start) {
  const le = little(exif);
  const tags = {};
  const count = exif.getUint16(start, le);
  for (let i = 0; i < count; i++) {
    const at = start + 2 + i * 12;
    const tag = exif.getUint16(at, le);
    const type = exif.getUint16(at + 2, le);
    const size = exif.getUint32(at + 4, le);
    if (type === 4) tags[tag] = exif.getUint32(at + 8, le);
    if (type !== 2 || size > 100) continue;
    const from = size > 4 ? exif.getUint32(at + 8, le) : at + 8;
    let text = "";
    for (let k = 0; k < size; k++) text += String.fromCharCode(exif.getUint8(from + k));
    tags[tag] = text;
  }
  return tags;
}

// src/meter/learn.js
var KEEP = 3;
var MIN_LIKENESS = 0.4;
function learn(examples, marks) {
  let list = [...examples];
  for (const m of marks) {
    if (m.kind !== "digit" || !m.corrected) continue;
    if (m.example && m.read !== m.digit) list = list.filter((e) => e.shape !== m.example || e.digit !== m.read);
    if (m.likeness[m.digit] < MIN_LIKENESS) continue;
    const same = list.filter((e) => e.digit === m.digit);
    if (same.length >= KEEP) list = list.filter((e) => e !== same[0]);
    list.push({ digit: m.digit, shape: m.shape });
  }
  return list;
}

// src/meter/index.js
var PICTURE_WIDTH = 720;
var PROOF = 0.55;
var PLAIN = 0.7;
var CLEAR = 0.05;
var mean = (list) => list.reduce((sum, d) => sum + d.score, 0) / list.length;
function bestGuess(photo, search, spots, type, known) {
  if (!type.digits) return null;
  const proof = (found2) => mean(readDigits(photo, search, found2.map, type.digits));
  const all = type.dials.map((_, i) => i);
  const whole = findDialsInDoubt(spots, type);
  if (whole && proof(whole) >= PROOF) return { found: whole, doubt: all };
  const matches = findDialsWithoutOne(spots, type).map(({ missing: missing2, found: found2 }) => ({ missing: missing2, found: found2, proof: proof(found2) })).sort((a, b) => b.proof - a.proof);
  if (!matches.length || matches[0].proof < PROOF) return null;
  const [{ missing, found }] = matches;
  const clear = !matches[1] || matches[0].proof - matches[1].proof >= CLEAR;
  const at = [...found.at.slice(0, missing), 0, ...found.at.slice(missing)];
  at[missing] = hiddenDial(at, missing, known);
  return { found: { ...found, at }, doubt: clear ? [missing] : all };
}
function valueOf(marks) {
  const of = (kind) => marks.filter((m) => m.kind === kind).map((m) => m.digit);
  return toValue(of("digit"), of("dial"));
}
function read(photo, type, known = null, examples = []) {
  const search = searchImage(photo);
  const spots = pointerSpots(search, type);
  const clear = findDials(spots, type);
  const guess = clear ? { found: clear, doubt: [] } : bestGuess(photo, search, spots, type, known);
  if (!guess) return { ok: false };
  const { found, doubt } = guess;
  const digits = type.digits ? readDigits(photo, search, found.map, type.digits, examples) : [];
  const rolls = clear ? digits : digits.map((d) => ({ ...d, sure: d.sure && d.score >= PLAIN }));
  const decimals = dialDigits(found.at);
  const result = combine(rolls, decimals, known);
  const [left, top, right, bottom] = type.view;
  const picture = straighten(photo, search, found.map, type.view, PICTURE_WIDTH / (right - left));
  const place = (x, y) => ({ x: (x - left) / (right - left), y: (y - top) / (bottom - top) });
  const marks = [
    ...result.digits.map((d, i) => ({ kind: "digit", digit: d.digit, sure: d.sure, read: rolls[i].digit, shape: rolls[i].shape, example: rolls[i].example, likeness: rolls[i].likeness, ...place(rolls[i].x, rolls[i].y), w: type.digits.height * 0.6 / (right - left), h: type.digits.height * 1.12 / (bottom - top) })),
    ...type.dials.map((d, i) => ({ kind: "dial", digit: decimals[i], sure: !doubt.includes(i), ...place(d.x, d.y), w: 2 / (right - left), h: 2 / (bottom - top) }))
  ];
  return { ok: true, value: result.value, picture, marks, unsure: marks.some((m) => !m.sure), filled: result.filled };
}
export {
  learn,
  photoTime,
  read,
  valueOf
};
