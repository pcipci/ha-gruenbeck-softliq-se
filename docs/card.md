# Dashboard card `custom:gruenbeck-card`

The integration ships its own dashboard card. It is registered automatically: no HACS frontend download, no dashboard resource. After installing or updating the integration, restart Home Assistant and reload the browser once.

![The card](../images/card.png)

## Add the card

Edit a dashboard, **Add card**, search for **Grünbeck softener**. Or in YAML:

```yaml
type: custom:gruenbeck-card
```

With one softener the card needs no configuration. It finds the entities of the integration by their unique id, so renamed entities keep working.

## What it shows

* **Picture of the softener**: resin tank filled to the remaining capacity, salt tablets (only a small heap left on a salt warning), display with the remaining capacity in litres and percent, LED strip.
* **Pipe on top**: raw and soft water hardness, a water meter with the total (the adjusted reading if you entered one) and the current flow. The water in the pipe moves while water flows.
* **Two status lamps**: softener (OK, error, no data change, no connection) and salt. Without a connection the tank is empty and the meter shows dashes.
* **Control lid**: the switches of the integration (iQ mode, signal on failure, LED ring options, live mode, regeneration tracking). Switching asks for confirmation.
* **Statistics** on the right: water today, average flow, average per day over 30 days; salt and lime per day and per m³; next regeneration, last regeneration, number of regenerations, next inspection and maintenance.

## Tap to see more

