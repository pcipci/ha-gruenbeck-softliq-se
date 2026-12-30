/*
 * From the single digits to the reading. No picture in here, only numbers.
 */

// Decimals of the dials. A pointer between two digits is decided by the next
// finer dial: 5.9 with a following 0.1 is a 6, with a following 8.7 a 5
export function dialDigits(at) {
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

// Likely position of the hidden dial i: from the known reading, otherwise from
// how far the next coarser pointer has gone on. The finer dials are kept
export function hiddenDial(at, i, known) {
  const below = Number(`0.${dialDigits(at.slice(i + 1)).join("")}`);
  const about = known != null ? (known * 10 ** (i + 1)) % 10 : i ? (at[i - 1] % 1) * 10 : below;
  return ((Math.round(about - below) + 10) % 10) + below;
}

// Reading of the digits and decimals as they are
export function toValue(digits, decimals) {
  const scale = 10 ** decimals.length;
  return Math.round((Number(digits.join("")) + Number(decimals.join("")) / scale) * scale) / scale;
}

// digits: [{ digit, sure }] of the rolls, decimals: digits of the dials,
// known: reading expected by the card or null.
// Returns { value, digits: [{ digit, sure }], filled: digits taken from known }
export function combine(digits, decimals, known) {
  const rest = toValue([], decimals);
  const count = digits.length;
  const number = (list) => Number(list.map((d) => d.digit).join("") || 0);
  let out = digits.map((d) => ({ digit: d.digit, sure: d.sure }));
  let filled = false;
  const last = out[count - 1];
  // Whole m³ that brings the decimals closest to the known reading
  const near = known == null ? null : Math.max(0, Math.round(known - rest));
  const expected = near == null || near >= 10 ** count ? null : [...String(near).padStart(count, "0")].map(Number);
  // Shortly before a full m³ the last roll already turns to the next digit
  if (last && rest >= 0.9 && expected && number(out) === near + 1) {
    out = expected.map((digit) => ({ digit, sure: true }));
  } else if (last && rest >= 0.9 && !expected) {
    last.sure = false;
  }
  if (expected && out.some((d) => !d.sure)) {
    // Fill the gaps only if the known reading agrees with what was read
    const agrees = out.every((d, i) => !d.sure || d.digit === expected[i]);
    if (agrees) {
      out = out.map((d, i) => (d.sure ? d : { digit: expected[i], sure: false }));
      filled = true;
    }
  }
  return { value: toValue(out.map((d) => d.digit), decimals), digits: out, filled };
}
