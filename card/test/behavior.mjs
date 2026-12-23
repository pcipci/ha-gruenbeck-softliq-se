// Checks how the card behaves in situations a picture does not show: no
// connection, a redraw during a tap, midnight, another time zone, keyboard.
// Same requirements as compare.mjs:
//
//   node build.mjs && node test/behavior.mjs
import { chromium } from "playwright";
import { fileURLToPath, pathToFileURL } from "url";
import path from "path";

const mock = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "mock.html")).href;
let failed = 0;
const check = (name, ok, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(got)}`}`);
};
const browser = await chromium.launch();

// time: fixed start time, zone: of the browser, width: of the card
async function open({ time, zone = "Europe/Berlin", width = 440 } = {}) {
  const context = await browser.newContext({ viewport: { width: width + 20, height: 1000 }, timezoneId: zone });
  const page = await context.newPage();
  page.on("pageerror", (error) => check("no script error", false, error.message));
  if (time) await page.clock.install({ time: new Date(time) });
  await page.goto(mock);
  await page.waitForFunction(() => document.querySelector("gruenbeck-card")?._stats?.day != null);
  await page.evaluate((width) => {
    document.getElementById("stage").style.width = `${width}px`;
    const card = document.querySelector("gruenbeck-card");
    let n = 0;
    window.card = card;
    window.root = card.shadowRoot;
    window.hass.config = { time_zone: "Europe/Berlin" };
    // Changes a state like Home Assistant does and hands it to the card
    window.change = (key, state, attributes) => {
      const st = window.hass.states[card._dev.entities[key]];
      if (state != null) st.state = String(state);
      if (attributes) st.attributes = attributes;
      st.last_updated = String(++n);
      card.hass = window.hass;
    };
    window.text = (selector) => [...root.querySelectorAll(selector)].map((el) => el.textContent.trim()).join("|");
    window.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  }, width);
  return page;
}

