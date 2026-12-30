# Water meter types

The card reads a water meter from a photo with the help of a small description of that meter. Each meter type is one JSON file in [`card/src/meter/types/`](../card/src/meter/types/); the file name is its id. The reader itself contains nothing about a certain meter. The card also uses the file to draw the meter in the *Total* tab of the water window.

## What works

* Meters with **at least three red pointer dials** (4 are better: only then a photo with one hidden dial can still be read). The pointers are what the reader looks for to find, turn and straighten the meter.
* A row of **number rolls** with dark digits on a light background, optional.
* Not yet: meters with number rolls only, other pointer colours, digital displays. These need a new module next to `dials.js`; a new pointer colour is one line in `COLOURS` there.

## The file

```json
{
  "name": { "en": "PIPERSBERG, 5 digits + 4 dials", "de": "PIPERSBERG, 5 Ziffern + 4 Zeiger" },
  "dials": [
    { "factor": 0.1, "x": -0.01, "y": -0.01, "label": [1.75, 0.2] },
    { "factor": 0.01, "x": -1.18, "y": 2.31, "label": [0.6, 1.7] },
    { "factor": 0.001, "x": -3.3, "y": 3.18 },
    { "factor": 0.0001, "x": -6.13, "y": 2.06, "label": [0.5, 1.7] }
  ],
  "pointer": { "colour": "red", "size": [0.25, 1.3], "offset": 0.12 },
  "digits": { "count": 5, "x": -6.13, "y": -3.62, "pitch": 1.13, "slope": 0.06, "height": 0.87, "reach": [0.55, 0.45] },
  "star": [-5.15, 0.05],
  "view": [-8.4, -5.2, 1.9, 4.5]
}
```

All positions are measured on a photo taken straight from the front, with the meter upright. The unit is the **radius of a dial** (axle to the outer end of the tick marks), x to the right, y down, zero at the axle of the first dial.

| Field | Meaning |
|---|---|
| `name` | Shown in the card editor, `en` is required |
| `dials` | The dials from coarse to fine, each a tenth of the one before, starting with 0.1: value of one step in m³ and position of the axle |
| `dials[].label` | Optional, only for the drawing: where the factor is written, from the axle. Default is below the dial |
| `pointer.size` | Smallest and largest area of a pointer in square units |
| `pointer.offset` | Distance from the axle to the centre of the pointer area, towards the tip |
| `digits.count` | Number of rolls, all full m³ |
| `digits.x`, `y` | Centre of the first digit |
| `digits.pitch`, `slope` | Distance to the next digit, and how much lower it is |
| `digits.height` | Height of a digit |
| `digits.reach` | How far the row may be off in x and y. The rolls lie deeper than the dials and move with the direction of view. x must be less than half of `pitch` |
| `star` | Optional, only for the drawing: position of the flow star |
| `view` | Left, top, right, bottom of the picture shown in the card |

## Adding a meter

1. Create the file and run `npm run check && node build.mjs` in `card/`. The meter now appears in the editor.
2. Run `node test/meter.mjs`: it draws the new meter from your file and reads it.
3. Look at the drawing: choose the meter in the card and open the *Total* tab of the water window.
4. Try it with real photos: straight, turned, dark, blurred.

You do not want to do this yourself? Open an issue with two or three sharp photos and the reading. **Cover the serial number**, issues are public.
