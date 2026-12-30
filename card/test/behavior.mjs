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
    // Water meter: typing, warning, saving, error
    const page = await open();
    const r = await page.evaluate(async () => {
      const calls = [];
      let fail = true;
      hass.callService = async (...a) => { calls.push(a); if (fail) throw new Error("no"); };
      card.setConfig({ language: "de" });
      card._openPanel("chart:water:total");
      await wait(20);
      root.querySelector(".open-meter").click();
      const input = () => root.querySelector('[data-form="meter"]');
      const type = (v) => { input().value = v; input().dispatchEvent(new Event("input", { bubbles: true })); };
      const out = { start: input().value, focus: root.activeElement === input() };
      type("412,45");
      change("mflow1", 6); // a new value must not touch the input
      out.diff = [input().value, text(".diff"), !root.querySelector(".formnote.warn"), root.querySelector(".form-save").disabled];
      type("12,450");
      out.far = [text(".diff"), !root.querySelector(".formnote.warn"), root.querySelector(".form-save").disabled];
      type("12x");
      out.bad = root.querySelector(".form-save").disabled;
      out.log = root.querySelectorAll(".subhead + .list li").length;
      type("412,45");
      root.querySelector(".form-save").click();
      await wait(20);
      out.kept = input()?.value;
      fail = false;
      root.querySelector(".form-save").click();
      await wait(20);
      out.call = JSON.stringify(calls[1]);
      out.back = text(".seg .on");
      out.numbers = ["1.234,5", "1,234.5", "22.547", "", ",", "-3"].map((v) => card._parseNumber(v));
      return out;
    });
    check("water meter: input, difference, warning", r.start === "412,388" && r.focus && r.diff.join() === "412,45,+0,062 m³ (62 L),true,false" && r.far.join() === "-399,938 m³,false,false" && r.bad && r.log === 2, r);
    check("water meter: stays open on an error, saves, goes back", r.kept === "412,45" && r.call === '["number","set_value",{"entity_id":"number.softener_water_meter_adjust","value":412.45}]' && r.back === "Gesamt", r);
    check("numbers as typed", JSON.stringify(r.numbers) === "[1234.5,1234.5,22.547,null,null,null]", r.numbers);
  },
  async () => {
    // Salt refill at noon in Berlin
    const page = await open({ time: "2026-11-06T11:00:00Z" });
    const settle = "for (let i = 0; i < 30; i++) await null;";
    const r = await page.evaluate(async (settle) => {
      const calls = [];
      const refills = card._dev.refills;
      hass.callService = async (domain, name, data) => {
        calls.push([name, data]);
        if (name === "add_salt_refill") refills.push({ time: data.time || new Date().toISOString(), kg: data.amount });
        else refills.pop();
      };
      const pause = new Function(`return (async () => { ${settle} })()`);
      const out = { stock: card._saltStock(), used: card._saltUsed(card._iso(new Date(refills[2].time))) };
      card._openPanel("saltstat");
      out.left = text(".saltlist li").split("|")[0];
      root.querySelector(".open-refill").click();
      out.preset = text(".chips .on");
      out.lasts = text(".lasts");
      root.querySelector('[data-day="yesterday"]').click();
      root.querySelector('[data-amount="other"]').click();
      out.empty = root.querySelector(".form-save").disabled;
      const kg = root.querySelector('[data-form="kg"]');
      kg.value = "7.5";
      kg.dispatchEvent(new Event("input"));
      root.querySelector('[data-day="date"]').click();
      out.typed = root.querySelector('[data-form="kg"]').value;
      const date = root.querySelector('[data-form="date"]');
      date.value = "2026-11-07";
      date.dispatchEvent(new Event("input"));
      out.future = root.querySelector(".form-save").disabled;
      date.value = "2026-11-03";
      date.dispatchEvent(new Event("input"));
      root.querySelector(".form-save").click();
      await pause();
      out.list = [root.querySelectorAll(".refill").length, text(".refill").split("|")[0], root.querySelectorAll("[data-remove]").length];
      root.querySelector("[data-remove]").click();
      out.ask = !!root.querySelector(".remove-yes");
      root.querySelector(".remove-yes").click();
      await pause();
      out.after = root.querySelectorAll(".refill").length;
      out.calls = calls;
      // Without an amount the estimate is unknown, never below zero
      out.unknown = card._saltStock([{ time: "2026-10-01T10:00:00Z", kg: 25 }, { time: "2026-10-20T10:00:00Z" }]);
      out.zero = card._saltStock([{ time: "2026-03-01T10:00:00Z", kg: 1 }]);
      return out;
    }, settle);
    check("salt: estimate of what is left", Math.abs(r.stock - (25 - r.used)) < 1e-9 && r.left.startsWith("Left (estimate)") && r.unknown === null && r.zero === 0, r);
    check("salt: form with day and amount", r.preset === "Today|25 kg" && /months\.$/.test(r.lasts) && r.empty && r.typed === "7.5" && r.future && JSON.stringify(r.calls[0]) === '["add_salt_refill",{"device_id":"device1","amount":7.5,"time":"2026-11-03T12:00:00"}]', r);
    check("salt: list and removing", r.list[0] === 4 && r.list[1].includes("7.5 kg") && r.list[2] === 2 && r.ask && r.calls[1][0] === "remove_salt_refill" && r.after === 3, r);
  },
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
    // Nothing may move when a tab, a question or a choice changes
    const page = await open({ width: 350 });
    const r = await page.evaluate(async () => {
      card.setConfig({ language: "de", meter_type: "pipersberg-5-4" });
      const size = () => { const b = root.querySelector(".panel").getBoundingClientRect(); return `${Math.round(b.top)}/${Math.round(b.height)}`; };
      const out = {};
      for (const what of ["water", "salt", "lime"]) {
        card._openPanel(`chart:${what}:days`);
        const seen = new Set();
        for (let i = 0; i < root.querySelectorAll(".period").length; i++) { root.querySelectorAll(".period")[i].click(); seen.add(size()); await wait(30); seen.add(size()); }
        out[what] = seen.size;
      }
      const same = (name, open, ...selectors) => {
        open();
        const seen = new Set([size()]);
        for (const s of selectors) { root.querySelector(s).click(); seen.add(size()); }
        out[name] = seen.size;
      };
      same("inspection", () => card._openPanel("service:inspection"), ".done", ".cancel-done");
      same("remove", () => card._openPanel("refills"), "[data-remove]", ".remove-cancel");
      same("refill", () => card._openForm("refill"), '[data-day="yesterday"]', '[data-day="date"]', '[data-amount="other"]', '[data-amount="10"]');
      card._openPanel("chart:water:total");
      same("log", () => card._openPanel("chart:water:total"), ".open-meterlog", ".back");
      root.querySelector(".open-meterlog").click();
      out.entries = [...root.querySelectorAll(".log li")].map((l) => l.textContent.replace(/\s+/g, " ").trim().slice(-60)).join("|");
      root.querySelector(".back").click();
      out.again = text(".seg .on");
      out.face = [root.querySelectorAll(".face text").length, text(".bigtotal")];
      return out;
    });
    check("windows keep place and size", Object.entries(r).every(([k, v]) => ["face", "entries", "again"].includes(k) || v === 1), r);
    check("all adjustments with m³ and percent, and back", r.entries.includes("409,100 m³") && r.entries.includes("+0,025 m³ · +0,4 %") && r.entries.includes("Erster Abgleich") && r.again === "Gesamt", r);
    check("total tab draws the chosen meter", r.face[0] === 10 && r.face[1] === "412,388 m³", r.face);
  },
  async () => {
    for (const width of [280, 320, 360, 500]) {
      const page = await open({ width });
      const bad = await page.evaluate(async () => {
        const out = [];
        for (const meter_type of ["", "pipersberg-5-4"]) {
          card.setConfig({ language: "de", meter_type });
          const panels = new Set([...root.querySelectorAll("[data-panel]")].map((el) => el.dataset.panel));
          for (const p of [...panels, "meterlog", "form:meteradjust", "form:refill"]) {
            if (p.startsWith("form:")) card._openForm(p.slice(5));
            else card._openPanel(p);
            await wait(20);
            const outer = root.querySelector("ha-card").getBoundingClientRect();
            const panel = root.querySelector(".panel");
            panel.scrollTop = 9999;
            const close = root.querySelector(".close").getBoundingClientRect();
            const box = panel.getBoundingClientRect();
            if (box.top < outer.top || box.bottom > outer.bottom || close.top < box.top || panel.scrollWidth > panel.clientWidth) out.push(p);
            card._closePanel();
          }
        }
        return out;
      });
      check(`windows fit at ${width} px, close button stays`, bad.length === 0, bad);
    }
  },
  // A flow sensor of another integration instead of the cloud
  async () => {
    const page = await open();
    const r = await page.evaluate(() => {
      const own = card._dev.entities.mflow1;
      let n = 0;
      const put = (state, unit) => {
        hass.states["sensor.other_flow"] = { state, attributes: { unit_of_measurement: unit }, last_updated: `o${++n}` };
        card.hass = window.hass;
      };
      const shown = () => `${text('[data-panel="chart:water:day:mflow1"] title')}${root.querySelector(".chevron") ? " moving" : ""}`;
      change("mflow1", 0);
      card.setConfig({ type: "custom:gruenbeck-card", flow_rate_entity: "sensor.other_flow" });
      const out = { missing: shown() };
      for (const [state, unit] of [["12.4", "L/min"], ["0.744", "m³/h"], ["744", "L/h"], ["12.4", undefined], ["0.04", "L/min"], ["12.4", "°C"], ["unavailable", "L/min"]]) {
        put(state, unit);
        out[`${state} ${unit}`] = shown();
      }
      out.fallbackId = card._entityId("mflow1") === own;
      put("5", "L/min");
      out.id = card._entityId("mflow1");
      const chevron = () => root.querySelector(".chevron").getAnimations()[0];
      const before = chevron();
      put("5.1", "L/min");
      out.goesOn = chevron() !== before && chevron().startTime === 0;
      for (const key of ["has_error", "mresidcap1", "mrescapa1", "mflow1", "raw_water_hardness"]) change(key, "unavailable");
      out.offline = card._offline && shown();
      return out;
    });
    const on = "Flow: 12.4 L/min moving";
    const off = "Flow: 0.0 L/min";
    check("other flow sensor: value and units", r["12.4 L/min"] === on && r["0.744 m³/h"] === on && r["744 L/h"] === on && r["12.4 undefined"] === on, r);
    check("other flow sensor: details open that sensor", r.id === "sensor.other_flow", r);
    check("other flow sensor: missing, unavailable or another kind of value shows the softener", r.missing === off && r["12.4 °C"] === off && r["unavailable L/min"] === off && r.fallbackId, r);
    check("less than a tenth does not move", r["0.04 L/min"] === off, r);
    check("animation goes on over a new value", r.goesOn, r);
    check("no connection is still seen, the other sensor still shown", r.offline === "Flow: 5.1 L/min moving", r);
  },
];
for (const test of tests) await test();
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
