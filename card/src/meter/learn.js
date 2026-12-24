/*
 * Learning from corrections: the cut-out of a digit that was read wrongly or
 * not at all becomes an example of the right digit. Only numbers and texts in
 * here; where the examples are kept is up to the card.
 */

// Per digit; the oldest goes first
const KEEP = 3;
// A digit that does not look like the correction at all is hidden behind
// something, that would teach nonsense
const MIN_LIKENESS = 0.4;

// examples: [{ digit, shape }], marks: of the picture, with the digit as read
// (read) and as corrected (digit). Returns the new list
export function learn(examples, marks) {
  let list = [...examples];
  for (const m of marks) {
    if (m.kind !== "digit" || !m.corrected) continue;
    // An example that led to the wrong digit is dropped
    if (m.example && m.read !== m.digit) list = list.filter((e) => e.shape !== m.example || e.digit !== m.read);
    if (m.likeness[m.digit] < MIN_LIKENESS) continue;
    const same = list.filter((e) => e.digit === m.digit);
    if (same.length >= KEEP) list = list.filter((e) => e !== same[0]);
    list.push({ digit: m.digit, shape: m.shape });
  }
  return list;
}
