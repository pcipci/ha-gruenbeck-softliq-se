// Checks the photo reader (src/meter/) with drawn meters and the window that
// uses it. Same requirements as compare.mjs:
//
//   node build.mjs && node test/meter.mjs
import { chromium } from "playwright";
import { existsSync, readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";
import { learn } from "../src/meter/learn.js";
import { combine, dialDigits } from "../src/meter/value.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.join(here, "..", "..", "custom_components", "gruenbeck_cloud_se", "frontend");
let failed = 0;
const check = (name, ok, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(got)}`}`);
};

// --- numbers ------------------------------------------------------------
const row = (text) => [...text].map((c) => (c === "?" ? { digit: 7, sure: false } : { digit: Number(c), sure: true }));
check("dials decide each other", dialDigits([5.48, 4.83, 9.08, 0.08]).join("") === "5490" && dialDigits([5.99, 9.9, 9.1, 1]).join("") === "5991" && dialDigits([0.02, 0.1, 1.3, 3]).join("") === "0013");
const cases = [
  [row("00022"), [5, 4, 8, 9], null, 22.5489, false, "all read"],
  [row("?0022"), [5, 4, 8, 9], 22.531, 22.5489, true, "gap filled from the known reading"],
  [row("?0022"), [5, 4, 8, 9], 922.5, 70022.5489, false, "known reading does not agree"],
  [row("00023"), [9, 8, 0, 0], 22.95, 22.98, false, "last roll already turning"],
  [row("00023"), [0, 1, 0, 0], 22.95, 23.01, false, "after the full m³"],
  [row("0000?"), [0, 1, 0, 0], 0, 0.01, true, "new meter"],
];
for (const [digits, dials, known, value, filled, name] of cases) {
  const r = combine(digits, dials, known);
  check(`value: ${name}`, r.value === value && r.filled === filled, r);
}

const mark = (read, digit, more = {}) => ({ kind: "digit", read, digit, corrected: true, shape: `new${read}${digit}`, likeness: Array(10).fill(0.6), ...more });
const old = [{ digit: 1, shape: "a" }, { digit: 2, shape: "b" }, { digit: 2, shape: "c" }, { digit: 2, shape: "d" }];
check("learning: keeps three per digit", learn(old, [mark(7, 2)]).map((e) => e.shape).join() === "a,c,d,new72", learn(old, [mark(7, 2)]));
check("learning: drops the example that was wrong", learn(old, [mark(1, 7, { example: "a" })]).map((e) => e.shape).join() === "b,c,d,new17");
check("learning: nothing from hidden digits, dials and unchanged digits", learn(old, [mark(7, 2, { likeness: Array(10).fill(0.2) }), mark(7, 2, { kind: "dial" }), mark(7, 2, { corrected: false })]).length === 4);

// --- pictures -----------------------------------------------------------
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 460, height: 1000 } });
const page = await context.newPage();
page.on("pageerror", (error) => check("no script error", false, error.message));
// Served like Home Assistant does, a page from a file cannot load modules
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".html": "text/html" };
let offline = false;
await context.route("http://card.test/**", (route) => {
  const name = new URL(route.request().url()).pathname;
  const file = name.startsWith("/gruenbeck_cloud_se/") ? path.join(frontend, name.slice(20)) : path.join(here, name);
  if (offline || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ body: readFileSync(file), contentType: TYPES[path.extname(file)] || "text/plain" });
});
await page.goto("http://card.test/mock.html?card=/gruenbeck_cloud_se/gruenbeck-card.js");
await page.waitForFunction(() => document.querySelector("gruenbeck-card")?._stats?.day != null);
await page.addScriptTag({ path: path.join(here, "draw-meter.js") });

const read = (id, reading, options, known = null) => page.evaluate(async ([id, reading, options, known]) => {
  const reader = await import("/gruenbeck_cloud_se/meter/reader.js");
  const type = await (await fetch(`/gruenbeck_cloud_se/meter/types/${id}.json`)).json();
  const { picture, marks, ...r } = reader.read(drawMeter(type, reading, options), type, known);
  return { ...r, digits: marks?.filter((m) => m.kind === "digit").map((m) => m.digit + (m.sure ? "" : "?")).join("") };
}, [id, reading, options, known]);

