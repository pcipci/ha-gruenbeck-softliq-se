// Checks the photo reader (src/meter/) with drawn meters and the window that
// uses it. Same requirements as compare.mjs:
//
//   node build.mjs && node test/meter.mjs
import { chromium } from "playwright";
import { existsSync, readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";
import { photoTime } from "../src/meter/exif.js";
import { learn } from "../src/meter/learn.js";
import { combine, dialDigits, hiddenDial } from "../src/meter/value.js";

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
check("hidden dial: from the known reading or the coarser dial", Math.floor(hiddenDial([0, 4.83, 9.08, 0.08], 0, 22.531)) === 5 && Math.floor(hiddenDial([5.48, 0, 9.08, 0.08], 1, null)) === 4 && hiddenDial([0, 4.83, 9.08, 0.08], 0, null) < 1);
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

// JPEG header with an EXIF date like a camera writes it
const exif = (date, zone, le = true) => {
  const b = new DataView(new ArrayBuffer(140));
  const text = (at, s) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  const tag = (at, id, type, size, value) => { b.setUint16(at, id, le); b.setUint16(at + 2, type, le); b.setUint32(at + 4, size, le); b.setUint32(at + 8, value, le); };
  b.setUint32(0, 0xffd8ffe1);
  b.setUint16(4, 134);
  text(6, "Exif");
  const T = 12;
  b.setUint16(T, le ? 0x4949 : 0x4d4d);
  b.setUint16(T + 2, 42, le);
  b.setUint32(T + 4, 8, le);
  b.setUint16(T + 8, 1, le);
  tag(T + 10, 0x8769, 4, 1, 30);
  b.setUint16(T + 30, 2, le);
  tag(T + 32, 0x9003, 2, 20, 60);
  tag(T + 44, 0x9011, 2, 7, 82);
  text(T + 60, date);
  text(T + 82, zone);
  return b.buffer;
};
check("photo time with time zone", ["2026:12:24 12:07:33"].every((d) => [true, false].every((le) => photoTime(exif(d, "+01:00", le))?.toISOString() === "2026-12-24T11:07:33.000Z")));
check("photo time without time zone: that of the device", photoTime(exif("2026:12:24 12:07:33", ""))?.getTime() === new Date(2026, 11, 24, 12, 7, 33).getTime());
check("no photo time: none, empty, cut off", [new ArrayBuffer(0), new ArrayBuffer(50), exif("2026:12:24 12:07:33", "").slice(0, 60), exif("0000:00:00 00:00:00", "")].every((b) => photoTime(b) === null));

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
  const of = (kind) => marks?.filter((m) => m.kind === kind).map((m) => m.digit + (m.sure ? "" : "?")).join("");
  return { ...r, digits: of("digit"), dials: of("dial") };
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
  check(`${id}: hidden dial to be checked`, hidden.ok && hidden.unsure && hidden.dials.startsWith("0?6") && !hidden.dials.slice(2).includes("?") && hidden.digits === "01234", hidden);
  const filled = await read(id, 1234.5678, { cover: 0 }, 1234.531);
  check(`${id}: hidden dial from the known reading`, filled.unsure && Math.abs(filled.value - 1234.5678) < 0.0002, filled);
  // Pointers have play, on the real meter up to a quarter digit
  const play = await read(id, 24.2303, { play: [0.24, 0.07, -0.05, 0] });
  check(`${id}: pointers with play`, play.ok && !play.unsure && Math.abs(play.value - 24.2303) < 0.0002, play);
  const doubt = await read(id, 24.2303, { play: [0.45, 0.3, 0, 0] });
  check(`${id}: pointers that contradict each other are to be checked`, doubt.ok && doubt.unsure && doubt.digits === "00024" && doubt.dials.split("?").length === 5, doubt);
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
  const busy = !!root.querySelector(".busy") && root.querySelector(".form-save").disabled;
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
  card._readPhoto(new File([await photo(412.4567, { cover: 0 })], "a.jpg", { type: "image/jpeg" }), true);
  await until(() => root.querySelector(".photo:not(.busy)"));
  out.hidden = root.querySelector(".formnote.warn").textContent;
  out.marks = root.querySelectorAll("[data-mark]").length;
  root.querySelector(".mark.unsure").dispatchEvent(new MouseEvent("click", { bubbles: true }));
  root.querySelector('[data-digit="4"]').dispatchEvent(new MouseEvent("click", { bubbles: true }));
  out.value = shown();
  card._readPhoto(new Blob(["no picture"]));
  await until(() => !root.querySelector(".busy"));
  out.file = root.querySelector(".formnote.warn").textContent;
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
check("photo: hidden dial, broken file, cancel, close", rest.hidden.includes("bitte prüfen") && rest.marks === 9 && rest.value === "412,457" && rest.file.includes("nicht öffnen") && rest.cancelled && rest.closed, rest);

// Older photos: the water used since then is added
const utc = (ms) => new Date(Date.now() - ms).toISOString().slice(0, 19).replace("T", " ").replaceAll("-", ":");
const header = (ms) => [...new Uint8Array(exif(utc(ms), "+00:00"))].slice(0, 138);
const ages = await page.evaluate(async ([old, fresh, future]) => {
  const bytes = new Uint8Array(await (await photo(412.3567)).arrayBuffer());
  const file = (head, more) => new File([new Uint8Array(head), bytes.slice(2)], "a.jpg", { type: "image/jpeg", ...more });
  const callWS = hass.callWS;
  const id = card._entityId("calculated_water_consumption");
  const now = card._num("calculated_water_consumption");
  const out = {};
  const look = async (name, blob, camera, history, statistics) => {
    const asked = [];
    hass.callWS = async (msg) => {
      if (msg.type.startsWith("history/")) { asked.push("h"); return history ? { [id]: history } : {}; }
      if (msg.type === "recorder/statistics_during_period" && msg.types[0] === "state" && msg.period === "hour") { asked.push("s"); return statistics ? { [id]: statistics } : {}; }
      return callWS(msg);
    };
    const calls = [];
    hass.callService = async (...a) => calls.push(a);
    card._openForm("meteradjust");
    await card._readPhoto(blob, camera);
    const r = { asked: asked.join(""), input: shown(), now: root.querySelector(".now")?.textContent, rows: root.querySelectorAll(".list.plain li").length, warn: root.querySelector(".formnote.warn")?.textContent || "" };
    root.querySelector(".form-save").click();
    await until(() => !card._panel);
    out[name] = { ...r, saved: calls[0]?.[2].value };
  };
  await look("history", file(old), false, [{ s: "unavailable" }, { s: String(now - 52) }, { s: String(now - 10) }]);
  await look("statistics", file(old), false, null, [{ state: now - 40 }]);
  await look("missing", file(old), false);
  await look("fresh", file(fresh), false);
  await look("future", file(future), false);
  await look("camera", new File([bytes], "a.jpg", { type: "image/jpeg" }), true);
  await look("chosen", new File([bytes], "a.jpg", { type: "image/jpeg" }), false);
  hass.callWS = callWS;
  return out;
}, [header(3 * 3600000), header(20000), header(-3600000)]);
check("older photo: use since then from the history", ages.history.asked === "h" && ages.history.input === "412,357" && ages.history.now === "412,409 m³" && ages.history.rows === 2 && ages.history.saved === 412.409 && !ages.history.warn, ages.history);
check("older photo: from the statistics", ages.statistics.asked === "hs" && ages.statistics.saved === 412.397, ages.statistics);
check("older photo: use not known, warning", ages.missing.warn.includes("Verbrauch seit dem Foto unbekannt") && ages.missing.saved === 412.357, ages.missing);
check("fresh photo or camera: nothing to add", [ages.fresh, ages.camera].every((a) => !a.asked && !a.warn && !a.now && a.saved === 412.357), ages);
check("time in the future or missing: warning", ages.future.warn.includes("Verbrauch seit dem Foto unbekannt") && ages.chosen.warn.includes("Aufnahmezeit unbekannt"), ages);

for (const width of [280, 320, 500]) {
  const bad = await page.evaluate(async (width) => {
    document.getElementById("stage").style.width = `${width}px`;
    const out = [];
    const seen = new Set();
    const look = (name) => {
      const panel = root.querySelector(".panel");
      // Window, input and buttons stay where they are once there is a photo
      if (name !== "start") seen.add([".panel", ".field", ".form-save"].map((s) => Math.round(root.querySelector(s).getBoundingClientRect().top)).join());
      panel.scrollTop = 9999;
      const outer = root.querySelector("ha-card").getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      if (box.top < outer.top || box.bottom > outer.bottom || panel.scrollWidth > panel.clientWidth) out.push(name);
      // Save and cancel stay in sight without scrolling
      panel.scrollTop = 0;
      const end = root.querySelector(".form-cancel").getBoundingClientRect();
      if (end.bottom > box.bottom || end.top < box.top) out.push(`${name}: buttons`);
    };
    card._openForm("meteradjust");
    look("start");
    for (const cover of [null, 0]) {
      card._readPhoto(await photo(412.4567, { cover }));
      look("busy");
      await until(() => root.querySelector(".photo:not(.busy)"));
      look(cover === null ? "done" : "hidden");
      if (cover !== null) continue;
      card._chooseMark(1);
      look("keys");
      card._setPhoto({ ...card._photo, chosen: null, time: new Date(Date.now() - 1e7).toISOString(), since: 0.05, unsure: true });
      look("older");
    }
    card._readPhoto(new Blob(["no picture"]));
    await until(() => !root.querySelector(".busy"));
    look("failed");
    if (seen.size !== 1) out.push(`moves: ${[...seen].join(" ")}`);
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
  for (let i = 0; i < 80 && !card.shadowRoot.querySelector(".formnote.warn"); i++) await new Promise((r) => setTimeout(r, 25));
  return card.shadowRoot.querySelector(".formnote.warn").textContent;
});
check("reader not reachable: message", load.includes("could not be loaded"), load);

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
