/*
 * Tiny helpers. For SVG strings: esc() makes text safe for innerHTML, text()
 * returns a <text> element. For dates: calendar days in the time zone of Home
 * Assistant, which the browser need not share.
 */
import { FONT } from "./constants.js";

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const text = (x, y, content, attrs = "") =>
  `<text x="${x}" y="${y}" font-family="${FONT}" ${attrs}>${esc(content)}</text>`;

// Calendar date and time of a moment in a time zone; month counts from 0
export const zonedParts = (date, timeZone) => {
  const opts = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" };
  let format;
  try {
    format = new Intl.DateTimeFormat("en-US", { ...opts, timeZone });
  } catch {
    format = new Intl.DateTimeFormat("en-US", opts);
  }
  const p = Object.fromEntries(format.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month - 1, d: p.day, h: p.hour, min: p.minute, s: p.second };
};

// The moment at which a clock in the time zone shows the given date and hour
export const zonedTime = (timeZone, y, m, d, h = 0) => {
  const wanted = Date.UTC(y, m, d, h);
  let time = wanted;
  // The second pass corrects days on which the clocks change
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(time), timeZone);
    time += wanted - Date.UTC(p.y, p.m, p.d, p.h, p.min, p.s);
  }
  return new Date(time);
};

// YYYY-MM-DD of a calendar date; day and month may run over
export const isoDay = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
