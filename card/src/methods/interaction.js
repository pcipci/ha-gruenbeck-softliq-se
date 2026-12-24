/*
 * Event handling: binds taps, long presses and the keyboard, keeps scroll
 * position and focus over a redraw, shows and hides the tooltip bubbles.
 */
import { ICONS } from "../icons.js";

export const interactionMethods = {
  // --- interaction ------------------------------------------------------
  // Once per card: Escape closes, Enter and Space act like a tap
  _bindRoot() {
    const root = this.shadowRoot;
    root.addEventListener("pointerdown", () => {
      this._keyboard = false;
      this._pressed = Date.now();
      const release = () => {
        window.removeEventListener("pointerup", release, true);
        window.removeEventListener("pointercancel", release, true);
        this._pressed = 0;
        // After the click that follows the release
        setTimeout(() => {
          if (!this._updatePending) return;
          this._updatePending = false;
          this._update();
        }, 60);
      };
      window.addEventListener("pointerup", release, true);
      window.addEventListener("pointercancel", release, true);
    });
    root.addEventListener("keydown", (ev) => {
      this._keyboard = true;
      // Typing must not trigger the shortcuts of Home Assistant
      if (ev.target.matches?.("input") && ev.key !== "Escape") ev.stopPropagation();
      if (ev.key === "Escape" && (this._panel || this._confirm)) {
        ev.stopPropagation();
        this._confirm = null;
        this._closePanel();
      } else if ((ev.key === "Enter" || ev.key === " ") && ev.target.closest?.(".pic [tabindex], .win [data-nav]")) {
        ev.preventDefault();
        ev.target.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
      }
    });
  },

  // Remembers scroll position and keyboard focus of a part of the card and
  // returns the function that restores them after the part was replaced
  _keepView(root, part) {
    const focusable = "[tabindex], button";
    const index = [...root.querySelectorAll(focusable)].indexOf(this.shadowRoot.activeElement);
    const windowKey = () => (this._confirm ? "confirm" : this._panel ? `${this._panel.kind}:${this._panel.what}` : "");
    const before = this._windowKey || "";
    const scroll = [".panel", ".panel .list"].map((s) => root.querySelector(s)?.scrollTop || 0);
    return () => {
      const focus = (el) => el?.focus({ preventScroll: true });
      if (part === "pic") {
        if (index >= 0) focus(root.querySelectorAll(focusable)[index]);
        return;
      }
      const now = windowKey();
      this._windowKey = now;
      if (now && now === before) {
        [".panel", ".panel .list"].forEach((s, i) => {
          const el = root.querySelector(s);
          if (el) el.scrollTop = scroll[i];
        });
        if (index >= 0) focus(root.querySelectorAll(focusable)[index] || root.querySelector("button"));
      } else if (now && this._keyboard && !root.contains(this.shadowRoot.activeElement)) {
        focus(root.querySelector(".dialog .cancel, .panel .close"));
      } else if (!now && this._keyboard && this._opener != null) {
        focus(this.shadowRoot.querySelectorAll(".pic [tabindex]")[this._opener]);
      }
    };
  },

  _bindPicture(root) {
    // Without the entity behind it a detail dialog cannot open: only a tooltip
    root.querySelectorAll("[data-more]").forEach((el) => {
      if (this._entityId(el.dataset.more)) return;
      el.removeAttribute("data-more");
      el.classList.remove("tap");
    });
    // Tooltips need a mouse. On touch screens holding a symbol shows its
    // tooltip as a bubble; a tap on a symbol without own action does too
    root.querySelectorAll("svg *").forEach((el) => {
      if (!el.querySelector(":scope > title") || el.classList.contains("switch") || el.dataset.more || el.dataset.panel) return;
      if (el.parentElement?.closest("[data-panel], [data-more]")) return;
      if (el.dataset.info) this._focusable(el);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._showTip(el, ev, el.dataset.info);
      });
    });
    root.querySelectorAll("[data-panel]").forEach((el) => {
      this._press(el, () => this._openPanel(el.dataset.panel), (ev) => this._showTip(el, ev, el.dataset.info));
    });
    root.querySelectorAll(".switch").forEach((el) => {
      this._press(el, () => this._toggle(el.dataset.key, el.dataset.label), (ev) => this._showTip(el, ev, el.dataset.key));
    });
    root.querySelectorAll("[data-more]").forEach((el) => {
      if (el.classList.contains("switch") || el.dataset.panel) return;
      this._press(el, () => this._moreInfo(el.dataset.more), (ev) => this._showTip(el, ev, el.dataset.more));
    });
  },

  // Reachable with the Tab key and announced by screen readers
  _focusable(el) {
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    const title = el.querySelector("title")?.textContent;
    if (title) el.setAttribute("aria-label", title);
  },

  _bindWindow() {
    const root = this.shadowRoot;
    this._bindPanel();
    if (this._panel) this._bindForm();
    root.querySelector(".dialog .yes")?.addEventListener("click", () => {
      const { key, on } = this._confirm;
      this._confirm = null;
      this._callSwitch(key, !on);
      this._update();
    });
    root.querySelector(".dialog .cancel")?.addEventListener("click", () => {
      this._confirm = null;
      this._update();
    });
  },

  // Tooltip as a bubble near the finger, with a button for the details
  _showTip(el, ev, more) {
    this._hideTip();
    const title = el.querySelector(":scope > title")?.textContent;
    const card = this.shadowRoot.querySelector("ha-card");
    if (!title || !card) return;
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    const span = document.createElement("span");
    span.textContent = title;
    tip.appendChild(span);
    if (more && this._entityId(more)) {
      const button = document.createElement("button");
      button.title = this._t.details;
      button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="${ICONS.info}" fill="#fff"/></svg>`;
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        this._hideTip();
        this._moreInfo(more);
      });
      tip.appendChild(button);
    }
    tip.addEventListener("click", (e) => e.stopPropagation());
    card.appendChild(tip);
    const box = card.getBoundingClientRect();
    // Without a pointer (keyboard) next to the symbol itself
    const at = el.getBoundingClientRect();
    const pointer = ev && (ev.clientX || ev.clientY);
    const x = (pointer ? ev.clientX : at.left + at.width / 2) - box.left;
    const y = (pointer ? ev.clientY : at.top + at.height / 2) - box.top;
    const left = Math.max(8, Math.min(box.width - tip.offsetWidth - 8, x - tip.offsetWidth / 2));
    const top = y - tip.offsetHeight - 16 > 8 ? y - tip.offsetHeight - 16 : y + 20;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
    this._tipTimer = setTimeout(() => this._hideTip(), 5000);
  },

  _hideTip() {
    clearTimeout(this._tipTimer);
    this.shadowRoot?.querySelectorAll(".tip").forEach((tip) => tip.remove());
  },

  // Tap acts, holding for half a second shows the tooltip
  _press(el, tap, hold) {
    let timer = null;
    let held = false;
    let last = null;
    this._focusable(el);
    el.addEventListener("pointerdown", (ev) => {
      held = false;
      last = { clientX: ev.clientX, clientY: ev.clientY };
      timer = setTimeout(() => {
        held = true;
        hold(last);
      }, 500);
    });
    const cancel = () => clearTimeout(timer);
    el.addEventListener("pointerleave", cancel);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      cancel();
      if (held) return;
      this._opener = [...this.shadowRoot.querySelectorAll(".pic [tabindex]")].indexOf(el);
      tap();
    });
    el.addEventListener("contextmenu", (ev) => ev.preventDefault());
  },
};