for (const id of readdirSync(path.join(frontend, "meter", "types")).map((f) => f.slice(0, -5))) {
  const views = [
    [1234.5678, {}, "straight"],
    [98760.1234, { angle: 35, squeeze: 0.85 }, "turned to the right, tilted"],
    [1358.9047, { angle: -50, font: "FreeSans, Arial" }, "turned to the left, other font"],
    [2469.0305, { scale: 40, angle: 12, blur: 1.5 }, "small and a little blurred"],
    [70.7071, { angle: 175, dark: 0.45 }, "upside down, dark"],
  ];
  for (const [reading, options, name] of views) {
    const r = await read(id, reading, options);
    // Digits in another typeface may be marked as unsure, but must be right
    check(`${id}: ${name}`, r.ok && (!r.unsure || options.font) && Math.abs(r.value - reading) < 0.0002, { reading, ...r });
  }
  const hidden = await read(id, 1234.5678, { cover: 0 });
  check(`${id}: names the hidden dial`, !hidden.ok && hidden.reason === "dial" && hidden.dial === 0.1, hidden);
}
const nothing = await page.evaluate(async () => {
  const reader = await import("/gruenbeck_cloud_se/meter/reader.js");
  const type = await (await fetch("/gruenbeck_cloud_se/meter/types/pipersberg-5-4.json")).json();
  const c = document.createElement("canvas");
  c.width = 800;
  c.height = 600;
  const x = c.getContext("2d");
  x.fillStyle = "#ddd";
  x.fillRect(0, 0, 800, 600);
  x.fillStyle = "#c22";
  for (let i = 0; i < 6; i++) x.fillRect(60 + i * 110, 100 + (i % 3) * 140, 50, 40);
  return reader.read(c, type);
});
const learned = await page.evaluate(async () => {
  const reader = await import("/gruenbeck_cloud_se/meter/reader.js");
  const type = await (await fetch("/gruenbeck_cloud_se/meter/types/pipersberg-5-4.json")).json();
  // A typeface the built-in shapes do not know
  const photo = (reading, angle) => drawMeter(type, reading, { angle, font: "DejaVu Serif, Times" });
  const digits = (r) => r.marks.filter((m) => m.kind === "digit");
  const score = (r) => Math.min(...digits(r).map((m) => m.likeness[m.read]));
  const first = reader.read(photo(14714.5, 10), type);
  const right = [..."14714"].map(Number);
  const examples = reader.learn([], first.marks.map((m, i) => (m.kind === "digit" ? { ...m, digit: right[i], corrected: true } : m)));
  const before = reader.read(photo(41741.5, -15), type);
  const after = reader.read(photo(41741.5, -15), type, null, examples);
  return { before: score(before), after: score(after), value: after.value, unsure: after.unsure, kept: examples.length };
});
check("learned digits are recognized better", learned.after > learned.before + 0.1 && learned.value === 41741.5 && !learned.unsure, learned);
check("other red things are no meter", !nothing.ok, nothing);

// --- the window ---------------------------------------------------------
await page.evaluate(async () => {
  window.card = document.querySelector("gruenbeck-card");
  window.root = card.shadowRoot;
  window.type = await (await fetch("/gruenbeck_cloud_se/meter/types/pipersberg-5-4.json")).json();
  window.photo = (reading, options) => new Promise((resolve) => drawMeter(type, reading, options).toBlob(resolve, "image/jpeg", 0.9));
  window.until = async (test) => {
    for (let i = 0; i < 400 && !test(); i++) await new Promise((r) => setTimeout(r, 25));
  };
  window.shown = () => root.querySelector('[data-form="meter"]')?.value;
  card.setConfig({ language: "de" });
  card._openForm("meteradjust");
});
check("without a meter type: only typing", await page.evaluate(() => !root.querySelector(".photo-take") && root.activeElement?.dataset.form === "meter"));
await page.evaluate(() => {
  card.setConfig({ language: "de", meter_type: "pipersberg-5-4" });
  card._openForm("meteradjust");
});
const chosen = [];
page.on("filechooser", (chooser) => chosen.push(chooser));
for (const button of [".photo-take", ".photo-choose"]) {
  await page.evaluate((b) => root.querySelector(b).click(), button);
  await page.waitForTimeout(100);
}
check("both buttons open the picker", chosen.length === 2, chosen.length);
// The window is drawn again while the camera is open
const draw = await page.evaluate(async () => {
  const bytes = new Uint8Array(await (await photo(412.4567, { angle: 20 })).arrayBuffer());
  card.setConfig({ language: "de", meter_type: "pipersberg-5-4" });
  return [...bytes];
});
await chosen[1].setFiles({ name: "meter.jpg", mimeType: "image/jpeg", buffer: Buffer.from(draw) });
const done = await page.evaluate(async () => {
  const busy = !!root.querySelector(".busy") && !root.querySelector(".form-save");
  await until(() => root.querySelector(".marks"));
  const calls = [];
  hass.callService = async (...a) => calls.push(a);
  const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const r = { busy, value: shown(), diff: root.querySelector(".diff").textContent, marks: root.querySelectorAll(".marks g").length, unsure: root.querySelectorAll(".unsure").length, input: !!root.querySelector(".photo-input") };
  // Correct the first roll and the last dial, then take that back again
  const marks = () => root.querySelectorAll("[data-mark]");
  click(marks()[0]);
  r.keys = root.querySelectorAll("[data-digit]").length;
  click(root.querySelector('[data-digit="3"]'));
  click(marks()[5]);
  click(root.querySelector('[data-digit="9"]'));
  r.corrected = shown();
  r.closed = !root.querySelector("[data-digit]");
  click(marks()[0]);
  click(root.querySelector('[data-digit="0"]'));
  click(marks()[5]);
  click(root.querySelector('[data-digit="4"]'));
  const callWS = hass.callWS;
  let stored;
  hass.callWS = async (msg) => {
    if (msg.type === "frontend/set_user_data") stored = msg.value;
    return msg.type.startsWith("frontend/") ? { value: stored } : callWS(msg);
  };
  root.querySelector(".form-save").click();
  await until(() => !card._panel && stored);
  r.learned = stored?.["pipersberg-5-4"]?.map((e) => e.digit).join();
  return { ...r, saved: calls[0]?.[2].value, dropped: card._photo === null };
});
check("photo: reading, marks, value, saved", done.busy && done.value === "412,457" && done.diff.startsWith("+0,069") && done.marks === 9 && !done.unsure && !done.input && done.saved === 412.457 && done.dropped, done);

