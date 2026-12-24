/*
 * The windows in which something is entered: the reading of the real water
 * meter and a salt refill. What is typed is kept in this._form and shown
 * results are updated in place, because drawing the window again while typing
 * would lose the cursor.
 */
import { DOMAIN, GREEN } from "../constants.js";
import { esc, isoDay } from "../util.js";
import { CHECK, CROSS, svgIcon } from "../icons.js";

// Usual bag sizes in kg
const BAGS = [10, 25];

export const formMethods = {
  // Number as typed, with comma or point; null if it is not one
  _parseNumber(value) {
    const s = String(value ?? "").replace(/[\s']/g, "");
    const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
    const plain = last < 0 ? s : `${s.slice(0, last).replace(/[.,]/g, "")}.${s.slice(last + 1)}`;
    return /^\d+(\.\d*)?$|^\.\d+$/.test(plain) ? Number(plain) : null;
  },

  // For an input field: decimals of the language, no thousands separators
  _inputNumber(value, digits) {
    return new Intl.NumberFormat(this._locale, { useGrouping: false, maximumFractionDigits: digits }).format(value);
  },

  _openForm(kind) {
    this._hideTip();
    this._dropPhoto();
    // Closing leads back to the window the form was opened from
    const from = this._panel;
    this._form = {};
    this._panel = { kind, from };
    if (kind === "meteradjust") {
      const shown = this._num("water_meter");
      this._panel.shown = shown;
      this._form.meter = shown == null ? "" : this._inputNumber(shown, 3);
    } else {
      const last = this._refills().map((r) => r.kg).filter((kg) => kg != null).pop();
      const other = last != null && !BAGS.includes(last);
      this._panel.day = "today";
      this._panel.amount = other ? "other" : last ?? 25;
      this._form.kg = other ? this._inputNumber(last, 2) : "";
      this._form.date = this._daysAgo(2);
    }
    this._update();
  },

  _formBack() {
    this._dropPhoto();
    this._panel = this._panel?.from || null;
    this._update();
  },

  // While a photo is being read only that is given up, the form stays
  _cancelForm() {
    if (this._photo?.state !== "reading") {
      this._formBack();
      return;
    }
    this._dropPhoto();
    this._setPhoto(null);
  },

  _formButtons() {
    const t = this._t;
    return `<div class="buttons form-end"><button class="round form-cancel" title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${svgIcon(CROSS, "#5b6478")}</button>
      <button class="round form-save" style="background:${GREEN}" title="${esc(t.save)}" aria-label="${esc(t.save)}">${svgIcon(CHECK, "#fff")}</button></div>`;
  },

  // --- water meter ------------------------------------------------------
  _meterForm() {
    const t = this._t;
    const { shown } = this._panel;
    const photo = this._meterType() ? this._photoHead() : "";
    if (photo && this._photo?.state === "reading") return photo;
    const log = this._state("water_meter")?.attributes?.adjustments || [];
    const age = this._photoRows();
    const rows = shown == null && !age ? "" : `<ul class="list plain">${age}${shown == null ? "" : `
        <li><span>${esc(t.meter_shown)}</span><span>${esc(`${this._number(shown, 3)} m³`)}</span></li>
        <li><span>${esc(t.meter_diff)}</span><b class="diff"></b></li>`}</ul>`;
    const old = log.length && !this._photo ? `<div class="subhead">${esc(t.meter_log)}</div><ul class="list">${log.map((a) => {
      const dev = typeof a.deviation_m3 === "number" ? ` <span class="dim">${esc(this._signed(a.deviation_m3, 3))}</span>` : "";
      return `<li><span>${esc(this._formatDate(a.time))}</span><span>${esc(`${this._number(a.entered_m3, 3)} m³`)}${dev}</span></li>`;
    }).join("")}</ul>` : "";
    return `${photo}<div class="field"><input data-form="meter" class="${this._photo?.unsure ? "check" : ""}" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(t.meter_reading)}"><span>m³</span></div>
      ${this._photoNote() || (this._photo ? "" : `<div class="todonote center">${esc(t.meter_help)}</div>`)}
      ${this._photoAgeWarning()}${rows}<div class="ask warn form-warn" hidden>${esc(t.meter_warn)}</div>${this._formButtons()}${old}`;
  },

  // Reading to save: as entered, plus the water used since the photo
  _meterNow() {
    const value = this._parseNumber(this._form.meter);
    const since = this._sincePhoto();
    return value == null || !since ? value : Math.round((value + since) * 1000) / 1000;
  },

  _signed(value, digits) {
    return `${value > 0 ? "+" : ""}${this._number(value, digits)}`;
  },

  // More than a counting error can explain: a typing error or a new meter
  _meterFar(value) {
    const { shown } = this._panel;
    if (shown == null || value == null) return false;
    const last = this._state("water_meter")?.attributes?.adjustments?.[0];
    const now = this._num("calculated_water_consumption");
    const since = now != null && typeof last?.calculated_m3 === "number" ? Math.max(0, now / 1000 - last.calculated_m3) : 0;
    return Math.abs(value - shown) > Math.max(1, since * 0.15);
  },

  // --- salt refill ------------------------------------------------------
  // Refills, oldest first: { time, detected, kg }
  _refills() {
    const times = this._state("salt_warning")?.attributes?.refills;
    return this._dev?.refills || (Array.isArray(times) ? times : []).map((time) => ({ time, detected: true }));
  },

  // The amounts come with card_info; asked again when the times changed
  _checkRefills() {
    const times = this._state("salt_warning")?.attributes?.refills;
    if (!this._dev?.refills || !Array.isArray(times) || Date.now() - this._infoTime < 5000) return;
    if (times.join() !== this._dev.refills.map((r) => r.time).join()) this._loadInfo(true);
  },

  _saltUsed(from, to) {
    let g = 0;
    for (const [day, v] of Object.entries(this._dayMap("salt"))) if (day >= from && (!to || day < to) && typeof v === "number") g += v;
    return g / 1000;
  },

  // Estimated salt in the tank in kg: refilled amounts minus the usage.
  // Starts with the first known amount, what was left before is not known.
  // A refill without an amount makes the estimate unknown again
  _saltStock(refills = this._refills()) {
    let stock = null;
    let day = null;
    for (const r of refills) {
      const next = this._iso(new Date(r.time));
      if (stock != null) stock = Math.max(0, stock - this._saltUsed(day, next));
      stock = r.kg == null ? null : (stock || 0) + r.kg;
      day = next;
    }
    return stock == null ? null : Math.max(0, stock - this._saltUsed(day));
  },

  // "5 months" the given amount lasts at the usage of the last 30 days
  _saltLasts(kg) {
    const avg = this._avg30("salt");
    if (kg == null || !avg) return "";
    const t = this._t;
    const days = Math.round((kg * 1000) / avg);
    if (days === 1) return t.day_1;
    if (days < 14) return t.days_n.replace("{n}", days);
    return days < 60 ? t.weeks_n.replace("{n}", Math.round(days / 7)) : t.months_n.replace("{n}", Math.round(days / 30.4));
  },

  // What the form says: ISO day and amount, null while it is not valid
  _refillEntry() {
    const { day, amount } = this._panel;
    const iso = day === "today" ? this._today : day === "yesterday" ? this._daysAgo(1) : this._form.date;
    const kg = amount === "other" ? this._parseNumber(this._form.kg) : amount;
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(iso || "") && iso <= this._today && kg != null && kg >= 0.1 && kg <= 100;
    return valid ? { iso, kg } : null;
  },

  _refillForm() {
    const t = this._t;
    const { day, amount } = this._panel;
    const chips = (name, list, value) => `<div class="chips" role="group">${list.map(([v, label]) => `<button data-${name}="${v}" class="${v === value ? "on" : ""}" aria-pressed="${v === value}">${esc(label)}</button>`).join("")}</div>`;
    return `<div class="label">${esc(t.refill_when)}</div>
      ${chips("day", [["today", t.today], ["yesterday", t.yesterday], ["date", t.refill_date]], day)}
      ${day === "date" ? `<div class="field small"><input data-form="date" type="date" max="${this._today}" aria-label="${esc(t.refill_when)}"></div>` : ""}
      <div class="label">${esc(t.refill_amount)}</div>
      ${chips("amount", [...BAGS.map((kg) => [kg, `${kg} kg`]), ["other", t.refill_other]], amount)}
      ${amount === "other" ? `<div class="field small"><input data-form="kg" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(t.refill_amount)}"><span>kg</span></div>` : ""}
      <div class="note center"><span>${esc(t.refill_note)}</span><br><span class="lasts"></span></div>
      ${this._formButtons()}`;
  },

  // Stock after the refill in the form
  _refillPreview(entry) {
    const [y, m, d] = entry.iso.split("-").map(Number);
    const time = entry.iso === this._today ? new Date() : new Date(Date.UTC(y, m - 1, d, 11));
    const list = this._refills().map((r) => ({ ...r }));
    // Like the integration: the amount goes to a refill detected by then
    const same = [...list].reverse().find((r) => {
      const day = this._iso(new Date(r.time));
      return r.detected && r.kg == null && day >= isoDay(y, m - 1, d - 1) && day <= isoDay(y, m - 1, d + 3);
    });
    if (same) same.kg = entry.kg;
    else list.push({ time: time.toISOString(), kg: entry.kg });
    return this._saltStock(list.sort((a, b) => new Date(a.time) - new Date(b.time)));
  },

  // --- both -------------------------------------------------------------
  _formValid() {
    if (this._panel.kind === "refill") return !!this._refillEntry();
    const value = this._parseNumber(this._form.meter);
    return value != null && value <= 99999999;
  },

  // Results next to the input, updated while typing
  _syncForm() {
    const root = this.shadowRoot;
    const t = this._t;
    const save = root.querySelector(".form-save");
    if (!save) return;
    save.disabled = !!this._saving || !this._formValid();
    if (this._panel.kind === "refill") {
      const entry = this._refillEntry();
      const lasts = entry ? this._saltLasts(this._refillPreview(entry)) : "";
      root.querySelector(".lasts").textContent = lasts ? t.refill_lasts.replace("{v}", lasts) : "";
      return;
    }
    const value = this._meterNow();
    const now = root.querySelector(".now");
    if (now) now.textContent = value == null ? "–" : `${this._number(value, 3)} m³`;
    const far = this._meterFar(value);
    const input = root.querySelector('[data-form="meter"]');
    input.classList.toggle("far", far);
    root.querySelector(".form-warn").hidden = !far;
    const diff = root.querySelector(".diff");
    if (!diff) return;
    const delta = value == null ? null : value - this._panel.shown;
    const liters = delta != null && Math.abs(delta) < 10 ? ` (${this._number(Math.abs(delta) * 1000, 0)} L)` : "";
    diff.textContent = delta == null ? "–" : `${this._signed(delta, 3)} m³${liters}`;
    diff.classList.toggle("far", far);
  },

  _bindForm() {
    const root = this.shadowRoot;
    root.querySelector(".open-meter")?.addEventListener("click", () => this._openForm("meteradjust"));
    root.querySelector(".open-refill")?.addEventListener("click", () => this._openForm("refill"));
    root.querySelectorAll("[data-remove]").forEach((el) => {
      el.addEventListener("click", () => {
        this._panel = { ...this._panel, removing: el.dataset.remove };
        this._update();
      });
    });
    root.querySelector(".remove-cancel")?.addEventListener("click", () => {
      this._panel = { ...this._panel, removing: null };
      this._update();
    });
    root.querySelector(".remove-yes")?.addEventListener("click", () => this._removeRefill());
    this._bindPhoto();
    root.querySelector(".form-cancel")?.addEventListener("click", () => this._cancelForm());
    const save = root.querySelector(".form-save");
    if (!save) return;
    root.querySelectorAll("[data-form]").forEach((el) => {
      el.value = this._form[el.dataset.form] || "";
      el.addEventListener("input", () => {
        this._form[el.dataset.form] = el.value;
        this._syncForm();
      });
      el.addEventListener("focus", () => el.type === "text" && el.select());
      el.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !save.disabled) save.click();
      });
    });
    for (const name of ["day", "amount"]) {
      root.querySelectorAll(`[data-${name}]`).forEach((el) => {
        el.addEventListener("click", () => {
          const value = el.dataset[name];
          this._panel = { ...this._panel, [name]: BAGS.includes(Number(value)) ? Number(value) : value };
          this._update();
          if (value === "other") root.querySelector('[data-form="kg"]')?.focus();
        });
      });
    }
    save.addEventListener("click", () => this._saveForm());
    this._syncForm();
    // With a photo button the keyboard of a phone would only cover it
    if (this._panel.kind === "meteradjust" && !this._meterType()) root.querySelector('[data-form="meter"]').focus();
  },

  // Runs an action; Home Assistant itself shows an error message. The form
  // stays open then, so nothing has to be typed again
  async _run(action) {
    if (this._saving) return false;
    this._saving = true;
    this._syncForm();
    try {
      await action();
      return true;
    } catch {
      return false;
    } finally {
      this._saving = false;
      this._syncForm();
    }
  },

  async _saveForm() {
    if (!this._formValid()) return;
    const panel = this._panel;
    if (panel.kind === "meteradjust") {
      const value = this._meterNow();
      const done = await this._run(() => this._hass.callService("number", "set_value", { entity_id: this._entityId("water_meter_adjust"), value }));
      if (!done) return;
      this._learnDigits();
      if (this._panel?.kind === panel.kind) this._formBack();
      return;
    }
    const { iso, kg } = this._refillEntry();
    const data = { device_id: this._dev.device_id, amount: kg };
    // Noon of the day; today counts from now
    if (iso !== this._today) data.time = `${iso}T12:00:00`;
    if (!(await this._run(() => this._hass.callService(DOMAIN, "add_salt_refill", data)))) return;
    await this._loadInfo(true);
    if (this._panel?.kind === panel.kind) this._openPanel("refills");
  },

  async _removeRefill() {
    const time = this._panel.removing;
    if (!(await this._run(() => this._hass.callService(DOMAIN, "remove_salt_refill", { device_id: this._dev.device_id, time })))) return;
    await this._loadInfo(true);
    if (this._panel?.kind === "refills") this._panel = { ...this._panel, removing: null };
    this._update();
  },
};
