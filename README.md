**English** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md)

# Grünbeck softliQ SE for Home Assistant

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)

A custom integration for cloud-connected **Grünbeck softliQ SE** water softeners (`softliQ.SE`: SE18, SE21, SE24). This project is focused on the SE series: everything here was built and tested for it. Other series that use the same cloud API (e.g. `softliQ.SD`) may work, but are not tested; see [Supported devices](#supported-devices). It continues [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) by Sven Tiffe (see [NOTICE.md](NOTICE.md)); the integration domain is unchanged, so existing installations keep their entities.

The integration monitors the softener at a cloud-safe interval and adds what the cloud offers beyond the live telemetry: daily water and salt values, device information, settings, controls for the settings that are also available in the Grünbeck app, and maintenance tracking. All entity names, states and descriptions are available in **English and German** and follow the language of Home Assistant.

> [!WARNING]
> **Is a Grünbeck softener right for your smart home?**
> * **No local API**: The `softliQ.SD` and `softliQ.SE` series have no local API. All data goes through Grünbeck's cloud.
> * **Strict rate limits**: Polling the live telemetry more often than about once a minute for a longer time makes the cloud stop forwarding requests to the device. The data then freezes for 1–3 hours, in Home Assistant and in the Grünbeck app. The default interval is **10 minutes**.
>
> For the `softliQ.SC` series (local LAN access) or general-purpose cloud polling, see **[hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud)**.

> [!IMPORTANT]
> **Library conflict**: Home Assistant can load only one version of `pygruenbeck_cloud`. Uninstall `hagruenbeck_cloud` and restart Home Assistant before installing this integration, otherwise login fails (`Unable to login`). Your long-term statistics can be [taken over](#switching-from-another-grünbeck-integration).

---

## Features

* **Live telemetry** (default every 10 minutes, configurable 10–60): remaining capacity, flow rate, regeneration phase, regeneration count, error and salt state.
* **Cloud data without waking the device** (hourly): device information and error list, settings, daily water, lime and salt values. These endpoints only read the cloud cache and do not count against the rate limit.
* **Controls** like in the Grünbeck app: iQ-Mode, signal on failure, LED ring options and brightness.
* **Live mode**: polls every 30 seconds for 5 minutes, e.g. to see the current flow rate, then returns to the normal interval by itself.
* **Regeneration tracking** (opt-in): polls every minute while a regeneration runs (max. 60 minutes).
* **Calculated water consumption** for the Energy dashboard, derived from the remaining capacity.
* **Regeneration history**: time of the last regeneration and the last 20 regenerations with the remaining capacity before each one. The cloud does not provide this, so it is recorded by Home Assistant.
* **Maintenance and inspection tracking**: next due date from the intervals configured in the device, editable date of the last service and "done" buttons.
* **Salt and lime totals**: running totals of the salt used and the lime retained (`kg`), counted from the daily cloud values and kept when the cloud drops old days.
* **Salt refill detection**: remembers when the salt warning went away, i.e. when salt was refilled. Refills can also be entered with day and amount, in the card or with an [action](#salt-refills); the card then estimates how much salt is left.
* **Frozen data detection**: a timestamp of the last change in the telemetry and a binary sensor that turns on when nothing has changed for a long time.
* **Setting change log**: records which cloud parameter changed, e.g. after changing an option in the app.
* **Water meter by photo**: the card reads your real water meter from a photo, in the browser and without a cloud service, and draws the meter with its current reading. So far for one meter type, more can be [added as a file](docs/water-meter-types.md).
* **Dashboard card** `custom:gruenbeck-card`: a picture of the softener with live state, statistics, charts and the controls. Registered automatically, no configuration needed. On request it shows the flow of a faster sensor from another integration. See [Dashboard card](#dashboard-card).
* **Notifications**: an automation blueprint for errors, salt, maintenance, frozen data and more, installed with the integration. See [Notifications](#notifications).
* **Takes over old statistics**: long-term curves of a former Grünbeck integration are continued by the new sensors. See [Switching](#switching-from-another-grünbeck-integration).
* **Descriptions**: every entity has a `description` attribute explaining what it shows, in the language of Home Assistant.
* **Diagnostics download** with the raw cloud responses (credentials and serial numbers redacted).

---

## Supported devices

| Device | Status |
|---|---|
| softliQ SE21 (type 121) | Tested, all controls verified on a real device |
| softliQ SE18 (type 118) | Expected to work; no salt warning, LED ring or leakage entities (not present on the SE18) |
| softliQ SE24 (type 124) | Expected to work like the SE21 |
| softliQ SD and other series | Not tested. Exchanger 2 sensors are kept and new controls appear only if the cloud reports the matching parameter, so it may work |

The model is detected from the series and type reported by the cloud and shown on the device page (e.g. "softliQ SE21"). Reports from other models are welcome: please attach a diagnostics download to an issue.

---

## Entities

Entities are grouped into the main device and four sub-devices, linked via "Connected via" on the device page. The devices are named after the model, e.g. *SE21 Plant*, *SE21 Consumption*, *SE21 Daily values (cloud)*, *SE21 Maintenance* and *SE21 Settings*.

### Main device

| Platform | Entity | Description |
|---|---|---|
| `sensor` | Remaining capacity | Soft water left until the next regeneration (`L`) |
| `sensor` | Remaining capacity percent | Remaining capacity in `%` |
| `sensor` | Flow rate | Current soft water flow (`L/min`). Only up to date in live mode or while water is running during a poll |
| `sensor` | Regeneration phase | Inactive, filling the brine tank, brining, displacement, backwashing, washing out (raw value as attribute) |
| `sensor` | Regeneration count | Number of regenerations since start-up |
| `sensor` | Last regeneration | Detected when the regeneration count increases. Attribute `history`: last 20 regenerations |
| `sensor` | Next regeneration window | Next configured regeneration time. In iQ-Mode the device decides itself whether it regenerates then |
| `sensor` | Last error | Message of the newest open error, `OK` if none. Attribute `errors`: full list |
| `sensor` | Chlorine cell current | Current of the disinfection cell (`mA`), only non-zero during disinfection |
| `sensor` | Software version, Start-up date | Device information (diagnostic) |
| `sensor` | Regeneration status | Raw status code (disabled by default) |
| `sensor` | Last poll | Time of the last successful poll of the telemetry (diagnostic) |
| `sensor` | Data last changed | Time of the last change in the telemetry (diagnostic) |
| `sensor` | Changed settings | Time of the last changed setting, attribute `changes` with the last changes (diagnostic) |
| `binary_sensor` | Device error | On if the device reports an error. Attribute `last_error`: message and time of the newest open error |
| `binary_sensor` | Salt warning | On if the salt supply is low (not on the SE18). Attribute `refills`: times of the last 20 refills, detected when the warning went away or entered by hand |
| `binary_sensor` | No data change | On if the telemetry has not changed for a long time, e.g. because the cloud stopped forwarding. Attribute `since` |
| `binary_sensor` | Regeneration running | On while a regeneration step is active |
| `switch` | Live mode (5 min) | Poll every 30 s for 5 minutes |
| `button` | Fetch settings now | Read device information and settings immediately (does not wake the device) |

On devices with two exchangers (not the softliQ SE) the main device also has *Remaining capacity exchanger 2*, *Remaining capacity exchanger 2 percent*, *Flow exchanger 2* and *Blended flow*.

### Consumption

| Platform | Entity | Description |
|---|---|---|
| `sensor` | Calculated water consumption | Lifetime total in `L`, for the Energy dashboard |
| `sensor` | Water meter | Reading of your real water meter in `m³`: calculated consumption plus the difference from the last adjustment. Unknown until adjusted, not a statistics sensor. Attribute `adjustments` lists the last 20 adjustments with time, entered reading and deviation |
| `number` | Adjust water meter | Enter the reading of your real water meter in `m³` (also after a meter exchange) |
| `sensor` | Water usage total | Running total in `L`, counted from the daily cloud values (one day late), a cross-check for the calculated consumption |
| `sensor` | Average flow rate (last interval) | Average flow between the last two polls (`L/min`) |
| `sensor` | Water volume 0 °dH | Soft water meter of the device (`m³`, whole m³) |
| `sensor` | Make-up water | Water used to refill the brine tank (`L`) |
| `sensor` | Salt usage total | Running total in `kg`, counted from the daily values (`total_increasing`, usable for statistics and utility meters) |
| `sensor` | Lime retained total | Running total of the lime the softener kept out of the water (`kg`) |
| `sensor` | Salt counter of the unit (whole kg) | Counter reported by the device. Only changes in whole kilograms, use *Salt usage total* for statistics |

### Daily values

| Platform | Entity | Description |
|---|---|---|
| `sensor` | Water usage yesterday | `L`; attribute `daily` with the last 14 days |
| `sensor` | Lime retained yesterday | `g` |
| `sensor` | Salt usage yesterday | `g` |

The cloud only provides completed days, so there is no value for today.

### Maintenance

| Platform | Entity | Description |
|---|---|---|
| `date` | Last maintenance, Last inspection | Stored in Home Assistant (the cloud does not know them). Default: start-up date |
| `button` | Maintenance done, Inspection done | Set the date to today. A maintenance includes the inspection, so *Maintenance done* resets both |
| `sensor` | Next maintenance, Next inspection | Last date plus the interval configured in the device |
| `sensor` | Days until maintenance, Days until inspection | Negative when overdue (device class duration) |
| `sensor` | Maintenance interval | From the device (`d`) |

### Settings

| Platform | Entity | Description |
|---|---|---|
| `switch` | iQ-Mode | On: the device chooses the regeneration time itself. Off: regeneration at the fixed times only |
| `switch` | Signal on failure | Acoustic signal on failures, leakage and frost warnings |
| `switch` | LED ring permanently on / on failure / on message / on flow | As in the app. The device stores one value, so the switches depend on each other: *permanently on* switches the others off, *on message* includes *on failure*, *on flow* includes both |
| `number` | LED ring brightness | 0–100 % |
| `switch` | Track regeneration live | Opt-in, see [Polling](#polling-and-rate-limits) |
| `sensor` | Raw water hardness, Soft water hardness setpoint, Regeneration times, Nominal flow rate, Regeneration capacity | From the device settings |

Changed settings are first shown as pending by the cloud until the device has picked them up.

---

## Dashboard card

<img src="images/card.png" alt="Dashboard card" width="420">

Add a card of type `custom:gruenbeck-card` (card picker: **Grünbeck softener**). With one softener it needs no configuration. Tapping the parts of the picture opens charts, the salt usage since the last refill, the regeneration history and the maintenance and inspection windows. The cloud delivers the flow only every 10 minutes. If another device measures it in real time, e.g. a leakage protection, the card can show [its sensor](docs/card.md#a-faster-flow-rate-sensor) instead: option *Flow rate sensor* (`flow_rate_entity`).

Options, screenshots and details: [docs/card.md](docs/card.md).

## Notifications

The integration installs the automation blueprint **Grünbeck softener notifications** (`blueprints/automation/gruenbeck_cloud_se/`). Create an automation from it under **Settings → Automations & scenes → Blueprints**. It can notify about device errors, salt warning, missing data, an unreachable cloud, maintenance and inspection, finished regenerations and long water flow, with optional repeats. Details: [docs/notifications.md](docs/notifications.md).

---

## Polling and rate limits

| Mode | Interval | Duration |
|---|---|---|
| Normal | 10 minutes (configurable 10–60) | permanent |
| Live mode | 30 seconds | 5 minutes, then back to normal |
| Track regeneration live | 1 minute | while a regeneration runs, max. 60 minutes |
| Device info, settings, daily values | 1 hour (or the *Fetch settings now* button) | permanent, does not wake the device |

Live mode and regeneration tracking poll faster than the normal interval for a limited time. Use them occasionally; if the data freezes afterwards, wait for the cloud to recover.

---

## Installation

### HACS (recommended)

1. In **HACS**, open the three-dot menu and select **Custom repositories**.
2. Add `https://github.com/pcipci/ha-gruenbeck-softliq-se` with category **Integration**.
3. Download the integration and restart Home Assistant.

You already use another Grünbeck integration? Read [Switching](#switching-from-another-grünbeck-integration) first.

### Manual

Copy `custom_components/gruenbeck_cloud_se/` into `config/custom_components/` and restart Home Assistant.

## Configuration

1. **Settings → Devices & services → Add integration**, search for **Grünbeck softliQ SE**.
2. Enter your Grünbeck cloud login. Use exactly the email address the account was registered with (e.g. `@googlemail.com` vs. `@gmail.com`).
3. Select your softener.

Via **Configure** on the integration card you can change the password and the polling interval at any time.

### Switching from another Grünbeck integration

Make a backup of Home Assistant first.

* **From [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud)**: delete the integration, uninstall it in HACS and restart. Then install and add this one. The setup lists the old long-term curves and offers to take them over.
* **From [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se)**: replace the repository in HACS and restart. Entry, entities and statistics stay. If you deleted the entry anyway, add the integration again: the entities get their former ids back, otherwise the old curves are offered as above.

The takeover runs by itself a few minutes after the setup: totals go on without a jump, and the old curves are not changed. It can be done later, too: **Configure → Take over old statistics**. Entity IDs in automations and dashboards have to be adapted. Details: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md).

### Upgrading from 0.2.0

The devices are now named after the model (*SE21 Plant* instead of *Grünbeck SoftliQ SE*). Entity IDs of existing entities do not change; use **Recreate entity IDs** on the device page if you want them to follow the new names. *Salt usage sum of daily values* is removed, *Salt usage total* replaces it.

### Upgrading from 0.1.x

Entities that no longer exist (exchanger 2 on softliQ SE devices, sensors that are always 0, the operation mode and regeneration button) are removed automatically on startup. Entity IDs of existing entities do not change. The unit of *Make-up water* changed from `m³` to `L`; Home Assistant may report a unit change under **Developer tools → Statistics**, which can be confirmed there. *Regeneration status* no longer has a state class (it is a status code, not a measurement); Home Assistant then offers to delete its old long-term statistics, which is safe.

---

## Water consumption dashboards

*Calculated water consumption* has `device_class: water` and `state_class: total_increasing`:

* **Energy dashboard**: **Settings → Dashboards → Energy → Water consumption → Add water source**, select *Calculated water consumption*.
* **Daily/weekly counters**: create a **Utility meter** helper with *Calculated water consumption* as input sensor.

The sensor ignores the transient `0 L` capacity during regeneration, so capacity resets are not counted as usage.

### Water meter

To compare the calculation with your real water meter, enter its reading in the dashboard card (tap the water meter, tab *Total*, **Adjust water meter**), there also [from a photo](docs/card.md#read-the-water-meter-from-a-photo), or in the entity *Adjust water meter* (**Settings → Devices & services → your device → Consumption**). The sensor *Water meter* then shows that reading, counted on from the calculated consumption. It stays unknown until you adjust it once. It is deliberately no statistics sensor, so an adjustment or an exchanged meter (just enter the new reading) never counts as consumption. The attribute `adjustments` lists the last 20 adjustments with time, entered reading and the deviation from what the sensor showed. *Water usage total* adds up the daily cloud values (one day late) as a second cross-check; in a test period the calculation was about 7 % above the cloud values.

---

## Salt refills

A refill is detected when the salt warning goes away. If you refill earlier, enter it in the dashboard card (tap the salt, **Salt refilled**) or with an action, e.g. from a button or an automation:

```yaml
action: gruenbeck_cloud_se.add_salt_refill
data:
  amount: 25 # kg, optional
  time: "2026-11-03 12:00:00" # optional, default: now
```

`gruenbeck_cloud_se.remove_salt_refill` removes the entry with the given `time`. With several softeners add `device_id`. A refill entered by hand is not counted again when the salt warning goes away within 3 days.

The device does not measure the salt level. What is left is an estimate from the amounts entered and the salt used according to the cloud.

---

## Known limitations

* The cloud provides no time of the last or next regeneration and no regeneration history. The integration records regenerations from the next one after installation.
* A manual regeneration cannot be started via the cloud on the SE series (`POST /regenerate` returns 404).
* The leakage protection is not exposed by the cloud. A leakage alarm arrives as a device error.
* Operation modes (Eco/Comfort/Power) do not exist on the SE series and are not offered.

## Troubleshooting

If the device shows an unacknowledged error on its display, it stops sending telemetry and the data freezes in the app and in Home Assistant. Acknowledge the error on the device. *Data last changed* shows since when the data has not changed.

For bug reports, attach the diagnostics download (**Settings → Devices & services → Grünbeck softliQ SE → ⋮ → Download diagnostics**). Credentials and serial numbers are redacted.

---

## Development

Tests run against recorded (anonymized) cloud responses of a softliQ SE21, without a Grünbeck account:

```bash
pip install -r requirements_test.txt
pytest
```

The dashboard card is built from the sources in `card/` (see [card/README.md](card/README.md)):

```bash
cd card
npm install
npm run check
node build.mjs
```

---

## Origin, licence and contributing

This project continues the integration by Sven Tiffe, see [NOTICE.md](NOTICE.md) for the origin and the licence situation. The code added here is under the [MIT licence](LICENSE). Bug reports and pull requests are welcome; for bug reports attach the diagnostics download (see [Troubleshooting](#troubleshooting)).

This integration is not affiliated with or supported by Grünbeck.
