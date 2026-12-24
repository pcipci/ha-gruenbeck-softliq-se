/*
 * The meter reader: photo in, reading out. Everything runs in the browser, the
 * photo is not sent anywhere. Built as a file of its own (frontend/meter/
 * reader.js) that the card loads only when a photo is taken; what a meter looks
 * like is in types/<id>.json, see docs/water-meter-types.md.
 *
 * read(photo, type, known, examples) returns
 *   { ok: true, value, picture, marks, unsure, filled }
 *   { ok: false, reason: "dial", dial: 0.1 }   that dial is hidden, null: one of them
 *   { ok: false, reason: "none" }              no meter of this type found
 */
import { findDials, findDialsWithoutOne, pointerSpots } from "./dials.js";
import { readDigits } from "./digits.js";
import { searchImage, straighten } from "./image.js";
import { combine, dialDigits, toValue } from "./value.js";

export { photoTime } from "./exif.js";
export { learn } from "./learn.js";

const PICTURE_WIDTH = 720;
// Mean similarity of the digits that proves the meter with a hidden dial
const PROOF = 0.55;
// Lead over the next match that is needed to name the hidden dial
const CLEAR = 0.05;

const mean = (list) => list.reduce((sum, d) => sum + d.score, 0) / list.length;

// Not readable: is it the meter with one dial out of sight? The digits tell
// which of the possible matches is the real one
function whatIsWrong(photo, search, spots, type) {
  const matches = (type.digits ? findDialsWithoutOne(spots, type) : [])
    .map(({ missing, found }) => ({ missing, proof: mean(readDigits(photo, search, found.map, type.digits)) }))
    .sort((a, b) => b.proof - a.proof);
  if (!matches.length || matches[0].proof < PROOF) return { ok: false, reason: "none" };
  const clear = !matches[1] || matches[0].proof - matches[1].proof >= CLEAR;
  return { ok: false, reason: "dial", dial: clear ? type.dials[matches[0].missing].factor : null };
}

// Reading after a mark was corrected
export function valueOf(marks) {
  const of = (kind) => marks.filter((m) => m.kind === kind).map((m) => m.digit);
  return toValue(of("digit"), of("dial"));
}

export function read(photo, type, known = null, examples = []) {
  const search = searchImage(photo);
  const spots = pointerSpots(search, type);
  const found = findDials(spots, type);
  if (!found) return whatIsWrong(photo, search, spots, type);
  const rolls = type.digits ? readDigits(photo, search, found.map, type.digits, examples) : [];
  const decimals = dialDigits(found.at);
  const result = combine(rolls, decimals, known);

  const [left, top, right, bottom] = type.view;
  const picture = straighten(photo, search, found.map, type.view, PICTURE_WIDTH / (right - left));
  const place = (x, y) => ({ x: (x - left) / (right - left), y: (y - top) / (bottom - top) });
  // Marks for the picture, positions and sizes as parts of its width and height
  const marks = [
    ...result.digits.map((d, i) => ({ kind: "digit", digit: d.digit, sure: d.sure, read: rolls[i].digit, shape: rolls[i].shape, example: rolls[i].example, likeness: rolls[i].likeness, ...place(rolls[i].x, rolls[i].y), w: (type.digits.height * 0.6) / (right - left), h: (type.digits.height * 1.12) / (bottom - top) })),
    ...type.dials.map((d, i) => ({ kind: "dial", digit: decimals[i], sure: true, ...place(d.x, d.y), w: 2 / (right - left), h: 2 / (bottom - top) })),
  ];
  return { ok: true, value: result.value, picture, marks, unsure: result.digits.some((d) => !d.sure), filled: result.filled };
}
