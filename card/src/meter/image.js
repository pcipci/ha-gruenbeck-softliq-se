/*
 * Pictures for the meter reader: the photo scaled down for the search, and
 * straightened cut-outs of the meter in the units of its type (geometry.js).
 */
import { determinant } from "./geometry.js";

const SEARCH_SIZE = 1600; // longer side in pixels, enough for a meter that fills a quarter of the photo

function canvas(width, height) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const ctx = el.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  return [el, ctx];
}

// Pixels of the photo in the size used for the search
export function searchImage(photo) {
  const width = photo.naturalWidth || photo.width;
  const height = photo.naturalHeight || photo.height;
  const k = Math.min(1, SEARCH_SIZE / Math.max(width, height));
  const [el, ctx] = canvas(Math.max(1, Math.floor(width * k)), Math.max(1, Math.floor(height * k)));
  ctx.drawImage(photo, 0, 0, el.width, el.height);
  return { width: el.width, height: el.height, data: ctx.getImageData(0, 0, el.width, el.height).data };
}

// The box [left, top, right, bottom] (units) of the meter, upright and with
// the given number of pixels per unit. Drawn from the full photo
export function straighten(photo, search, map, [left, top, right, bottom], perUnit) {
  const [el, ctx] = canvas(Math.round((right - left) * perUnit), Math.round((bottom - top) * perUnit));
  const d = determinant(map);
  const [a, b, c, e] = [map.y[1] / d, -map.y[0] / d, -map.x[1] / d, map.x[0] / d];
  ctx.setTransform(
    perUnit * a, perUnit * b, perUnit * c, perUnit * e,
    -perUnit * (a * map.x[2] + c * map.y[2] + left),
    -perUnit * (b * map.x[2] + e * map.y[2] + top),
  );
  ctx.drawImage(photo, 0, 0, search.width, search.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return el;
}

export function grey(el) {
  const { data } = el.getContext("2d").getImageData(0, 0, el.width, el.height);
  const out = new Float32Array(el.width * el.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2];
  return out;
}
