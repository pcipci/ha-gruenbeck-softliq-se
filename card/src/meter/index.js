/*
 * The meter reader: photo in, reading out. Everything runs in the browser, the
 * photo is not sent anywhere. Built as a file of its own (frontend/meter/
 * reader.js) that the card loads only when a photo is taken; what a meter looks
 * like is in types/<id>.json, see docs/water-meter-types.md.
 *
 * read(photo, type, known, examples) returns
 *   { ok: true, value, picture, marks, unsure, filled }
 *   { ok: false }   no meter of this type found
 * Marks that are not sure (a hidden dial for example) are for the user to check.
 */
import { findDials, findDialsInDoubt, findDialsWithoutOne, pointerSpots } from "./dials.js";
import { readDigits } from "./digits.js";
import { searchImage, straighten } from "./image.js";
import { combine, dialDigits, hiddenDial, toValue } from "./value.js";

export { photoTime } from "./exif.js";
export { learn } from "./learn.js";

const PICTURE_WIDTH = 720;
// Mean similarity of the digits that proves the meter with a hidden dial
const PROOF = 0.55;
// Similarity a single digit needs there to pass without a question
const PLAIN = 0.7;
// Lead over the next match that is needed to name the hidden dial
const CLEAR = 0.05;

const mean = (list) => list.reduce((sum, d) => sum + d.score, 0) / list.length;

// The dials do not give a clear reading: a dial is out of sight or the pointers
// contradict each other. The digits tell which of the possible matches is the
// real one. Returns { found, doubt: dials to check }, null if it is no meter
function bestGuess(photo, search, spots, type, known) {
  if (!type.digits) return null;
  const proof = (found) => mean(readDigits(photo, search, found.map, type.digits));
  const all = type.dials.map((_, i) => i);
  const whole = findDialsInDoubt(spots, type);
  if (whole && proof(whole) >= PROOF) return { found: whole, doubt: all };
  const matches = findDialsWithoutOne(spots, type)
    .map(({ missing, found }) => ({ missing, found, proof: proof(found) }))
    .sort((a, b) => b.proof - a.proof);
  if (!matches.length || matches[0].proof < PROOF) return null;
  const [{ missing, found }] = matches;
  const clear = !matches[1] || matches[0].proof - matches[1].proof >= CLEAR;
  const at = [...found.at.slice(0, missing), 0, ...found.at.slice(missing)];
  at[missing] = hiddenDial(at, missing, known);
  return { found: { ...found, at }, doubt: clear ? [missing] : all };
}

// Reading after a mark was corrected
export function valueOf(marks) {
  const of = (kind) => marks.filter((m) => m.kind === kind).map((m) => m.digit);
  return toValue(of("digit"), of("dial"));
}

export function read(photo, type, known = null, examples = []) {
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
  // Marks for the picture, positions and sizes as parts of its width and height
  const marks = [
    ...result.digits.map((d, i) => ({ kind: "digit", digit: d.digit, sure: d.sure, read: rolls[i].digit, shape: rolls[i].shape, example: rolls[i].example, likeness: rolls[i].likeness, ...place(rolls[i].x, rolls[i].y), w: (type.digits.height * 0.6) / (right - left), h: (type.digits.height * 1.12) / (bottom - top) })),
    ...type.dials.map((d, i) => ({ kind: "dial", digit: decimals[i], sure: !doubt.includes(i), ...place(d.x, d.y), w: 2 / (right - left), h: 2 / (bottom - top) })),
  ];
  return { ok: true, value: result.value, picture, marks, unsure: marks.some((m) => !m.sure), filled: result.filled };
}
