# Changelog

## 0.9.1

Changes from the review for the HACS default list. Nothing changes in the card, the entities or the statistics.

### Added
* If the cloud rejects the password, Home Assistant asks for the new one instead of trying the old one again and again. That also works when the password changes while Home Assistant is running. Without internet the integration still tries again by itself.

### Fixed
* Your own changes to the notification blueprint are kept. Until now every start of Home Assistant replaced the file. Only a file nobody has edited is updated.
* If the cloud refuses to renew the login, the integration logs in again with the stored password instead of failing at every poll until the next restart.

### Security and privacy
* *Changed settings* no longer shows old and new values of name, phone number, e-mail and serial number, only that they changed. Entries already stored are cleaned at the first start. Home Assistant's own history keeps former states until it deletes them, after 10 days by default.
* The password is hidden while typing, in the setup and in the settings.

## 0.9.0

Own code from top to bottom, and new documentation. Names and ids of all entities, settings, stored adjustments, refills and statistics stay as they are.

### Added
* Card: tap *Meter adjusted* in the *Total* tab of the water window to see all adjustments of the water meter, with the deviation in m³ and in percent of the water used in between.

### Changed
* The parts that came from the first author are written anew: connection to the cloud, setup, sensors, texts, icon and logo. See [NOTICE.md](NOTICE.md).
* README with an overview, entities on [their own page](docs/entities.md), and shorter installation and FAQ pages.
* *Calculated water consumption* counts from the first poll after a restart. Until now the water used between the first two polls was missing.

### Fixed
* A salt refill noticed because the warning went away was stored several times (since 0.4.0). Duplicates already stored are removed at the first start.
* *Adjust water meter* shows the reading right after a restart instead of only after the next poll.
* Card: a good photo of the water meter could be rejected with "A dial is hidden" when the pointers did not fit each other exactly. The pointers of a real meter have play. They are now read at the tip, and small differences no longer matter.
* Card: if a dial is hidden or the pointers contradict each other, the window for correcting single digits opens all the same. What is not certain is orange, a hidden dial is filled from the known reading. Only a picture without a recognizable meter is still rejected.
* *Average flow rate* was wrong for one interval when something was changed between two polls, for example a setting or the water meter.
* If the Grünbeck cloud cannot be reached while Home Assistant starts, the integration tries again by itself instead of staying in an error state. A rejected password is named as the reason.
* Card: an invalid `language` in YAML no longer stops the card.

### Security and privacy
* The settings dialog no longer sends the stored password to the browser. Leave the field empty to keep it.
* The diagnostics download redacts phone number, e-mail and name in the log of changed settings too, and no longer asks the cloud for further data. The values of changed settings are no longer written to the log.
* New test: every text the card shows is filled with markup and every window opened; none of it may become HTML.

## 0.8.0

