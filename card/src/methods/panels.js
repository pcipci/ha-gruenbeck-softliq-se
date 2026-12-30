/*
 * The small windows opened by tapping a block: regeneration list,
 * maintenance/inspection with the "done" button, bar charts per period for
 * water, salt and lime (data from the recorder statistics).
 */
import { GREEN, METER_TYPES } from "../constants.js";
import { esc, isoDay, zonedParts, zonedTime } from "../util.js";
import { ARROW, CHECK, CROSS, ICONS, svgIcon } from "../icons.js";
import { meterFace } from "../meter-face.js";

// Fixed heights in px, so nothing moves when the tab or the state changes.
// The chart, the figure or the photo takes the space the rest leaves
const HEIGHTS = { water: 440, salt: 390, lime: 390, flow: 330, photo: 530 };
const row = (name, value) => `<li><span>${esc(name)}</span><span>${esc(value)}</span></li>`;
// A row that opens another window
const linkRow = (name, value, cls) => `<li class="link"><button class="${cls}"><span>${esc(name)}</span><span>${esc(value)}</span><i></i></button></li>`;
const list = (rows) => (rows.length ? `<ul class="list">${rows.join("")}</ul>` : "");

export const panelsMethods = {
  // --- panels -----------------------------------------------------------
  // Own small windows instead of the history dialog where a history graph
  // says little: list of regenerations, maintenance/inspection with a done
  // button, bar charts per period for water, salt and lime
  _openPanel(spec) {
    this._hideTip();
    const [kind, what, period, info] = spec.split(":");
    this._panel = { kind, what, period, info };
    if (kind === "chart") this._loadChart();
    this._update();
  },

  _closePanel() {
    this._dropPhoto();
    this._panel = null;
    this._update();
  },

  _panelDialog() {
    const p = this._panel;
    if (!p) return "";
    const t = this._t;
    let title = "";
    let body = "";
    let more = "";
    let height = 0;
    if (p.kind === "regen") {
      title = `${t.regenerations}: ${this._fmt("mcountreg")}`;
      more = "last_regeneration";
      const history = (this._state("last_regeneration")?.attributes?.history || []).slice().reverse();
      body = history.length
        ? `<ul class="list">${history.map((h) => {
            const parts = [];
            if (h.capacity_percent != null) parts.push(`${this._number(h.capacity_percent, 0)} %`);
            if (h.capacity_liters != null) parts.push(`(${this._liters(h.capacity_liters)})`);
            return `<li><span>${esc(this._formatDate(h.time))}</span><span class="dim">${parts.length ? esc(t.at_capacity.replace("{v}", parts.join(" "))) : ""}</span></li>`;
          }).join("")}</ul>`
        : `<div class="empty">${esc(t.no_history)}</div>`;
    } else if (p.kind === "lastregen") {
      title = t.last_regen_title;
      more = "last_regeneration";
      const history = this._state("last_regeneration")?.attributes?.history || [];
      const h = history.length ? history[history.length - 1] : null;
      if (!h) body = `<div class="empty">${esc(t.no_history)}</div>`;
      else {
        const rows = [`<li><span>${esc(t.regen_time)}</span><span>${esc(this._formatDate(h.time))}</span></li>`];
        const cap = [];
        if (h.capacity_percent != null) cap.push(`${this._number(h.capacity_percent, 0)} %`);
        if (h.capacity_liters != null) cap.push(`(${this._liters(h.capacity_liters)})`);
        if (cap.length) rows.push(`<li><span>${esc(t.regen_capacity)}</span><span>${esc(cap.join(" "))}</span></li>`);
        const steps = Array.isArray(h.steps) ? h.steps : [];
        if (steps.length) {
          const minutes = Math.round((new Date(h.time) - new Date(steps[0].time)) / 60000);
          if (minutes > 0 && minutes < 24 * 60) rows.push(`<li><span>${esc(t.regen_duration)}</span><span>${esc(t.minutes.replace("{n}", minutes))}</span></li>`);
        }
        body = `<ul class="list">${rows.join("")}</ul>`;
        body += steps.length
          ? `<div class="subhead">${esc(t.regen_steps)}</div><ul class="list">${steps.map((st) => `<li><span>${esc(t.phases?.[st.phase] || t.phases?.other || st.phase)}</span><span class="dim">${esc(this._clock(st.time))}</span></li>`).join("")}</ul>`
          : `<div class="empty">${esc(t.regen_steps_missing)}</div>`;
      }
    } else if (p.kind === "status") {
      title = t.status;
      more = "last_poll";
      const offline = this._offline;
      const down = offline || this._on("no_data_change");
      const head = down
        ? `<span class="dot" style="background:#9aa7b3"><svg viewBox="0 0 24 24" width="28" height="28"><path d="${ICONS.cloudOff}" fill="#fff"/></svg></span><span class="big">${esc(offline ? t.no_connection : t.no_change.replace("{date}", this._formatDate(this._state("no_data_change").attributes.since)))}</span>`
        : `<span class="dot" style="background:#5a9e32"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M6 12.5 l4.6 4.6 l8 -9.6" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="big">${esc(t.plant_ok)}</span>`;
      const lines = [];
      lines.push(`<li><span>${esc(t.last_poll)}</span><span>${esc(this._formatDate(this._state("last_poll")?.state))}</span></li>`);
      if (this._entityId("data_last_changed")) lines.push(`<li><span>${esc(t.data_changed)}</span><span>${esc(this._formatDate(this._state("data_last_changed")?.state))}</span></li>`);
      body = `<div class="statushead">${head}</div><ul class="list">${lines.join("")}</ul>`;
      const notes = this._dev?.notifications;
      if (Array.isArray(notes)) {
        body += notes.length
          ? `<div class="navrow on" data-nav="/config/automation/dashboard" tabindex="0" role="link">${esc(t.notify_active.replace("{n}", notes.length))}</div>`
          : `<div class="navrow" data-nav="/config/blueprint/dashboard" tabindex="0" role="link">${esc(t.notify_none)} ›</div>`;
      }
    } else if (p.kind === "saltstat") {
      title = t.salt_usage;
      more = "salt_warning";
      body = this._saltStat();
    } else if (p.kind === "refills") {
      title = t.refills;
      more = "salt_warning";
      const refills = this._refillInfo().reverse();
      // Only what was entered by hand can be removed
      const ask = `<li class="refill"><span>${esc(t.refill_remove_q)}</span><button class="icon remove-cancel" title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${svgIcon(CROSS, "#5b6478", 20)}</button>
        <button class="icon remove-yes" title="${esc(t.yes)}" aria-label="${esc(t.yes)}">${svgIcon(CHECK, "#fff", 20)}</button></li>`;
      const line = (r) => {
        // The question takes the place of the entry
        if (p.removing === r.time) return ask;
        const what = r.amount != null ? `${this._number(r.amount, Number.isInteger(r.amount) ? 0 : 1)} kg` : r.detected ? t.refill_detected : t.refill_entered;
        const own = r.amount != null || !r.detected;
        const cross = own ? `<button class="icon" data-remove="${esc(r.time)}" title="${esc(t.refill_remove)}" aria-label="${esc(t.refill_remove)}">${svgIcon(CROSS, "#8a96a3", 16)}</button>` : "";
        return `<li class="refill"><span>${esc(this._formatDate(r.time))} <span class="dim">· ${esc(what)}</span></span><span class="dim">${esc(t.before_short.replace("{v}", r.kg == null ? "–" : this._kg(r.kg)))}</span>${cross}</li>`;
      };
      const now = this._on("salt_warning") ? `<div class="ask warn">${esc(t.refills_now)}</div>` : "";
      body = now + (refills.length
        ? list(refills.map(line))
        : `<div class="note"><b>${esc(t.refills_none)}</b><br>${esc(t.refills_none_hint)}</div>`) + this._refillButton();
    } else if (p.kind === "meterlog") {
      // As high as the window it was opened from
      title = t.meter_log;
      more = "water_meter";
      height = HEIGHTS.water;
      body = this._meterLog();
    } else if (p.kind === "meteradjust") {
      title = t.meter_adjust;
      if (this._meterType()) height = HEIGHTS.photo;
      body = this._meterForm();
    } else if (p.kind === "refill") {
      title = t.refills;
      body = this._refillForm();
    } else if (p.kind === "service") {
      const kind = p.what;
      title = t[kind];
      more = `next_${kind}`;
      const days = this._num(`${kind}_days_remaining`);
      const left = days == null ? "" : days < 0 ? t.overdue.replace("{n}", -days) : t.days_left.replace("{n}", days);
      const color = days == null ? "" : days < 0 ? "#d32f2f" : days < 30 ? "#ef6c00" : "";
      body = `<ul class="list">
          <li><span>${esc(t.due)}</span><span style="${color ? `color:${color};font-weight:700` : ""}">${esc(this._formatDay(this._state(`next_${kind}`)?.state))}${left ? ` · ${esc(left)}` : ""}</span></li>
          ${this._entityId(`last_${kind}`) ? `<li><span>${esc(t.last_done)}</span><span>${esc(this._formatDay(this._state(`last_${kind}`)?.state))}</span></li>` : ""}
        </ul>`;
      if (this._entityId(`${kind}_done`)) {
        body += p.confirm
          ? `<div class="buttons question"><span>${esc(t.mark_done_q.replace("{name}", kind === "maintenance" && this._entityId("next_inspection") ? `${t.maintenance} + ${t.inspection}` : t[kind]))}</span><button class="round cancel-done" title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${svgIcon(CROSS, "#5b6478")}</button>
             <button class="round yes-done" style="background:${GREEN}" title="${esc(t.yes)}" aria-label="${esc(t.yes)}">${svgIcon(CHECK, "#fff")}</button></div>`
          : this._doneButton(kind, days);
      }
      const ul = (l) => `<ul class="todo">${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
      if (kind === "inspection") {
        body += `<div class="subhead">${esc(t.todo)}</div>${ul(t.todo_inspection)}<div class="todonote">${esc(t.todo_inspection_note)}</div>`;
      } else if (kind === "maintenance") {
        body += `<div class="subhead">${esc(t.todo)}</div>${ul(t.todo_maintenance)}<div class="todonote">${esc(t.todo_maintenance_note)}</div>`;
      }
    } else if (p.kind === "error") {
      title = t.error;
      more = "last_error";
      const { message: msg, code, time } = this._errorInfo();
      body = `<ul class="list">
          ${code ? `<li><span>${esc(t.error_number)}</span><span>${esc(code)}</span></li>` : ""}
          <li><span>${esc(t.error_text)}</span><span class="wrap">${esc(msg || t.error)}</span></li>
          ${time ? `<li><span>${esc(t.error_time)}</span><span>${esc(this._formatDate(time))}</span></li>` : ""}
        </ul>`;
    } else if (p.kind === "chart") {
      const names = { water: t.water, salt: t.salt_usage, lime: t.lime, flow: t.flow_chart };
      title = names[p.what];
      more = p.info || { water: "calculated_water_consumption", salt: "salt_total", lime: "lime_total", flow: "mflow1" }[p.what];
      height = HEIGHTS[p.what];
      const periods = p.what === "flow" ? ["day", "days"] : p.what === "water" ? ["day", "days", "month", "year", "total"] : ["days", "month", "year", "total"];
      const label = { day: t.today, days: t.days, month: t.month, year: t.year, total: t.total };
      body = `<div class="seg">${periods.map((x) => `<button class="period${x === p.period ? " on" : ""}" data-period="${x}">${esc(label[x])}</button>`).join("")}</div>`;
      // The total is one number, a single bar would say nothing: figures instead
      const total = p.period === "total";
      const rows = total ? this._totalRows() : this._chartRows();
      if (p.what !== "water" && p.what !== "flow" && p.data?.range) rows.push(...this._ratioRows(p.data.range, total));
      body += (total ? this._totalHead() : this._chart()) + list(rows);
      if (p.what === "water" && ["days", "month", "year"].includes(p.period)) body += `<div class="todonote">${esc(t.water_source)}</div>`;
    }
    const info = more && this._entityId(more)
      ? `<button class="icon info" title="${esc(t.details)}" aria-label="${esc(t.details)}">${svgIcon(ICONS.info, "#5b6478", 20)}</button>` : "";
    const back = p.kind === "meterlog" && p.from
      ? `<button class="icon back" title="${esc(t.back)}" aria-label="${esc(t.back)}">${svgIcon(ARROW, "#5b6478", 20)}</button>` : "";
    return `<div class="dialog-bg panel-bg"><div class="dialog panel${height ? " fixed" : ""}"${height ? ` style="height:${height}px"` : ""} role="dialog" aria-label="${esc(title)}">
      <div class="head">${back}<span class="title">${esc(title)}</span>${info}<button class="icon close" title="${esc(t.close)}" aria-label="${esc(t.close)}">${svgIcon(CROSS, "#5b6478", 20)}</button></div>
      ${body}
    </div></div>`;
  },

  _bindPanel() {
    const root = this.shadowRoot;
    if (!this._panel) return;
    root.querySelector(".panel-bg")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) this._closePanel();
    });
    root.querySelector(".panel")?.addEventListener("click", (ev) => ev.stopPropagation());
    root.querySelector(".panel .close")?.addEventListener("click", () => this._closePanel());
    root.querySelector(".panel .back")?.addEventListener("click", () => this._formBack());
    root.querySelector(".panel .open-meterlog")?.addEventListener("click", () => {
      this._panel = { kind: "meterlog", from: this._panel };
      this._update();
    });
    root.querySelector(".panel .info")?.addEventListener("click", () => {
      const p = this._panel;
      const key = { regen: "last_regeneration", error: "last_error", service: `next_${p.what}`, chart: p.info || { water: "calculated_water_consumption", salt: "salt_total", lime: "lime_total", flow: "mflow1" }[p.what], saltstat: "salt_warning", lastregen: "last_regeneration", status: "last_poll", refills: "salt_warning", meterlog: "water_meter" }[p.kind];
      this._closePanel();
      this._moreInfo(key);
    });
    root.querySelectorAll(".panel [data-nav]").forEach((el) => {
      el.addEventListener("click", () => {
        this._closePanel();
        history.pushState(null, "", el.dataset.nav);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      });
    });
    root.querySelector(".panel .done")?.addEventListener("click", () => {
      this._panel = { ...this._panel, confirm: true };
      this._update();
    });
    root.querySelector(".panel .cancel-done")?.addEventListener("click", () => {
      this._panel = { ...this._panel, confirm: false };
      this._update();
    });
    root.querySelector(".panel .yes-done")?.addEventListener("click", () => {
      const id = this._entityId(`${this._panel.what}_done`);
      if (id) this._hass.callService("button", "press", { entity_id: id });
      this._closePanel();
    });
    root.querySelectorAll(".panel .period").forEach((el) => {
      el.addEventListener("click", () => {
        this._panel = { ...this._panel, period: el.dataset.period, data: null };
        this._loadChart();
        this._update();
      });
    });
  },

  // Calendar period with its buckets, in the time zone of Home Assistant:
  // start, end, recorder period, bucket starts, their first days and labels
  _chartRange(period) {
    const tz = this._tz;
    const now = zonedParts(new Date(), tz);
    const { y, m } = now;
    const make = (unit, days, end, labels) => ({
      unit,
      buckets: days.map((x) => zonedTime(tz, ...x)),
      end: zonedTime(tz, ...end),
      isoDays: days.map(([yy, mm, dd]) => isoDay(yy, mm, dd)),
      isoEnd: isoDay(...end),
      labels,
    });
    const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
    const name = (opts, x) => new Intl.DateTimeFormat(this._locale, { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(...x)));
    if (period === "day") return make("hour", list(24, (h) => [y, m, now.d, h]), [y, m, now.d + 1], list(24, (h) => (h % 6 === 0 ? String(h) : "")));
    if (period === "days") {
      // Last 14 days up to yesterday; today has its own tab
      const days = list(14, (i) => [y, m, now.d - 14 + i]);
      return make("day", days, [y, m, now.d], days.map((x, i) => (i % 2 === 1 ? name({ weekday: "short" }, x).replace(".", "").slice(0, 2) : "")));
    }
    if (period === "month") {
      const n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return make("day", list(n, (i) => [y, m, i + 1]), [y, m + 1, 1], list(n, (i) => (i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : "")));
    }
    const months = list(12, (i) => [y, i, 1]);
    return make("month", months, [y + 1, 0, 1], months.map((x) => name({ month: "narrow" }, x)));
  },

  // Recorder statistics between two times: list of { start, change, max }
  async _statistics(id, start, end, period, type) {
    const res = await this._hass.callWS({
      type: "recorder/statistics_during_period",
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      statistic_ids: [id],
      period,
      types: [type],
    });
    return (res?.[id] || []).filter((r) => typeof r[type] === "number").map((r) => ({ start: new Date(r.start).getTime(), value: r[type] }));
  },

  // An open chart follows the recorder
  _refreshChart() {
    if (this._panel?.kind === "chart" && this._panel.data && Date.now() - (this._chartTime || 0) > 5 * 60 * 1000) this._loadChart();
  },

  async _loadChart() {
    const p = this._panel;
    if (!p || p.kind !== "chart") return;
    this._chartTime = Date.now();
    const show = (data) => {
      // Only when the same chart is still open
      const now = this._panel;
      if (now?.kind !== "chart" || now.what !== p.what || now.period !== p.period) return;
      this._panel = { ...now, data };
      this._update();
    };
    if (p.period === "total") {
      // Figures instead of bars, salt and lime over all days
      show(p.what === "water" ? { compare: await this._waterCompare() } : { range: { start: "0000", end: "9999" } });
      return;
    }
    if (p.what !== "water" && p.what !== "flow" && this._dev?.days) {
      show(this._dayChart(p.what, p.period));
      return;
    }
    const key = { water: "calculated_water_consumption", salt: "salt_total", lime: "lime_total", flow: "mflow1" }[p.what];
    const id = this._entityId(key) || (p.what === "flow" ? this._entityId("average_flow_rate") : null);
    const range = this._chartRange(p.period);
    const { buckets } = range;
    const type = p.what === "flow" ? "max" : "change";
    let values = null;
    let today = 0;
    if (id) {
      try {
        values = buckets.map(() => null);
        for (const r of await this._statistics(id, buckets[0], range.end, range.unit, type)) {
          const i = buckets.filter((b) => b.getTime() <= r.start).length - 1;
          if (i < 0) continue;
          values[i] = type === "max" ? Math.max(values[i] ?? r.value, r.value) : (values[i] || 0) + r.value;
        }
        if (p.what === "water" && p.period === "year") {
          // Today is part of the current month but not of the average per day
          const n = zonedParts(new Date(), this._tz);
          today = (await this._statistics(id, zonedTime(this._tz, n.y, n.m, n.d), range.end, "hour", type)).reduce((a, r) => a + r.value, 0);
        }
      } catch {
        values = null;
      }
    }
    show({ values, labels: range.labels, buckets: buckets.map((b) => b.getTime()), end: range.end.getTime(), today });
  },

  // Calculated consumption against the daily cloud values over the same
  // days (last 30 days with a cloud value); null if not enough data
  async _waterCompare() {
    const id = this._entityId("calculated_water_consumption");
    const map = this._dayMap("water");
    const today = this._today;
    const days = Object.keys(map).filter((d) => d < today).sort().slice(-30);
    if (!id || days.length < 2) return null;
    try {
      const at = (day, plus) => {
        const [y, m, d] = day.split("-").map(Number);
        return zonedTime(this._tz, y, m - 1, d + plus);
      };
      const list = await this._statistics(id, at(days[0], 0), at(days[days.length - 1], 1), "day", "change");
      const byDay = new Map(list.map((r) => [this._iso(new Date(r.start)), r.value]));
      let cloud = 0;
      let calc = 0;
      let n = 0;
      for (const d of days) {
        const c = byDay.get(d);
        if (typeof c === "number" && typeof map[d] === "number") {
          cloud += map[d];
          calc += c;
          n++;
        }
      }
      return n >= 2 && cloud > 0 ? { n, cloud, calc, pct: ((calc - cloud) / cloud) * 100 } : null;
    } catch {
      return null;
    }
  },

  // The total: the water meter once it was adjusted, drawn if its type is known
  _totalHead() {
    const t = this._t;
    const { what } = this._panel;
    const meter = what === "water" ? this._num("water_meter") : null;
    const type = this._shownMeter();
    const button = what === "water" && this._entityId("water_meter_adjust")
      ? `<div class="buttons"><button class="pill soft open-meter">${esc(t.meter_adjust)}</button></div>` : "";
    const text = meter == null ? this._totalText(what) : `${this._number(meter, 3)} m³`;
    return `<div class="hero">${type ? meterFace(type, meter, `${t.water_meter}: ${text}`, (v) => this._inputNumber(v, 4)) : ""}<div class="bigtotal">${esc(text)}</div>${meter == null || type ? "" : `<div class="dim center">${esc(t.water_meter)}</div>`}${button}</div>`;
  },

  // All adjustments, the newest first: when, the reading entered and how far
  // the card was off, in m³ and in percent of the water used since the one before
  _meterLog() {
    const t = this._t;
    const log = this._state("water_meter")?.attributes?.adjustments || [];
    if (!log.length) return `<div class="empty">${esc(t.no_history)}</div>`;
    const line = (a) => {
      const off = [];
      if (typeof a.deviation_m3 === "number") off.push(`${this._signed(a.deviation_m3, 3)} m³`);
      if (typeof a.deviation_percent === "number") off.push(`${this._signed(a.deviation_percent, 1)} %`);
      return `<li class="two"><div><span>${esc(this._logTime(a.time))}</span><b>${esc(`${this._number(a.entered_m3, 3)} m³`)}</b></div>
        <div class="dim"><span>${esc(off.length ? t.meter_off : t.meter_first)}</span><span>${esc(off.join(" · "))}</span></div></li>`;
    };
    return `<div class="log">${list(log.map(line))}</div><div class="todonote">${esc(t.meter_log_note)}</div>`;
  },

  // With the year once the day alone could be mistaken
  _logTime(time) {
    return Date.now() - new Date(time).getTime() > 300 * 864e5 ? this._formatDay(time) : this._formatDate(time);
  },

  // Type to draw in the total tab
  _shownMeter() {
    return this._panel.what === "water" && this._num("water_meter") != null ? METER_TYPES.find((type) => type.id === this._meterType()) : null;
  },

  _refillButton() {
    return `<div class="buttons"><button class="pill open-refill" style="background:${GREEN}">${svgIcon(CHECK, "#fff", 18)}<span>${esc(this._t.refills)}</span></button></div>`;
  },

  // Figures of the total tab: water meter, calculated and cloud totals with
  // their deviation, average per day. Next to the drawn meter only the two
  // that say how good the reading is
  _totalRows() {
    const t = this._t;
    const { what, data } = this._panel;
    const rows = [];
    const short = !!this._shownMeter();
    if (what === "water") {
      const meter = this._state("water_meter");
      if (this._num("water_meter") != null) {
        if (!short) rows.push(row(t.calc_total, this._totalText("water")));
        const { last_adjustment: at, last_deviation: dev } = meter.attributes || {};
        if (at) rows.push(linkRow(t.meter_adjusted, this._formatDate(at), "open-meterlog"));
        if (!short && typeof dev === "number") rows.push(row(t.meter_deviation, `${this._signed(dev, 3)} m³`));
      }
      // While loading the rows are there already
      const cmp = data ? data.compare : { n: 30 };
      if (cmp) {
        if (!short) {
          rows.push(row(t.compare_calc.replace("{n}", cmp.n), data ? this._liters(cmp.calc) : "…"));
          rows.push(row(t.compare_cloud.replace("{n}", cmp.n), data ? this._liters(cmp.cloud) : "…"));
        }
        rows.push(row(t.deviation_cloud, data ? `${this._signed(cmp.pct, 1)} %` : "…"));
      }
    }
    const avg = short ? null : this._avg30(what);
    if (avg != null) rows.push(row(t.avg_day, what === "water" ? this._liters(avg) : this._kg(avg / 1000)));
    return rows;
  },

  // Bars of salt or lime (kg) for a period; "days" are the last 14 days up
  // to yesterday
  _dayChart(what, period) {
    const map = this._dayMap(what);
    const range = this._chartRange(period);
    const values = range.isoDays.map((from, i) => {
      const to = range.isoDays[i + 1] || range.isoEnd;
      let sum = null;
      for (const [day, v] of Object.entries(map)) if (day >= from && day < to && typeof v === "number") sum = (sum || 0) + v / 1000;
      return sum;
    });
    return { values, labels: range.labels, buckets: range.buckets.map((b) => b.getTime()), end: range.end.getTime(), range: { start: range.isoDays[0], end: range.isoEnd } };
  },

  // Salt and lime per m³ water and salt per kg lime, over the days that have
  // a water value and the value in question; from start up to before end
  // (ISO dates)
  _ratios(start, end) {
    const water = this._dayMap("water");
    const out = {};
    for (const what of ["salt", "lime"]) {
      const map = this._dayMap(what);
      let g = 0;
      let liters = 0;
      for (const [day, v] of Object.entries(map)) {
        if (day < start || day >= end || typeof v !== "number" || typeof water[day] !== "number") continue;
        g += v;
        liters += water[day];
      }
      out[what] = liters > 0 ? (g / liters) * 1000 : null; // g per m³
    }
    out.saltPerLime = out.salt != null && out.lime ? out.salt / out.lime : null;
    return out;
  },

  _ratioRows(range, noTotal = false) {
    const t = this._t;
    const r = this._ratios(range.start, range.end);
    const g = (v) => (v == null ? "–" : `${this._number(v, 0)} g/m³`);
    const what = this._panel.what;
    // Figures without data (e.g. no cloud water values) are left out
    const limePerSalt = r.salt ? r.lime / r.salt : null;
    const rows = what === "salt"
      ? [
          [t.total, !noTotal && this._entityId("salt_total") ? this._fmt("salt_total") : null],
          [t.salt_per_m3, r.salt == null ? null : g(r.salt)],
          [t.salt_per_lime, r.saltPerLime == null ? null : `${this._number(r.saltPerLime, 1)} kg`],
        ]
      : [
          [t.total, !noTotal && this._entityId("lime_total") ? this._fmt("lime_total") : null],
          [t.lime_per_m3, r.lime == null ? null : g(r.lime)],
          [t.lime_per_salt, limePerSalt == null ? null : `${this._number(limePerSalt, 2)} kg`],
        ];
    return rows.filter(([, v]) => v != null).map(([n, v]) => row(n, v));
  },

  // "Done" only shortly before the due date (option service_done_days,
  // default 30) or when overdue
  _doneButton(kind, days) {
    const t = this._t;
    const window = Number(this._config.service_done_days ?? 30);
    const locked = days != null && days > window;
    let label = t.mark_done;
    if (locked) {
      const due = this._state(`next_${kind}`)?.state;
      const from = due && /^\d{4}-\d{2}-\d{2}/.test(due) ? new Date(`${due.slice(0, 10)}T12:00:00`) : null;
      if (from) {
        from.setDate(from.getDate() - window);
        label = t.done_from.replace("{d}", new Intl.DateTimeFormat(this._locale, { day: "2-digit", month: "2-digit" }).format(from));
      }
    }
    return `<div class="buttons question"><button class="pill done" style="background:${GREEN}"${locked ? " disabled" : ""}>${svgIcon(CHECK, locked ? "#5b6478" : "#fff", 18)}<span>${esc(label)}</span></button></div>`;
  },

  // Average per day of the water chart over the completed days; today has
  // only begun and would pull it down. null without a completed day
  _avgPerDay(nums) {
    const { data } = this._panel;
    const { buckets, values, end } = data;
    const n = zonedParts(new Date(), this._tz);
    const until = Math.min(zonedTime(this._tz, n.y, n.m, n.d).getTime(), end);
    const first = values.findIndex((v) => v != null);
    const days = first < 0 ? 0 : Math.round((until - buckets[first]) / 864e5);
    if (days < 1) return null;
    const total = nums.reduce((a, b, i) => (buckets[i] < until ? a + b : a), 0) - (data.today || 0);
    return Math.max(0, total) / days;
  },

  _chartValue(v) {
    const { what } = this._panel;
    return what === "flow" ? `${this._number(v, 1)} L/min` : what === "water" ? this._liters(v) : this._kg(v);
  },

  _chartNumbers() {
    return (this._panel.data?.values || []).map((v) => (typeof v === "number" && v > 0 ? v : 0));
  },

  // Sum and average below the chart
  _chartRows() {
    const t = this._t;
    const { what, period, data } = this._panel;
    if (what === "flow" || (data && !data.values?.some((v) => v != null))) return [];
    const nums = this._chartNumbers();
    const rows = [`<li class="sum"><span>${esc(t.sum)}</span><b>${data ? esc(this._chartValue(nums.reduce((a, b) => a + b, 0))) : "…"}</b></li>`];
    if (what !== "water" || period === "day") return rows;
    const avg = data ? this._avgPerDay(nums) : 0;
    if (avg != null) rows.push(`<li class="sum"><span>${esc(t.avg_per_day)}</span><b>${data ? esc(this._chartValue(avg)) : "…"}</b></li>`);
    return rows;
  },

  // Bars in a drawing that is stretched to the free space, with the texts
  // outside of it so they keep their shape
  _chart() {
    const t = this._t;
    const { data } = this._panel;
    if (!data) return `<div class="chart empty">…</div>`;
    const { values, labels, buckets, end } = data;
    if (!values?.some((v) => v != null)) return `<div class="chart empty">${esc(t.no_data)}</div>`;
    const nums = this._chartNumbers();
    const n = nums.length;
    const step = 300 / n;
    const width = Math.max(2, step * 0.7);
    const max = Math.max(...nums, 0) || 1;
    const now = Date.now();
    const bars = nums.map((v, i) => {
      const h = Math.max((v / max) * 100, values[i] != null ? 0.5 : 0);
      const current = now >= buckets[i] && now < (i === n - 1 ? end ?? Infinity : buckets[i + 1]);
      return `<rect x="${(i * step + (step - width) / 2).toFixed(1)}" y="${(100 - h).toFixed(1)}" width="${width.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" ry="1" fill="${GREEN}" opacity="${current ? 1 : 0.7}"><title>${esc(`${labels[i] || i + 1}: ${values[i] == null ? "–" : this._chartValue(values[i])}`)}</title></rect>`;
    });
    const axis = labels.map((label, i) => (label ? `<span style="left:${(((i + 0.5) / n) * 100).toFixed(1)}%">${esc(label)}</span>` : ""));
    return `<div class="chart"><div class="max">${esc(t.max_flow)} ${esc(this._chartValue(max))}</div><svg viewBox="0 0 300 100" preserveAspectRatio="none">${bars.join("")}</svg><div class="axis">${axis.join("")}</div></div>`;
  },
};