const tests = [
  async () => {
    const page = await open();
    const r = await page.evaluate(() => {
      for (const s of Object.values(hass.states)) s.state = "unavailable";
      change("mflow1", "unavailable");
      const lamp = text('[data-panel="status"] title');
      const meter = text('[data-panel="chart:water:total"] text');
      const tank = root.querySelectorAll('.resin rect[fill="url(#resin)"]').length;
      card._openPanel("status");
      return { lamp, meter, tank, head: text(".statushead .big") };
    });
    check("no connection: grey lamp, dashes, empty tank", r.lamp === "No connection to the device" && r.head === r.lamp && r.meter.startsWith("–|–") && r.tank === 0, r);
    check("connection back", await page.evaluate(() => { hass.states[card._dev.entities.has_error].state = "off"; change("mflow1", 0); return text('[data-panel="status"] title'); }) === "Device OK");
  },
  async () => {
    const page = await open();
    const at = async (selector) => page.evaluate((s) => { const b = root.querySelector(s).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }, selector);
    await page.mouse.move(...(await at('[data-panel="service:inspection"]')));
    await page.mouse.down();
    await page.evaluate(() => change("mflow1", 3.3));
    await page.mouse.up();
    await page.waitForTimeout(120);
    check("tap survives a new value, value drawn afterwards", await page.evaluate(() => !!root.querySelector(".panel") && text('[data-panel="chart:water:day:mflow1"] text').startsWith("0|0|3|3")));
    const r = await page.evaluate(() => {
      const history = Array.from({ length: 30 }, (_, i) => ({ time: new Date(Date.now() - i * 864e5).toISOString(), capacity_percent: 9 }));
      change("last_regeneration", null, { history });
      card._openPanel("regen");
      const list = root.querySelector(".list");
      list.scrollTop = 200;
      change("mflow1", 4.3);
      const other = root.querySelector(".list").scrollTop;
      change("last_regeneration", null, { history: [...history, { time: new Date().toISOString() }] });
      const same = [root.querySelector(".list").scrollTop, root.querySelectorAll(".list li").length];
      card._closePanel();
      card._showTip(root.querySelector('[data-info="raw_water_hardness"]'));
      change("mflow1", 5.3);
      return { other, same, tip: root.querySelectorAll(".tip").length };
    });
    check("scroll position, list update and tooltip survive", r.other === 200 && r.same[0] === 200 && r.same[1] === 31 && r.tip === 1, r);
  },
  async () => {
    const page = await open();
    const r = await page.evaluate(async () => {
      const real = hass.callWS;
      let starting = true;
      hass.callWS = async (m) => (m.type.endsWith("card_info") && starting ? [] : real(m));
      card._info = null;
      card._infoTime = 0;
      card.hass = hass;
      await wait(20);
      const first = root.textContent;
      starting = false;
      card._infoTime -= 6000;
      card.hass = hass;
      await wait(20);
      const second = !!root.querySelector(".pic svg");
      starting = true;
      await card._loadInfo(true);
      return { first, second, kept: !!root.querySelector(".pic svg") };
    });
    check("asks again soon after an empty answer, keeps a known device", r.first.includes("No Grünbeck") && r.second && r.kept, r);
  },
  async () => {
    const page = await open();
    const r = await page.evaluate(() => {
      const out = [9.96, 12.97, 0.99, 7.5].map((v) => { change("mflow1", v); return text('[data-panel="chart:water:day:mflow1"] text').replace(/\||L\/min/g, ""); });
      let wrong = 0;
      for (let i = 11000; i < 11300; i++) { change("water_meter", i / 10); if (text('[data-panel="chart:water:total"] text').replace(/\||m³/g, "") !== String(i).padStart(6, "0")) wrong++; }
      return { out, wrong };
    });
    check("digits of the meter", r.out.join() === "0100,0130,0010,0075" && r.wrong === 0, r);
  },
  async () => {
    // 2 December 08:00: one completed day; year: 335 completed days
    const page = await open({ time: "2026-12-02T07:00:00Z" });
    const r = await page.evaluate(async () => {
      const real = hass.callWS;
      hass.callWS = async (m) => {
        if (m.type !== "recorder/statistics_during_period" || m.period === "5minute") return real(m);
        const id = m.statistic_ids[0];
        const at = (iso) => new Date(iso).getTime();
        const rows = m.period === "day" ? [[at("2026-11-30T23:00:00Z"), 300], [at("2026-12-01T23:00:00Z"), 40]]
          : m.period === "month" ? [[at("2025-12-31T23:00:00Z"), 100000], [at("2026-11-30T23:00:00Z"), 540]]
          : [[at("2026-12-01T23:00:00Z"), 15], [at("2026-12-02T05:00:00Z"), 25]];
        return { [id]: rows.map(([start, change]) => ({ start, change })) };
      };
      const out = [];
      for (const period of ["month", "year"]) { card._openPanel(`chart:water:${period}`); await Promise.resolve(); for (let i = 0; i < 20; i++) await null; out.push(text(".sum b")); }
      return out;
    });
    check("average per day without today", r[0] === "340 L|300 L" && r[1] === "100.5 m³|300 L", r);
  },
  async () => {
    const page = await open({ time: "2026-12-22T22:58:00Z" });
    await page.evaluate(() => { const real = hass.callWS; hass.callWS = async (m) => (m.type === "recorder/statistic_during_period" ? { change: null } : real(m)); });
    const before = await page.evaluate(() => { card.hass = hass; return card._stats.day; });
    await page.clock.runFor(3 * 60000);
    const r = await page.evaluate(async () => { card.hass = hass; for (let i = 0; i < 20; i++) await null; return [card._stats.day, card._today]; });
    check("midnight: today starts at 0 at once", before === 1234 && r[0] === 0 && r[1] === "2026-12-23", { before, r });
  },
  async () => {
    // Browser in New York, recorder days start at midnight in Berlin
    const page = await open({ time: "2026-12-23T01:00:00Z", zone: "America/New_York" });
    const r = await page.evaluate(async () => {
      const real = hass.callWS;
      const asked = [];
      hass.callWS = async (m) => {
        if (m.type !== "recorder/statistics_during_period" || m.period !== "day") return real(m);
        asked.push(m.start_time, m.end_time);
        const rows = [];
        for (let t = new Date(m.start_time).getTime(); t < new Date(m.end_time).getTime(); t += 864e5) rows.push({ start: t, change: 100 });
        return { [m.statistic_ids[0]]: rows };
      };
      card._openPanel("chart:water:days");
      for (let i = 0; i < 20; i++) await null;
      return { asked, sum: text(".sum b"), today: card._today };
    });
    check("other time zone: days of Home Assistant", r.today === "2026-12-23" && r.asked[0] === "2026-12-08T23:00:00.000Z" && r.asked[1] === "2026-12-22T23:00:00.000Z" && r.sum === "1,400 L|100 L", r);
  },
  async () => {
    // Weeks with a clock change: every day is found exactly once
    for (const time of ["2026-10-28T12:00:00Z", "2026-04-01T12:00:00Z"]) {
      const page = await open({ time });
      const r = await page.evaluate(() => { const x = card._chartRange("days"); return { hours: x.buckets.map((b) => new Intl.DateTimeFormat("de", { hour: "2-digit", timeZone: "Europe/Berlin", hourCycle: "h23" }).format(b)), days: new Set(x.isoDays).size, same: x.buckets.every((b, i) => card._iso(b) === x.isoDays[i]) }; });
      check(`clock change ${time.slice(0, 7)}`, r.days === 14 && r.same && r.hours.every((h) => h.startsWith("00")), r);
    }
  },
  async () => {
    const page = await open();
    const r = await page.evaluate(() => {
      const ids = card._dev.entities;
      ids.last_error = "sensor.softener_last_error";
      hass.states[ids.last_error] = { state: "", attributes: {}, last_changed: new Date().toISOString() };
      const info = (message, errors) => { change("last_error", message, { errors }); return card._errorInfo(); };
      const real = info("Fehler 12: Motor Steuerventil", [{ date: "2026-11-01T10:00:00", isResolved: false }, { date: "2026-11-05T10:00:00", isResolved: true }]);
      change("has_error", "on");
      card._openPanel("error");
      return { real, panel: text(".list li"), codes: ["E12", "Störung 42", "Salz nachfüllen in 5 Tagen", "Netzausfall > 5 min"].map((m) => info(m, []).code), field: info("Text", [{ errorCode: 77 }]).code };
    });
    check("error number and time", r.real.code === "12" && r.real.time.startsWith("2026-11-01") && r.panel.includes("11/01") && r.codes.join() === "E12,42,," && r.field === "77", r);
  },
  async () => {
    const page = await open();
    const r = await page.evaluate(() => {
      const calls = [];
      hass.callService = async (...a) => calls.push(a.slice(0, 2).join("."));
      card._toggle("buzzer", "Buzzer");
      change("buzzer", "off"); // switched elsewhere while the question is open
      root.querySelector(".dialog .yes").click();
      delete card._dev.entities.led_brightness;
      change("mflow1", 1);
      return { calls, led: root.querySelector(".led").matches("[data-more], .tap") };
    });
    check("switches to the state asked for; no dead tap on the LED strip", r.calls.join() === "switch.turn_off" && !r.led, r);
  },
  async () => {
    const page = await open();
    await page.evaluate(() => root.querySelector('[data-panel="service:inspection"]').focus());
    await page.keyboard.press("Enter");
    const opened = await page.evaluate(() => [!!root.querySelector(".panel"), root.activeElement?.className]);
    await page.evaluate(() => change("mflow1", 2));
    await page.keyboard.press("Escape");
    const closed = await page.evaluate(() => [!!root.querySelector(".panel"), root.activeElement?.dataset?.panel]);
    check("keyboard: Enter opens, Escape closes, focus returns", opened[0] && opened[1].includes("close") && !closed[0] && closed[1] === "service:inspection", { opened, closed });
  },
  async () => {
    for (const width of [280, 320, 360, 500]) {
      const page = await open({ width });
      const bad = await page.evaluate(async () => {
        card.setConfig({ language: "de" });
        const out = [];
        const panels = new Set([...root.querySelectorAll("[data-panel]")].map((el) => el.dataset.panel));
        for (const p of panels) {
          card._openPanel(p);
          await wait(20);
          const outer = root.querySelector("ha-card").getBoundingClientRect();
          const panel = root.querySelector(".panel");
          panel.scrollTop = 9999;
          const close = root.querySelector(".close").getBoundingClientRect();
          const box = panel.getBoundingClientRect();
          if (box.top < outer.top || box.bottom > outer.bottom || close.top < box.top || panel.scrollWidth > panel.clientWidth) out.push(p);
          card._closePanel();
        }
        return out;
      });
      check(`windows fit at ${width} px, close button stays`, bad.length === 0, bad);
    }
  },
];
for (const test of tests) await test();
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