| Tap on | Opens |
|---|---|
| A statistics block or row | Bar charts per day, month and year; the *Total* tab shows figures instead of a single bar: total, average per day and, for water, the water meter, the calculated value against the cloud daily values and the deviation. With a [meter type](#read-the-water-meter-from-a-photo) chosen, it draws your water meter with the current reading. See [Adjust the water meter](#adjust-the-water-meter) |
| Water meter, upper counter | Total water usage. Shows the reading of the *Water meter* sensor once you [adjusted it](#adjust-the-water-meter), otherwise the calculated consumption |
| Water meter, lower counter | Water usage of today (ⓘ shows the flow history) |
| Salt in the tank | Salt used since the last refill on a scale up to 35 kg, last refill and, if you entered its amount, an estimate of what is left. **Salt refilled** enters a refill with day and amount |
| Salt lamp | List of the refills with the usage before each one; your own entries can be removed |
| Status lamp | Status window: state, last poll, last data change, link to the [notifications](notifications.md) |
| Last regeneration | Details with the steps of the regeneration |
| Number of regenerations | List of the last regenerations |
| Inspection, maintenance | Due date, what to do (from the manual), "Done" button |

A long press shows a tooltip, e.g. on phones. With a keyboard, Tab moves through the card, Enter opens and Escape closes a window.

The water charts show the calculated consumption. The average over 30 days on the card uses the daily values of the cloud, so the two can differ a little.

| Charts | Salt usage | Inspection | Transparent on a dark dashboard |
|---|---|---|---|
| ![Chart](../images/card-chart.png) | ![Salt](../images/card-salt.png) | ![Inspection](../images/card-service.png) | ![Dark](../images/card-dark.png) |

| Total with the chosen water meter | Adjust the water meter | Salt refilled |
|---|---|---|
| <img src="../images/card-meter-total.png" alt="Total with the drawn water meter" width="320"> | <img src="../images/card-meter.png" alt="Adjust the water meter" width="320"> | <img src="../images/card-refill.png" alt="Salt refilled" width="320"> |

## Adjust the water meter

Tap the water meter in the card, tab **Total**, **Adjust water meter**. Enter the reading of your real meter or [take a photo](#read-the-water-meter-from-a-photo). The window shows how far the card was off before you save.

**Meter adjusted** in the same tab opens the list of all adjustments (the last 20): date, reading, and the deviation in m³ and in percent of the water used since the adjustment before. The list only informs. The consumption is not corrected afterwards.

<img src="../images/card-meter-log.png" alt="List of the adjustments with their deviation" width="320">

## Read the water meter from a photo

<img src="../images/card-meter-photo.png" alt="Reading taken from a photo" width="320">

*(drawn example meter)*

1. Choose your meter in the card editor under **Water meter**. So far there is *PIPERSBERG, 5 digits + 4 dials*; how to add another one is described in [water-meter-types.md](water-meter-types.md). Without a meter type the reading is typed.
2. In the window [Adjust water meter](#adjust-the-water-meter) tap **Take a photo**. The button next to it takes a picture that already exists. Whether the camera opens directly depends on the app or browser; if not, take the photo with the camera app and choose it.
3. The card turns the photo upright and shows next to each digit and dial what it read. Below is the reading, still editable, and how much it differs from the card. Nothing is saved before you tap the check mark.

* **Orange** digits were not clearly readable. If the rest agrees with the known reading, they are filled from it. The same goes for a dial that is hidden, for example because the photo was taken from the side: please check it and tap it to correct it.
* **Tap a digit or dial** in the picture and choose the right number to correct it. The reading below follows.
* **Older photos** work as well: the card reads from the photo when it was taken, adds the water used since then (from the history of *Calculated water consumption*) and shows it as *Since photo*. If the photo contains no time, it counts as just taken and the card says so.
* **Best photo**: straight from the front, sharp, the whole dial visible. Rotation does not matter. Seen from the side, the ring of the meter hides a dial; the card then marks it orange.

**What is stored.** The photo is processed in your browser, it is neither uploaded nor stored. When you correct a digit and save, a tiny grey cut-out of that digit (17 × 30 pixels, at most three per number) is kept as an example for the next photo. It is in the internal storage of your Home Assistant (user data of your user), not in a public folder, stays there over updates and is part of the backup.

## A faster flow rate sensor

The Grünbeck cloud delivers the flow only at every poll (10 minutes by default), so the card usually shows 0 L/min. If another device in your home measures the flow in real time, for example a leakage protection such as the protectliQ:B via Homematic IP, choose its sensor in the visual editor under *Water meter → Flow rate sensor*, or in YAML:

```yaml
type: custom:gruenbeck-card
flow_rate_entity: sensor.my_leakage_protection_flow
```

<img src="../images/card-flow-option.png" alt="Option for the flow rate sensor in the visual editor" width="420">

* The lower counter of the water meter, its wheel, the arrows in the pipe and the bubbles in the tank follow that sensor. The ⓘ in the window that opens shows its history.
* Units are converted to L/min: `L/h`, `L/s`, `mL/s`, `m³/h`, `m³/min`, `m³/s`, `ft³/min`, `gal/min`, `gal/h` and `gal/d`. A sensor without a unit counts as L/min.
* While the sensor is unavailable, or reports something other than a flow, the card shows the flow rate of the softener.
* Only the display of the flow changes. The water usage, *Average flow rate* and the notification about long water flow still use the values of the softener.

## Options

All options are in the visual editor, grouped as below. Every option has a help text.

| Group | Option | YAML | Default |
|---|---|---|---|
| General | Device (only needed with several softeners; any device of the softener works) | `device` | found automatically |
| General | Language of the card, also sets number and date format | `language: de` / `en` | language of the user profile |
| Display | Background: blue-grey, light, or transparent (shows the dashboard background; adapts to a dark theme) | `background: tint` / `light` / `transparent` | `tint` |
| Display | Show the control lid with the switches | `show_controls` | `true` |
| Water meter | Meter type, for reading by photo and for the drawing in the *Total* tab | `meter_type: pipersberg-5-4` | none (typing) |
| Water meter | [Flow rate sensor](#a-faster-flow-rate-sensor) of another integration | `flow_rate_entity: sensor.…` | flow rate from the cloud |
| Behavior | Ask before switching | `confirm` | `true` |
| Behavior | "Done" for maintenance and inspection possible from this many days before the due date | `service_done_days` | `30` |

YAML only: `entities` replaces an entity the card found by itself, e.g. `entities: {water_today: sensor.my_utility_meter}`.

## Languages

English and German. To add a language, see [card/README.md](../card/README.md).

## How it is built

The card is one JavaScript file without dependencies, drawn as inline SVG. Its source is split into small modules in [`card/`](../card/); the integration only serves the built files in `custom_components/gruenbeck_cloud_se/frontend/`: the card, and the photo reader for the water meter, which the card loads only when it is used. The card talks to the integration through one websocket command, `gruenbeck_cloud_se/card_info`, which returns per softener the entity ids, the automations made from the notification blueprint and the daily values for the charts.
