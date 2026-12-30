// Text from outside must never become HTML: every state, attribute, name,
// time and option gets markup in it, then every window is opened. Nothing of it
// may turn up as an element or run. Same requirements as compare.mjs:
//
//   node build.mjs && node test/escape.mjs
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "url";
import path from "path";

const mock = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "mock.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 460, height: 1000 } });
await page.goto(mock);
await page.waitForFunction(() => document.querySelector("gruenbeck-card")?._stats?.day != null);

const result = await page.evaluate(async () => {
  const card = document.querySelector("gruenbeck-card");
  const root = card.shadowRoot;
  const EVIL = `"'><img class="evil" src="x" onerror="window.ran=1"><b class="evil">`;
  // Every text in a value, also in lists and objects; numbers become text
  const spoil = (v, all) => (Array.isArray(v) ? v.map((x) => spoil(x, all))
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, all)]))
    : typeof v === "string" || (all && typeof v === "number") ? v + EVIL : v);
  const good = structuredClone(hass.states);
  const dev = structuredClone(card._info);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const found = [];
  const seen = new Set();
  let shown = 0;
  const look = (name) => {
    seen.add(name);
    if (root.innerHTML.includes("&lt;img") || root.innerHTML.includes("&lt;b class")) shown++;
    if (root.querySelector(".evil, [onerror]")) found.push(name);
  };
  const open = async (name, start) => {
    try {
      start();
    } catch (error) {
      found.push(`${name}: ${error.message} ${error.stack.split("\n").slice(1, 5).map((l) => l.trim().split(" ")[1]).join(" < ")}`);
    }
    await wait(15);
    look(name);
  };
  const panels = ["regen", "lastregen", "status", "saltstat", "refills", "meterlog", "service:inspection", "service:maintenance", "error",
    ...["day", "days", "month", "year", "total"].map((x) => `chart:water:${x}`), ...["days", "month", "year", "total"].flatMap((x) => [`chart:salt:${x}`, `chart:lime:${x}`]),
    "chart:flow:day", "chart:flow:days"];
  // What is spoiled: only texts, texts and numbers, only attributes, only states
  const ways = {
    texts: (s) => ({ ...s, state: Number.isFinite(Number(s.state)) || ["on", "off"].includes(s.state) ? s.state : s.state + EVIL, attributes: spoil(s.attributes, false) }),
    attributes: (s) => ({ ...s, attributes: spoil(s.attributes, true) }),
    everything: (s) => ({ ...s, state: s.state + EVIL, attributes: spoil(s.attributes, true) }),
  };
  for (const [way, change] of Object.entries(ways)) {
    for (const [id, state] of Object.entries(good)) hass.states[id] = { ...change(state), last_updated: way };
    // An error with a message, that window is empty otherwise
    const error = Object.keys(good).find((id) => id.endsWith("has_error"));
    hass.states[error] = { ...good[error], state: "on", attributes: { message: EVIL, code: EVIL, time: EVIL, error: EVIL } };
    hass.states["sensor.softener_last_error"] = { entity_id: "sensor.softener_last_error", state: EVIL, attributes: { message: EVIL, code: EVIL, time: EVIL, history: [{ message: EVIL, code: EVIL, time: EVIL }] }, last_updated: way };
    card._info = dev.map((d) => ({ ...d, name: EVIL, entities: { ...d.entities, last_error: "sensor.softener_last_error" }, notifications: [EVIL],
      refills: spoil(d.refills, way === "everything") }));
    card._infoTime = Date.now();
    for (const config of [{}, { language: "de", background: EVIL, service_done_days: EVIL }, { language: EVIL }, { meter_type: "pipersberg-5-4", flow_rate_entity: "sensor.softener_last_error", background: "transparent" }]) {
      const name = `${way} ${Object.keys(config)}`;
      card._panel = null;
      await open(`${name}: picture`, () => card.setConfig(config));
      for (const panel of panels) await open(`${name}: ${panel}`, () => card._openPanel(panel));
      for (const kind of ["meteradjust", "refill"]) await open(`${name}: ${kind}`, () => card._openForm(kind));
      card._panel = null;
      await open(`${name}: question`, () => { card._confirm = { key: "buzzer", on: true, label: EVIL }; card._update(); });
      card._confirm = null;
      // The bubbles take their text from the picture
      await open(`${name}: picture again`, () => card._update());
      for (const el of [...root.querySelectorAll("[data-info]")].slice(0, 4)) await open(`${name}: bubble`, () => card._showTip(el, new MouseEvent("click"), el.dataset.info));
      card._hideTip();
    }
    // No softener found
    card._info = [];
    await open(`${way}: message`, () => { card._lastKey = ""; card._update(); });
  }
  await wait(200);
  return { found: [...new Set(found)], windows: seen.size, shown, ran: !!window.ran };
});
await browser.close();
const ok = !result.found.length && !result.ran && result.shown > 50;
console.log(ok ? `ok   ${result.windows} windows, texts stay texts` : `FAIL ${JSON.stringify(result, null, 1)}`);
process.exit(ok ? 0 : 1);
