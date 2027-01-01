# Entities and actions

The integration creates a main device and four sub-devices, linked on the device page via "Connected via". They are named after your model: *SE21 Plant*, *SE21 Consumption*, *SE21 Daily values (cloud)*, *SE21 Maintenance* and *SE21 Settings*. Names, states and attributes are available in English and German. Every entity has an attribute `description` that says what it shows.

An SE21 gets 55 entities. Which ones you see depends on the model, because entities for things a softener does not have or does not report are left out.

## Main device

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
| `sensor` | Changed settings | Time of the last changed setting, attribute `changes` with the last changes, of name, phone and e-mail only that they changed (diagnostic) |
| `binary_sensor` | Device error | On if the device reports an error. Attribute `last_error`: message and time of the newest open error |
| `binary_sensor` | Salt warning | On if the salt supply is low (not on the SE18). Attribute `refills`: times of the last 20 refills, detected when the warning went away or entered by hand |
| `binary_sensor` | No data change | On if the telemetry has not changed for a long time, e.g. because the cloud stopped forwarding. Attribute `since` |
| `binary_sensor` | Regeneration running | On while a regeneration step is active |
| `switch` | Live mode (5 min) | Poll every 30 s for 5 minutes |
| `button` | Fetch settings now | Read device information and settings immediately (does not wake the device) |

On devices with two exchangers (not the softliQ SE) the main device also has *Remaining capacity exchanger 2*, *Remaining capacity exchanger 2 percent*, *Flow exchanger 2* and *Blended flow*.

Some models report more, for example a second soft water meter, the actual soft water hardness, the peak flow or the days until the next service. These sensors appear by themselves if the cloud has the values.

## Consumption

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

## Daily values

| Platform | Entity | Description |
|---|---|---|
| `sensor` | Water usage yesterday | `L`; attribute `daily` with the last 14 days |
| `sensor` | Lime retained yesterday | `g` |
| `sensor` | Salt usage yesterday | `g` |

The cloud only provides completed days, so there is no value for today.

## Maintenance

| Platform | Entity | Description |
|---|---|---|
| `date` | Last maintenance, Last inspection | Stored in Home Assistant (the cloud does not know them). Default: start-up date |
| `button` | Maintenance done, Inspection done | Set the date to today. A maintenance includes the inspection, so *Maintenance done* resets both |
| `sensor` | Next maintenance, Next inspection | Last date plus the interval configured in the device |
| `sensor` | Days until maintenance, Days until inspection | Negative when overdue (device class duration) |
| `sensor` | Maintenance interval | From the device (`d`) |

## Settings

| Platform | Entity | Description |
|---|---|---|
| `switch` | iQ-Mode | On: the device chooses the regeneration time itself. Off: regeneration at the fixed times only |
| `switch` | Signal on failure | Acoustic signal on failures, leakage and frost warnings |
| `switch` | LED ring permanently on, LED ring on failure, LED ring on message, LED ring on flow | As in the app. The device stores one value, so the switches depend on each other: *permanently on* switches the others off, *on message* includes *on failure*, *on flow* includes both |
| `number` | LED ring brightness | 0–100 % |
| `switch` | Track regeneration live | Off by default, see [Why every 10 minutes?](../FAQ.md#why-only-every-10-minutes) |
| `sensor` | Raw water hardness, Soft water hardness setpoint, Regeneration times, Nominal flow rate, Regeneration capacity | From the device settings |

Changed settings are first shown as pending by the cloud until the device has picked them up.

## The water meter

*Calculated water consumption* adds up by how much the remaining capacity went down. While the softener regenerates, the capacity is 0 for a while and then full again; neither counts as usage.

To compare it with your real water meter, enter its reading [in the card](card.md#adjust-the-water-meter) or in *Adjust water meter*. From then on *Water meter* shows that reading and counts on. A new meter works the same way: just enter its reading. An adjustment never counts as consumption, which is why *Water meter* is no statistics sensor.

*Water usage total* is a second check, added up from the daily values of the cloud. In a test period the calculation was about 7 % above it. Both only see the water that runs through the softener. An outdoor tap in front of it, for example, is on your water meter only.

## Actions

A salt refill is noticed when the salt warning goes away. If you refill earlier, enter it in the card or with an action, for example from a button:

```yaml
action: gruenbeck_cloud_se.add_salt_refill
data:
  amount: 25 # kg, optional
  time: "2026-11-03 12:00:00" # optional, default: now
```

`gruenbeck_cloud_se.remove_salt_refill` removes the entry with the given `time`. With several softeners add `device_id`. A refill you entered is not counted again when the salt warning goes away within 3 days.

The softener does not measure how much salt is in the tank. What is left is an estimate from the amounts you entered and the salt used according to the cloud.
