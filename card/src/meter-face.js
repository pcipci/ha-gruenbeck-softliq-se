/*
 * Drawing of the chosen water meter with a reading: number rolls and dials at
 * the places its description (meter/types/*.json) gives. The same file teaches
 * the photo reader the meter, so a new type needs no drawing of its own.
 */
import { esc } from "./util.js";
import { FONT } from "./constants.js";

const INK = "#1b2127";
const f = (n) => n.toFixed(2);

// type: { digits, dials, star }, value in m³, number: formats a dial factor
export function meterFace(type, value, label, number) {
  const { digits, dials, star } = type;
  const boxes = dials.map((d) => [d.x - 1.1, d.y - 1.1, d.x + 1.1, d.y + 1.1]);
  let out = "";
  if (digits) {
    const { count, x, y, pitch } = digits;
    const [w, h] = [pitch * 0.88, 1.5];
    const end = x + (count - 1) * pitch;
    boxes.push([x - pitch * 0.7, y - 1, end + pitch * 0.7, y + 1]);
    out += `<rect x="${f(x - pitch * 0.7)}" y="${f(y - 0.95)}" width="${f(end - x + pitch * 1.4)}" height="1.9" rx=".18" fill="#c4cbd1"/>`;
    [...String(Math.floor(value + 1e-9) % 10 ** count).padStart(count, "0")].forEach((digit, i) => {
      const at = x + i * pitch;
      out += `<rect x="${f(at - w / 2)}" y="${f(y - h / 2)}" width="${f(w)}" height="${h}" rx=".1" fill="#fff"/><text x="${f(at)}" y="${f(y + 0.47)}" font-size="1.35" font-weight="700" text-anchor="middle" fill="${INK}">${digit}</text>`;
    });
    out += `<text x="${f(end + pitch * 0.85)}" y="${f(y + 0.4)}" font-size="1" font-weight="700" fill="${INK}">m³</text>`;
  }
  if (star) out += `<g transform="translate(${star[0]} ${star[1]})" fill="${INK}">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="-.16" y="-.8" width=".32" height=".8" transform="rotate(${i * 60 + 12})"/>`).join("")}</g>`;
  for (const { factor, x, y, label: [dx, dy] = [0, 1.75] } of dials) {
    const angle = ((value / factor / 10) % 1) * 360;
    const ticks = Array.from({ length: 10 }, (_, i) => `<rect x="-.05" y="-1.03" width=".1" height=".24" fill="${INK}" transform="rotate(${i * 36})"/>`).join("");
    out += `<g transform="translate(${x} ${y})"><circle r="1.08" fill="#fff" stroke="#c4cbd1" stroke-width=".06"/>${ticks}<path d="M0 -.92 L.32 -.15 L.32 .32 L0 .46 L-.32 .32 L-.32 -.15Z" fill="#d3252b" transform="rotate(${angle.toFixed(1)})"/><text x="${dx}" y="${f(dy)}" font-size=".6" text-anchor="middle" fill="#4a5561">×${esc(number(factor))}</text></g>`;
  }
  // The smallest round case that holds everything
  const [left, top] = [0, 1].map((i) => Math.min(...boxes.map((b) => b[i])));
  const [right, bottom] = [2, 3].map((i) => Math.max(...boxes.map((b) => b[i])));
  const [cx, cy] = [(left + right) / 2, (top + bottom) / 2];
  const r = Math.max(...boxes.flatMap(([a, b, c, d]) => [[a, b], [c, b], [a, d], [c, d]]).map(([x, y]) => Math.hypot(x - cx, y - cy))) + 0.25;
  const ring = (radius, fill) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(radius)}" fill="${fill}"/>`;
  const R = r + 0.95;
  return `<svg class="face" viewBox="${f(cx - R)} ${f(cy - R)} ${f(2 * R)} ${f(2 * R)}" role="img" aria-label="${esc(label)}" font-family="${FONT}">
    <defs><linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dcbc78"/><stop offset="1" stop-color="#96733a"/></linearGradient></defs>
    ${ring(R, "url(#brass)")}${ring(r + 0.5, "#fdfdfd")}${ring(r + 0.25, "#2f6db3")}${ring(r, "#eceff1")}${out}</svg>`;
}
