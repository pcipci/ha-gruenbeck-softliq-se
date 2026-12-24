# Grünbeck card – source code

This folder holds the **source** of the card `custom:gruenbeck-card`. Home Assistant loads one built file,
`custom_components/gruenbeck_cloud_se/frontend/gruenbeck-card.js`; `build.mjs` creates it from the files in `src/`. The photo reader for the water
meter is built as a second file, `frontend/meter/reader.js`, with the known meters next to it in `frontend/meter/types/`.
Do not edit the built files by hand, they are overwritten on every build. What the card does for a user is described in [docs/card.md](../docs/card.md).

## Build

```
npm install        # once, fetches esbuild and eslint
npm run check      # same keys in all language files, no undefined or unused names
node build.mjs     # writes ../custom_components/gruenbeck_cloud_se/frontend/gruenbeck-card.js
```

The version printed in the browser console comes from `manifest.json` of the integration, so the version is changed in one place only.

## Where to find what

Start with `src/card.js`, it is the card itself and only a few lines per step. Every other file has a comment at the top that says what it is for.

| File | What it does |
| --- | --- |
| `src/index.js` | Registers the element and tells the card picker about it |
| `src/card.js` | The card element: `setConfig`, `set hass`, redraw only on changes |
| `src/editor.js` | Visual editor (groups: General, Display, Water meter, Behavior) |
| `src/i18n/*.json` | All texts, one file per language |
| `src/constants.js` | Sizes of the drawing, colours, list of control switches |
| `src/shapes.js` | Fixed parts of the picture (housing, valves, gradients) |
| `src/icons.js` | Pictograms and their helper functions |
| `src/stats-layout.js` | Measures of the statistics rows, derived from the icons |
| `src/style.js` | CSS of the card |
| `src/methods/data.js` | Finds the device and entities, reads and formats values, loads statistics |
| `src/methods/picture.js` | Draws the main picture (pipes, display, tank, salt, lamps, meter) |
| `src/methods/stats.js` | Draws the statistics blocks and the bottom strip |
| `src/methods/controls.js` | Control lid, switches, confirmation dialog |
| `src/methods/panels.js` | Windows opened by tapping a block: lists, charts, "done" button |
| `src/methods/forms.js` | Windows with input: adjust the water meter, salt refilled |
| `src/methods/photo.js` | Photo of the water meter: buttons, picture with marks, corrections |
| `src/methods/interaction.js` | Taps, long presses, tooltips |
| `src/meter-face.js` | Draws the chosen water meter with a reading |
| `src/meter/index.js` | Photo reader, built separately: photo in, reading out |
| `src/meter/dials.js` | Finds the meter by its pointers and reads them |
| `src/meter/digits.js`, `glyphs.js` | Reads the number rolls, shapes of the digits |
| `src/meter/exif.js` | When the photo was taken |
| `src/meter/value.js`, `learn.js` | From digits to the reading, examples from corrections |
| `src/meter/types/*.json` | One file per water meter |

The reader knows nothing about the card or Home Assistant, and no meter is built into its code.

The files in `methods/` are groups of methods of the same class. They are attached to the class at the end of `card.js`, so `this` inside them is the card. A method that returns SVG is named after the part it draws (`_display`, `_resin`, `_salt` ...) and returns a string.

## How data flows

1. Home Assistant calls `set hass` on every state change.
2. `_update` finds the softener (`methods/data.js`: websocket `gruenbeck_cloud_se/card_info` returns the entity ids and the daily values) and checks whether anything shown has changed.
3. If so, `_render` builds the picture (`methods/picture.js`, `methods/stats.js`) and the open window (`methods/panels.js`) and replaces each of the two only when it changed. While a finger is down nothing is replaced.
4. `_bindPicture` and `_bindWindow` (`methods/interaction.js`) attach taps and keys to the new elements; panels (`methods/panels.js`) draw their own dialogs.

## Add or change something

* **A text:** add the key to every `src/i18n/<lang>.json`, then run `npm run check`.
* **An option in the editor:** add it to `src/editor.js` (in the fitting group), plus `<name>` and `<name>_help` in the language files; read it in the code via `this._config.<name>`.
* **A language:** copy `en.json`, translate the values, import it in `src/i18n/index.js`.
* **A water meter:** add a file to `src/meter/types/`, see [docs/water-meter-types.md](../docs/water-meter-types.md).
* **A row in the statistics:** `methods/stats.js`, method `_tables`; pictograms go to `icons.js`.

## Checking a change

* `npm run check` finds missing texts and undefined or unused names.
* `test/mock.html` is a page with a fake Home Assistant object and invented values. Serve this folder with any web server and open it to look at the card without a softener.
* `test/compare.mjs` compares two builds of the card: it puts both into ten device states (normal, regenerating, error, salt low, no data, ...) with five sets of options, opens every window and compares what they draw. Use it for changes that must not alter the picture; the header of the file shows how. It needs Playwright, which is not installed by `npm install`.
* `test/behavior.mjs` checks taps, keyboard, midnight, time zones, a lost connection and narrow cards in a browser. Same requirements as `compare.mjs`.
* `test/meter.mjs` checks the photo reader with drawn meters of every type, and the window that uses it. Same requirements.

A shift of a few pixels in the style sheet is not found by the comparison, so look at the card in the mock page after changing `style.js`.
