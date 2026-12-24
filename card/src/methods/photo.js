/*
 * Reading the water meter from a photo, part of the window "Adjust water
 * meter". Shown only if a meter type is chosen in the options. The reader
 * (src/meter/, a file of its own) and the description of the meter are loaded
 * when the first photo is taken. The photo stays in the browser.
 *
 * Tapping a digit or dial in the picture corrects it. Corrected digits are
 * kept as examples for the next photo, in the user data of Home Assistant, so
 * they are there on every device of the user.
 */
import { DOMAIN, METER_TYPES, METER_URL } from "../constants.js";
import { esc } from "../util.js";
import { CAMERA, CROSS, PICTURE, svgIcon } from "../icons.js";

const DARK_GREEN = "#2e6b1f";
// The time of a photo is at the start of the file
const HEADER = 256 * 1024;
// Younger photos count as taken now
const FRESH = 2 * 60000;
const EXAMPLES = `${DOMAIN}_meter_digits`;

export const photoMethods = {
  // Id of the chosen meter type, null for typing only
  _meterType() {
    const id = this._config.meter_type;
    return METER_TYPES.some((type) => type.id === id) ? id : null;
  },

  // Opens the camera, or the pictures of the device. The input is outside of
  // the window: that may be drawn again while the camera is open
  _pickPhoto(camera) {
    this.shadowRoot.querySelector(".photo-input")?.remove();
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.className = "photo-input";
    input.hidden = true;
    if (camera) input.setAttribute("capture", "environment");
    input.addEventListener("change", () => {
      const [file] = input.files;
      input.remove();
      if (file && this._panel?.kind === "meteradjust") this._readPhoto(file, camera);
    });
    this.shadowRoot.appendChild(input);
    input.click();
  },

  _dropPhoto() {
    for (const url of [this._photo?.source, this._photo?.picture]) if (url) URL.revokeObjectURL(url);
    this._photo = null;
  },

  // Shown in the window: { state, ... }. The panel only gets a counter, it is
  // compared as text on every update
  _setPhoto(photo) {
    this._photo = photo;
    this._photoCount = (this._photoCount || 0) + 1;
    if (this._panel?.kind === "meteradjust") this._panel = { ...this._panel, photo: this._photoCount };
    this._update();
  },

  async _loadReader(id) {
    const version = `?v=${__CARD_VERSION__}`;
    const [reader, answer] = await Promise.all([import(`${METER_URL}/reader.js${version}`), fetch(`${METER_URL}/types/${id}.json${version}`)]);
    if (!answer.ok) throw new Error(`meter type ${id}: ${answer.status}`);
    return { reader, type: await answer.json() };
  },

  // { <type id>: [{ digit, shape }] }; reading works without them as well
  async _loadExamples() {
    try {
      return (await this._hass.callWS({ type: "frontend/get_user_data", key: EXAMPLES }))?.value || {};
    } catch {
      return {};
    }
  },

  // After saving: what was corrected helps next time
  async _learnDigits() {
    const { reader, id, marks } = this._photo || {};
    if (!marks?.some((m) => m.kind === "digit" && m.corrected)) return;
    try {
      const all = await this._loadExamples();
      await this._hass.callWS({ type: "frontend/set_user_data", key: EXAMPLES, value: { ...all, [id]: reader.learn(all[id] || [], marks) } });
    } catch (error) {
      console.warn("Grünbeck card: correction not kept", error);
    }
  },

  // A tapped mark is chosen, then a digit is given to it
  _chooseMark(index) {
    this._setPhoto({ ...this._photo, chosen: this._photo.chosen === index ? null : index });
  },

  _correctMark(digit) {
    const { reader, chosen } = this._photo;
    const marks = this._photo.marks.map((m, i) => (i === chosen ? { ...m, digit, sure: true, corrected: true } : m));
    this._form.meter = this._inputNumber(reader.valueOf(marks), 3);
    this._setPhoto({ ...this._photo, marks, chosen: null, unsure: marks.some((m) => !m.sure), corrected: true });
  },

  // Age of a photo: { time, since }. since: water in m³ used after it was
  // taken, null if that is not known. time: null if the photo is just taken or
  // does not say when
  async _photoAge(file, reader, camera) {
    const time = reader.photoTime(await file.slice(0, HEADER).arrayBuffer());
    const age = time ? Date.now() - time.getTime() : null;
    // Some apps open their pictures although the camera was asked for
    if (age == null) return { time: null, since: camera && Date.now() - file.lastModified < FRESH ? 0 : null };
    if (Math.abs(age) < FRESH) return { time: null, since: 0 };
    return { time: time.toISOString(), since: age < 0 ? null : await this._waterSince(time) };
  },

  // From the recorded calculated consumption: details of the last days, for
  // older photos the hourly statistics
  async _waterSince(time) {
    const id = this._entityId("calculated_water_consumption");
    const now = this._num("calculated_water_consumption");
    if (!id || now == null) return null;
    const iso = (ms) => new Date(time.getTime() + ms).toISOString();
    const hour = 3600000;
    let then = null;
    try {
      const history = await this._hass.callWS({ type: "history/history_during_period", start_time: iso(0), end_time: iso(hour), entity_ids: [id], include_start_time_state: true, significant_changes_only: false, minimal_response: true, no_attributes: true });
      then = (history?.[id] || []).map((h) => parseFloat(h.s)).find((v) => Number.isFinite(v)) ?? null;
      if (then == null) {
        const res = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: iso(-hour), end_time: iso(hour), statistic_ids: [id], period: "hour", types: ["state"] });
        then = (res?.[id] || []).map((s) => s.state).find((v) => typeof v === "number") ?? null;
      }
    } catch (error) {
      console.warn("Grünbeck card: consumption since the photo not known", error);
    }
    if (then == null || then > now) return null;
    return (now - then) / (this._state("calculated_water_consumption").attributes.unit_of_measurement === "m³" ? 1 : 1000);
  },

  // Water to add to the reading of the photo in the window
  _sincePhoto() {
    return (this._photo?.state === "done" && this._photo.since) || 0;
  },

  async _readPhoto(file, camera = false) {
    this._dropPhoto();
    const source = URL.createObjectURL(file);
    const photo = { state: "reading", source };
    this._setPhoto(photo);
    // Closed or replaced by another photo in the meantime
    const gone = () => this._photo !== photo;
    try {
      const image = new Image();
      image.src = source;
      const id = this._meterType();
      const [{ reader, type }, examples] = await Promise.all([this._loadReader(id), this._loadExamples(), image.decode().catch(() => { throw new Error("photo"); })]);
      const age = await this._photoAge(file, reader, camera);
      // Let the browser show the photo before the calculation starts
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (gone()) return;
      // What the meter should have shown at that time
      const { shown } = this._panel;
      const known = shown == null ? null : Math.max(0, shown - (age.since || 0));
      const result = reader.read(image, type, known, examples[id]);
      if (!result.ok) {
        this._setPhoto({ ...photo, state: "failed", reason: result.reason, dial: result.dial });
        return;
      }
      const blob = await new Promise((resolve) => result.picture.toBlob(resolve, "image/jpeg", 0.9));
      if (gone()) return;
      this._form.meter = this._inputNumber(result.value, 3);
      const { marks, unsure, filled, picture } = result;
      this._setPhoto({ ...photo, state: "done", picture: URL.createObjectURL(blob), ratio: picture.width / picture.height, marks, unsure, filled, reader, id, chosen: null, ...age });
    } catch (error) {
      console.warn("Grünbeck card: photo not read", error);
      if (!gone()) this._setPhoto({ ...photo, state: "failed", reason: error.message === "photo" ? "file" : "load" });
    }
  },

  // --- drawing ----------------------------------------------------------
  _photoButtons(label) {
    const t = this._t;
    return `<div class="photo-buttons"><button class="pill soft photo-take">${svgIcon(CAMERA, DARK_GREEN, 20)}<span>${esc(label)}</span></button>
      <button class="round soft photo-choose" title="${esc(t.photo_choose)}" aria-label="${esc(t.photo_choose)}">${svgIcon(PICTURE, DARK_GREEN, 20)}</button></div>`;
  },

  // Above the input field
  _photoHead() {
    const t = this._t;
    const p = this._photo;
    const or = `<div class="todonote center">${esc(t.photo_or_type)}</div>`;
    if (!p) return this._photoButtons(t.photo_take) + or;
    if (p.state === "reading") {
      return `<div class="photo source busy"><img src="${p.source}" alt=""><div class="busytext" role="status">${esc(t.photo_reading)}</div></div>
        <div class="buttons"><button class="round form-cancel" title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${svgIcon(CROSS, "#5b6478")}</button></div>`;
    }
    if (p.state === "failed") {
      const factor = p.dial ? `×${this._inputNumber(p.dial, 4)}` : "";
      const why = { dial: factor ? t.photo_dial.replace("{d}", factor) : t.photo_dials, none: t.photo_none, file: t.photo_file, load: t.photo_load }[p.reason];
      return `${p.reason === "file" ? "" : `<div class="photo source"><img src="${p.source}" alt=""></div>`}
        <div class="ask warn">${esc(why)}</div>${this._photoButtons(t.photo_again)}${or}`;
    }
    return `<div class="photo" style="aspect-ratio:${p.ratio.toFixed(3)}"><img src="${p.picture}" alt="">${this._photoMarks()}
      <button class="round photo-take" title="${esc(t.photo_again)}" aria-label="${esc(t.photo_again)}">${svgIcon(CAMERA, DARK_GREEN, 20)}</button></div>${this._digitKeys()}`;
  },

  // 0-9 for the chosen mark
  _digitKeys() {
    const { marks, chosen } = this._photo;
    if (chosen == null) return "";
    return `<div class="todonote center">${esc(this._t.photo_correct)}</div><div class="chips keys" role="group">${Array.from({ length: 10 }, (_, d) => `<button data-digit="${d}" class="${marks[chosen].digit === d ? "on" : ""}">${d}</button>`).join("")}</div>`;
  },

  // What was read, next to the digit or dial it belongs to
  _photoMarks() {
    const width = 100;
    const height = width / this._photo.ratio;
    const n = (v) => v.toFixed(1);
    const shapes = this._photo.marks.map((m, i) => {
      const [x, y, w, h] = [m.x * width, m.y * height, m.w * width, m.h * height];
      const digit = m.kind === "digit";
      const shape = digit
        ? `<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx=".6"/>`
        : `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`;
      // Below a digit, at the lower left of a dial
      const [bx, by] = digit ? [x, y + h / 2 + 4] : [x - w * 0.42, y + h * 0.4];
      const state = i === this._photo.chosen ? "chosen" : m.sure ? "" : "unsure";
      // The area to tap: digit or dial with its number, wide enough for a finger
      const area = digit ? [x - w * 0.95, y - h / 2 - 2, w * 1.9, h + 11] : [x - w * 0.6, y - h * 0.5, w * 1.1, h * 1.08];
      const label = this._t.photo_mark.replace("{n}", m.digit);
      return `<g class="mark ${state}" data-mark="${i}" tabindex="0" role="button" aria-label="${esc(label)}"><rect class="area" x="${n(area[0])}" y="${n(area[1])}" width="${n(area[2])}" height="${n(area[3])}"/>${shape}<circle cx="${n(bx)}" cy="${n(by)}" r="3.3"/><text x="${n(bx)}" y="${n(by + 1.7)}">${m.digit}</text></g>`;
    });
    return `<svg class="marks" viewBox="0 0 ${width} ${n(height)}">${shapes.join("")}</svg>`;
  },

  // Below the input field, instead of the reading help
  _photoNote() {
    const t = this._t;
    const p = this._photo;
    if (p?.state !== "done") return "";
    if (p.chosen != null) return "";
    if (!p.unsure) return `<div class="todonote center">${esc(t.photo_done)}</div>`;
    return `<div class="ask warn">${esc(p.filled ? t.photo_filled : t.photo_unsure)}</div>`;
  },

  // Rows for a photo that is not just taken: when, used since, reading now
  _photoRows() {
    const t = this._t;
    const p = this._photo;
    if (p?.state !== "done" || !p.time) return "";
    const row = (label, value, cls = "") => `<li><span>${esc(label)}</span><span class="${cls}">${esc(value)}</span></li>`;
    if (p.since == null) return row(t.photo_time, this._formatDate(p.time));
    return row(t.photo_since.replace("{d}", this._formatDate(p.time)), `+${this._number(p.since, 3)} m³`) + row(t.photo_now, "", "now");
  },

  // The reading would be too low
  _photoAgeWarning() {
    const p = this._photo;
    if (p?.state !== "done" || p.since != null) return "";
    return `<div class="ask warn">${esc(p.time ? this._t.photo_since_unknown : this._t.photo_time_unknown)}</div>`;
  },

  _bindPhoto() {
    const root = this.shadowRoot;
    root.querySelectorAll(".photo-take").forEach((el) => el.addEventListener("click", () => this._pickPhoto(true)));
    root.querySelector(".photo-choose")?.addEventListener("click", () => this._pickPhoto(false));
    root.querySelectorAll("[data-mark]").forEach((el) => {
      el.addEventListener("click", () => this._chooseMark(Number(el.dataset.mark)));
      el.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        this._chooseMark(Number(el.dataset.mark));
      });
    });
    root.querySelectorAll("[data-digit]").forEach((el) => el.addEventListener("click", () => this._correctMark(Number(el.dataset.digit))));
  },
};