### Added
* Card: option *Flow rate sensor* (`flow_rate_entity`, in the visual editor under *Water meter*). The card then shows the flow of another sensor, for example of a leakage protection that reports in real time, instead of the value polled from the cloud. Units are converted, and while that sensor is unavailable the flow rate of the softener is used. Suggested in [#1](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues/1).

### Changed
* Card: the moving parts of the picture no longer start over when a new value arrives.
* Card: a flow below 0.05 L/min, shown as 0.0, no longer moves the wheel and the arrows. The flow is also converted if you chose another unit for the sensor in Home Assistant.

## 0.7.0

Switching from another Grünbeck integration no longer costs the long-term statistics.

### Added
* During setup the integration looks for long-term curves of a former Grünbeck integration (`hagruenbeck_cloud`, `gruenbeck_cloud_se` 0.1.x and earlier setups of this one) and offers to take them over. This then happens by itself: the old hours are put in front of the new curves, totals go on without a jump, and what the softener counted in between is included. The old curves are not changed.
* *Configure → Take over old statistics* does the same later. The menu entry is only there while there is something to take over; otherwise *Configure* opens the settings as before.
* `docs/OLD_STATISTICS.md`, and the README in German, Russian, French, Spanish and Italian.

## 0.6.0

The windows of the card are calm: nothing moves any more when a tab, a question or a choice changes. No entities change.

### Added
* The *Total* tab of the water window draws your water meter with the current reading, once its type is chosen in the card editor, so it can be compared with the real one at a glance. The drawing comes from the file of the meter type; `label` and `star` are new optional fields there. Next to it only the last adjustment and the deviation to the cloud are listed. Without a meter type the tab shows all figures as before.

### Changed
* Water, salt and lime windows keep one height on all tabs, and the figures stay at the bottom.
* Adjust water meter with a photo: picture, input and buttons have fixed places from taking the photo to saving. The number keys for a correction, the comparison and the button for a new photo share one area. One short note replaces several texts.
* Salt refilled: the date and any other amount are entered right in their button.
* The questions for *Done* and for removing a refill appear in the place of the button or entry.
* One style in all windows: lists, notes, round buttons, green check marks. Red is only used for removing.

## 0.5.1

### Added
* Card: the time a photo of the water meter was taken is read from the photo. For an older photo the water used since then is added to the reading, taken from the recorded consumption, and shown before saving. If the time or the consumption is not known, the card says so.

### Changed
* The buttons to save and cancel stay in sight in the windows for the water meter and salt, also on narrow cards. Shorter notes and a slightly smaller photo.

## 0.5.0

### Added
* Card: read the water meter from a photo. Choose your meter type in the card editor (*Water meter*), then *Adjust water meter* offers **Take a photo**. The card finds the meter in the photo, turns it upright, reads the digits and the dials and shows next to each what was read. You confirm or correct the reading before it is saved.
* Digits that are not clearly readable are marked in orange and filled from the known reading where that fits. If a dial is hidden, the card says so.
* Tap a digit or dial in the picture to correct it. Corrected digits are remembered as examples for the next photo.
* The photo is processed in the browser and neither uploaded nor stored. Reader and meter description are loaded only when a photo is taken.
* First meter type: PIPERSBERG with 5 digits and 4 red dials. A meter type is one JSON file, see `docs/water-meter-types.md`.
* `card/test/meter.mjs` checks the reader with drawn meters.

## 0.4.0

### Added
* Card: adjust the water meter in the *Total* tab of the water window. Enter the reading of the real meter; the window explains how to read it, shows the difference to the current reading, warns about a likely typo and lists the previous adjustments.
* Card: *Salt refilled* in the salt window. Choose the day and the amount (10 kg, 25 kg or any other; the last amount is preselected). The salt used is counted from then on, and the window estimates how much salt is left and for how long it lasts. Own entries can be removed in the list of refills.
* Actions `gruenbeck_cloud_se.add_salt_refill` and `gruenbeck_cloud_se.remove_salt_refill` for the same from automations and scripts.

### Changed
* A refill that was entered by hand is not counted a second time when the salt warning goes away within 3 days. Entering the amount for a refill that was already detected completes that entry.

## 0.3.1

Fixes for the dashboard card. No entities change.

### Fixed
* Without a connection (all values unavailable) the card showed "Device OK", a full tank and a water meter at 0. Now a grey lamp "No connection", an empty tank and dashes.
* A tap was lost when a new value arrived while the finger was down. Open lists jumped back to the top and the tooltip vanished on every new value.
* "No Grünbeck softener found" could stay for 15 minutes when the card asked before the integration had started. It now asks again after a few seconds, and keeps showing the softener while the integration reloads.
* The average per day of the month and year water chart counted the running day as a full day and was too low.
* Water today showed the value of the day before for up to 10 minutes after midnight.
* Water meter in the pipe: the flow was 1 L/min too low when its decimal was rounded up (9.96 showed as 9.0), and the red digit of the reading could be one too low.
* On narrow cards the inspection and maintenance windows were cut off. Windows now scroll and keep their close button.
* The error window shows the time reported by the cloud instead of the last change of the sensor (which was the restart time after a restart), and the error number is no longer guessed from any number in the text.
* A switch is set to the state named in the question, instead of being toggled.
* Charts and averages use the days of Home Assistant, also on a device set to another time zone.
* An open chart is refreshed every 5 minutes, open lists as soon as their data changes.
* The LED strip and the display no longer react to taps when the entity behind them is disabled.

### Added
* Keyboard: the parts of the card can be reached with Tab and opened with Enter or Space, Escape closes a window.
* A note below the water charts that they use the calculated consumption, while the 30 day average uses the cloud values.
* `card/test/behavior.mjs` checks these situations in a browser.

## 0.3.0

First release of this project as a standalone repository (continuation of the integration by Sven Tiffe, see NOTICE.md). Repository links, code owner and the card documentation link point to the new repository; added MIT licence, issue template and the API research notes under `docs/api-research/`.

### Fixed
* The deprecated `device_registry.async_get_device` is no longer used (Home Assistant logged a deprecation warning, removal in 2027.8).

### Changed
* Card: the *Total* tab of the water, salt and lime windows shows figures (total, average per day, for water also the water meter reading, calculated against cloud values and the deviation) instead of a chart with one bar. The water chart shows the average per day below the sum. The water meter in the pipe shows the reading of the *Water meter* sensor once it was adjusted.

### Added
* Dashboard card `custom:gruenbeck-card`, served and registered by the integration (no resource to add): picture of the softener with live state, statistics, charts, salt usage since the last refill, regeneration details, maintenance and inspection windows with "done" buttons, the controls, a visual editor, English and German. See `docs/card.md`.
* Automation blueprint *Grünbeck softener notifications*, installed to `blueprints/automation/gruenbeck_cloud_se/` on startup. See `docs/notifications.md`.
* Websocket command `gruenbeck_cloud_se/card_info` for the card (entity ids, notification automations, daily values).
* Card sources as ES modules in `card/` with a build script, texts in `card/src/i18n/*.json`.
* Sensor *Water meter* and number *Adjust water meter*: enter the reading of the real water meter to see it as a sensor (calculated consumption plus the remembered difference, no statistics sensor, so adjustments and meter exchanges do not count as consumption). The last 20 adjustments are listed in the attribute `adjustments` with time, entered reading, calculated value and deviation.
* Sensor *Water usage total*: running total in litres from the daily cloud values, a cross-check for the calculated water consumption (one day late).
* Sensors *Salt usage total* and *Lime retained total*: running totals in `kg`, counted from the daily cloud values. Counted days are remembered for 400 days, so the totals survive when the cloud drops old days. The totals are unknown until a first daily value arrived, instead of 0.
* Binary sensor *No data change*: on when the telemetry has not changed for a long time (attribute `since`).
* Salt refill detection: the times when the salt warning went away are stored (attribute `refills` of *Salt warning*, last 20).
* Attribute `last_error` on *Device error* with message and time of the newest open error.
* Regeneration steps: *Last regeneration* records the phases seen during a regeneration.
* `coordinator.daily_values(kind)`: one accessor for the daily water, salt and lime values.

### Changed
* Devices are named after the model without the brand prefix, e.g. *SE21 Plant*, *SE21 Settings* (was *Grünbeck SoftliQ SE*, *Grünbeck Settings*). Existing entity IDs are kept.
* *Maintenance done* also resets the inspection, because a maintenance includes it.
* The date of the last maintenance or inspection cannot be set in the future.
* *Salt usage* is now called *Salt counter of the unit (whole kg)*, to tell it apart from the new total.
* *Days until maintenance* and *Days until inspection* have the device class duration.
* The manifest depends on `frontend` and `http` (needed to serve the card).

### Removed
* *Salt usage sum of daily values*: it was no daily value and is replaced by *Salt usage total*. The entity is removed from the registry on startup.

## 0.2.0

### Added
* Device information, settings and daily water/lime/salt values from read-only cloud endpoints (hourly, does not wake the device).
* Sensors: regeneration phase (text), last regeneration with history, next regeneration window, last error, software version, start-up date, chlorine cell current, soft water meter, make-up water, average flow rate, daily values, last poll, data last changed, changed settings.
* Binary sensor: regeneration running.
* Controls: iQ-Mode, signal on failure, LED ring options (4 switches as in the app), LED ring brightness.
* Live mode (30 s for 5 minutes) and opt-in regeneration tracking (1 min while a regeneration runs).
* Maintenance and inspection tracking: last date (editable, stored locally), "done" buttons, next date and days remaining.
* Button "Fetch settings now".
* English and German translations for all entities, states, attributes, device names and errors.
* `description` attribute with an explanation for every entity.
* Entities grouped into sub-devices (consumption, daily values, maintenance, settings).
* Model detection (e.g. "softliQ SE21"); entities depend on the model.
* Diagnostics download with raw cloud responses (redacted).
* Automated tests (`pytest`) with recorded cloud responses, replacing `simulate.py`.

### Changed
* Sub-devices are linked with `via_device_id`; `via_device` in `DeviceInfo` makes entity setup fail on Home Assistant 2026.10.
* Flow rate unit is `L/min` (verified on a softliQ SE21; was `m³/h`), flow rate sensor enabled by default.
* Make-up water unit is `L` (was `m³`), matching the Grünbeck app.
* Regeneration status has no state class anymore, so the history no longer shows averaged status codes.

### Removed
* Exchanger 2 and blended flow sensors on softliQ SE devices (single exchanger; the values never changed). Kept on other series.
* Salt warning on the softliQ SE18 (no salt level sensor).
* Obsolete entities are removed from the entity registry automatically on startup.