check("photo: tap a digit or dial to correct it, learned after saving", done.keys === 10 && done.corrected === "30412,957" && done.closed && done.learned === "0", done);

const rest = await page.evaluate(async () => {
  const out = {};
  card._openForm("meteradjust");
  card._readPhoto(await photo(412.4567, { cover: 0 }));
  await until(() => root.querySelector(".photo:not(.busy)"));
  out.hidden = root.querySelector(".ask.warn").textContent;
  out.typing = !!shown() && !!root.querySelector(".form-save");
  card._readPhoto(new Blob(["no picture"]));
  await until(() => !root.querySelector(".busy"));
  out.file = root.querySelector(".ask.warn").textContent;
  // Cancel while reading leads back to typing, closing gives the photo up
  card._readPhoto(await photo(412.4567));
  root.querySelector(".form-cancel").click();
  await new Promise((r) => setTimeout(r, 1500));
  out.cancelled = !root.querySelector(".photo") && !!root.querySelector(".form-save");
  card._readPhoto(await photo(412.4567));
  card._closePanel();
  await new Promise((r) => setTimeout(r, 1500));
  out.closed = !card._panel && !card._photo;
  return out;
});
check("photo: hidden dial, broken file, cancel, close", rest.hidden.includes("×0,1 ") && rest.typing && rest.file.includes("nicht öffnen") && rest.cancelled && rest.closed, rest);

for (const width of [280, 320, 500]) {
  const bad = await page.evaluate(async (width) => {
    document.getElementById("stage").style.width = `${width}px`;
    const out = [];
    const look = (name) => {
      const panel = root.querySelector(".panel");
      panel.scrollTop = 9999;
      const outer = root.querySelector("ha-card").getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      if (box.top < outer.top || box.bottom > outer.bottom || panel.scrollWidth > panel.clientWidth) out.push(name);
    };
    card._openForm("meteradjust");
    look("start");
    for (const cover of [null, 0]) {
      card._readPhoto(await photo(412.4567, { cover }));
      look("busy");
      await until(() => root.querySelector(".photo:not(.busy)"));
      look(cover === null ? "done" : "failed");
      if (cover !== null) continue;
      card._chooseMark(1);
      look("keys");
    }
    card._closePanel();
    return out;
  }, width);
  check(`photo windows fit at ${width} px`, !bad.length, bad);
}

offline = true;
await page.reload().catch(() => {});
offline = false;
await page.goto("http://card.test/mock.html?card=/gruenbeck_cloud_se/gruenbeck-card.js");
await page.waitForFunction(() => document.querySelector("gruenbeck-card")?._stats?.day != null);
offline = true;
const load = await page.evaluate(async () => {
  const card = document.querySelector("gruenbeck-card");
  card.setConfig({ language: "en", meter_type: "pipersberg-5-4" });
  card._openForm("meteradjust");
  const c = document.createElement("canvas");
  card._readPhoto(await new Promise((r) => c.toBlob(r)));
  for (let i = 0; i < 80 && !card.shadowRoot.querySelector(".ask.warn:not([hidden])"); i++) await new Promise((r) => setTimeout(r, 25));
  return card.shadowRoot.querySelector(".ask.warn").textContent;
});
check("reader not reachable: message", load.includes("could not be loaded"), load);

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
