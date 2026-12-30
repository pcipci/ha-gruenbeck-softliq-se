/*
 * Data side of the card: finds the device and its entities (via the websocket
 * command gruenbeck_cloud_se/card_info), reads states and formats numbers, dates
 * and durations in the card or profile language, loads the period statistics.
 * No drawing here.
 */
import { DOMAIN, FLOW_UNITS } from "../constants.js";
import { TEXT } from "../i18n/index.js";
import { isoDay, zonedParts } from "../util.js";

export const dataMethods = {
  get _t() {
    const lang = (this._config.language || this._hass?.language || "en").slice(0, 2);
    return TEXT[lang] || TEXT.en;
  },

  // --- data -------------------------------------------------------------
  async _loadInfo(force = false) {
    if (!this._hass || this._loading) return;
    // Without a complete answer (the integration may still be starting) ask
    // again soon: after 5 s, later every minute
    const wait = this._infoTries ? Math.min(60, 5 * this._infoTries) * 1000 : 15 * 60 * 1000;
    if (!force && this._info && Date.now() - this._infoTime < wait) return;
    this._loading = true;
    try {
      const info = await this._hass.callWS({ type: `${DOMAIN}/card_info` });
      this._infoTries = info?.length ? 0 : (this._infoTries || 0) + 1;
      // Empty while the integration reloads: keep what is known
      if (info?.length || !this._info?.length) this._info = info || [];
    } catch {
      this._infoTries = (this._infoTries || 0) + 1;
      // Fall back to the entity registry entries the frontend already has
      if (!this._info?.length) this._info = this._infoFromRegistry();
    }
    this._infoTime = Date.now();
    this._loading = false;
    this._lastKey = "";
    this._update();
  },

  _infoFromRegistry() {
    const hass = this._hass;
    const devices = {};
    for (const entry of Object.values(hass.entities || {})) {
      if (entry.platform !== DOMAIN || !entry.translation_key) continue;
      const device = hass.devices?.[entry.device_id];
      const root = device?.via_device_id || entry.device_id;
      if (!root) continue;
      const main = hass.devices?.[root];
      devices[root] ??= { device_id: root, name: main?.name_by_user || main?.name || "Grünbeck", entities: {}, salt: null, lime: null };
      devices[root].entities[entry.translation_key] = entry.entity_id;
    }
    return Object.values(devices);
  },

  _device() {
    const list = this._info || [];
    const wanted = this._config.device;
    if (wanted) {
      // A sub device (e.g. "Grünbeck Einstellungen") points to its softener
      const parent = this._hass.devices?.[wanted]?.via_device_id;
      return list.find((d) => d.device_id === wanted || d.device_id === parent || d.name === wanted) || null;
    }
    return list.length === 1 ? list[0] : null;
  },

  _entityId(key) {
    if (key === "mflow1") return this._flowSource().id;
    return this._foundId(key);
  },

  _foundId(key) {
    return this._config.entities?.[key] || this._dev?.entities?.[key];
  },

  _state(key) {
    const id = this._entityId(key);
    return id ? this._hass.states[id] : undefined;
  },

  _num(key) {
    const value = parseFloat(this._state(key)?.state);
    return Number.isFinite(value) ? value : null;
  },

  _on(key) {
    return this._state(key)?.state === "on";
  },

  // The flow in L/min and the sensor it comes from: the one chosen in the
  // options (e.g. of a leakage protection, faster than the cloud), as long as
  // it has a value, otherwise the one of the softener
  _flowSource() {
    const own = this._foundId("mflow1");
    let result = null;
    for (const id of [this._config.flow_rate_entity, own]) {
      if (!id) continue;
      const st = this._hass.states[id];
      const factor = FLOW_UNITS[st?.attributes.unit_of_measurement || "L/min"];
      const value = parseFloat(st?.state) * factor;
      // Full tenths, like the counter: it turns only when it shows a flow
      if (Number.isFinite(value)) return { id, value: Math.round(value * 10) / 10 };
      result = { id, value: null };
    }
    return result || { id: undefined, value: null };
  },

  // No connection: none of the values of the device is available
  get _offline() {
    const ids = ["has_error", "mresidcap1", "mrescapa1", "mflow1", "raw_water_hardness"].map((key) => this._foundId(key)).filter(Boolean);
    return ids.length > 0 && ids.every((id) => (this._hass.states[id]?.state ?? "unavailable") === "unavailable");
  },

  // All numbers and dates use one locale: the card language if set,
  // otherwise the language of the Home Assistant profile
  get _locale() {
    const wanted = this._config.language || this._hass.locale?.language || this._hass.language || "en";
    // A wrong option in YAML must not stop the card
    try {
      return Intl.getCanonicalLocales(wanted)[0];
    } catch {
      return "en";
    }
  },

  // Values are formatted by the card itself, with fixed decimals per unit,
  // so every row looks the same regardless of the entity's precision
  _fmt(key) {
    const st = this._state(key);
    if (!st || st.state === "unavailable" || st.state === "unknown") return "–";
    const unit = st.attributes.unit_of_measurement;
    const value = Number(st.state);
    if (st.state === "" || !Number.isFinite(value)) {
      const phase = this._t.phases?.[st.state];
      if (phase) return phase;
      return this._hass.formatEntityState && !this._config.language ? this._hass.formatEntityState(st) : st.state;
    }
    switch (unit) {
      case "L":
        return this._liters(value);
      case "m³":
        return `${this._number(value, 2)} m³`;
      case "g":
        return this._kg(value / 1000);
      case "kg":
        return this._kg(value);
      case "L/min":
        return `${this._number(value, 1)} L/min`;
      case "%":
        return `${this._number(value, 0)} %`;
      case "°dH":
        return `${this._number(value, 0)} °dH`;
      case undefined:
      case null:
      case "":
        return this._number(value, Number.isInteger(value) ? 0 : 2);
      default:
        return `${this._number(value, Number.isInteger(value) ? 0 : 2)} ${unit}`;
    }
  },

  _number(value, digits) {
    return new Intl.NumberFormat(this._locale, {
      maximumFractionDigits: digits,
      minimumFractionDigits: digits,
    }).format(value);
  },

  _liters(value) {
    if (value == null) return "–";
    if (Math.abs(value) >= 100000) return `${this._number(value / 1000, 1)} m³`;
    return `${this._number(value, 0)} L`;
  },

  _kg(value) {
    if (value == null) return "–";
    return `${this._number(value, 2)} kg`;
  },

  _formatDate(value) {
    const t = value ? new Date(value) : null;
    if (!t || Number.isNaN(t.getTime())) return "–";
    const tz = this._hass.config?.time_zone;
    const lang = this._locale;
    const opts = { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: tz };
    // 24 h unless the profile asks for 12 h and no card language is set
    const timeFormat = this._config.language ? "language" : this._hass.locale?.time_format;
    if (timeFormat === "12") opts.hour12 = true;
    else if (timeFormat === "24" || lang.startsWith("de")) opts.hourCycle = "h23";
    try {
      return new Intl.DateTimeFormat(lang, opts).format(t).replace(",", "");
    } catch {
      delete opts.timeZone;
      return new Intl.DateTimeFormat(lang, opts).format(t).replace(",", "");
    }
  },

  // Water usage per calendar period from the long term statistics of the
  // calculated water consumption (total increasing, includes today)
  async _loadStats() {
    const id = this._entityId("calculated_water_consumption");
    if (!id || this._statsLoading) return;
    // Reload every 10 minutes, or sooner once the sensor changed and the
    // recorder had time (5 min) to compile it
    const age = Date.now() - this._statsTime;
    const changed = this._hass.states[id]?.state !== this._statsCur;
    // and at once when a new day begins
    const today = this._today;
    if (this._statsFor === id && this._statsDay === today && age < 10 * 60 * 1000 && !(changed && age > 5 * 60 * 1000)) return;
    this._statsLoading = true;
    const stats = { day: null };
    let failed = false;
    try {
      const res = await this._hass.callWS({
        type: "recorder/statistic_during_period",
        statistic_id: id,
        calendar: { period: "day" },
        types: ["change"],
      });
      if (typeof res?.change === "number") stats.day = res.change;
    } catch {
      failed = true;
    }
    // Sensor state at the last compiled statistic: what the sensor counted
    // since then is added live to every period
    try {
      const res = await this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
        statistic_ids: [id],
        period: "5minute",
        types: ["state"],
      });
      const list = res?.[id] || [];
      this._statsState = list.length ? list[list.length - 1].state : null;
    } catch {
      this._statsState = null;
    }
    // Just after midnight there is no statistic of the new day yet
    if (stats.day == null && !failed && this._statsState != null) stats.day = 0;
    this._statsDay = today;
    this._statsCur = this._hass.states[id]?.state;
    this._stats = stats;
    this._statsFor = id;
    this._statsTime = Date.now();
    this._statsLoading = false;
    this._lastKey = "";
    this._update();
  },

  // Override entity (e.g. own utility meter) wins over the computed value
  _period(key, computed, format) {
    if (this._config.entities?.[key]) return this._fmt(key);
    return format(computed);
  },

  // "heute 02:00", "gestern 02:14", "morgen 02:00", otherwise "28.10. 02:14"
  _relDate(value) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return "–";
    const tz = this._hass.config?.time_zone;
    const dayKey = (x) => {
      try {
        return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(x);
      } catch {
        return new Intl.DateTimeFormat("en-CA").format(x);
      }
    };
    const now = new Date();
    const names = {
      [dayKey(now)]: this._t.today_short,
      [dayKey(new Date(now.getTime() - 86400000))]: this._t.yesterday_short,
      [dayKey(new Date(now.getTime() + 86400000))]: this._t.tomorrow_short,
    };
    const name = names[dayKey(d)];
    if (!name) return this._formatDate(value);
    return `${name} ${this._formatTime(d)}`;
  },

  _formatTime(d) {
    const opts = { hour: "2-digit", minute: "2-digit", timeZone: this._hass.config?.time_zone };
    const timeFormat = this._config.language ? "language" : this._hass.locale?.time_format;
    if (timeFormat === "12") opts.hour12 = true;
    else if (timeFormat === "24" || this._locale.startsWith("de")) opts.hourCycle = "h23";
    try {
      return new Intl.DateTimeFormat(this._locale, opts).format(d);
    } catch {
      delete opts.timeZone;
      return new Intl.DateTimeFormat(this._locale, opts).format(d);
    }
  },

  // Date only values (YYYY-MM-DD), shown with year
  _formatDay(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return "–";
    const d = new Date(`${value.slice(0, 10)}T12:00:00Z`);
    return new Intl.DateTimeFormat(this._locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);
  },

  // Daily values the integration remembers, by ISO date. The recorder books
  // salt and lime on the day the cloud delivers them (a day late), these are
  // on the right day
  _dayMap(what) {
    return this._dev?.days?.[what] || {};
  },

  // Days are always those of Home Assistant, also on a device that is set to
  // another time zone
  get _tz() {
    return this._hass.config?.time_zone;
  },

  _iso(date) {
    const p = zonedParts(date, this._tz);
    return isoDay(p.y, p.m, p.d);
  },

  get _today() {
    return this._iso(new Date());
  },

  // ISO date a number of days before today
  _daysAgo(n) {
    const p = zonedParts(new Date(), this._tz);
    return isoDay(p.y, p.m, p.d - n);
  },

  // Total of water, salt or lime for the total tab
  _totalText(what) {
    const key = { water: "calculated_water_consumption", salt: "salt_total", lime: "lime_total" }[what];
    return this._entityId(key) ? this._fmt(key) : "–";
  },

  // Short clock time
  _clock(value) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return "–";
    try {
      return new Intl.DateTimeFormat(this._locale, { hour: "2-digit", minute: "2-digit", timeZone: this._hass.config?.time_zone }).format(d);
    } catch {
      return new Intl.DateTimeFormat(this._locale, { hour: "2-digit", minute: "2-digit" }).format(d);
    }
  },

  // Average per day over the last 30 days that have a value (the cloud
  // history may be shorter); null without any
  _avg30(what) {
    const map = this._dayMap(what);
    let sum = 0;
    let n = 0;
    for (let k = 1; k <= 30; k++) {
      const v = map[this._daysAgo(k)];
      if (typeof v === "number") {
        sum += v;
        n++;
      }
    }
    return n ? sum / n : null;
  },

  // Salt or lime per m³ water over the last 30 days, in g/m³
  _ratio30(what) {
    const r = this._ratios(this._daysAgo(30), this._today);
    return r[what] == null ? "–" : `${this._number(r[what], 0)} g/m³`;
  },

  // Newest open error: message, number and time as the cloud reports them.
  // The number is only taken from the text where it is clearly one
  _errorInfo() {
    const st = this._state("last_error");
    const message = st && !["unknown", "unavailable", "OK"].includes(st.state) ? st.state : "";
    const open = (Array.isArray(st?.attributes?.errors) ? st.attributes.errors : []).filter((e) => e && !e.isResolved);
    const newest = open.reduce((a, b) => (a && (a.date || "") >= (b.date || "") ? a : b), null);
    const inText = message.match(/^\s*([A-Z]{0,2}\d{1,4})\s*(?:$|[:,])|\b(E\d{1,4})\b|(?:fehler|störung|error|fault|code)\W{0,3}(?:nr\.?|no\.?|code)?\W{0,3}(\d{1,4})\b/i);
    const code = newest?.errorCode ? String(newest.errorCode) : inText ? inText[1] || inText[2] || inText[3] : "";
    return { message, code, time: newest?.date || null };
  },
};
