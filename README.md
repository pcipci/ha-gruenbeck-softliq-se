**English** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md)

<p align="center"><img src="images/logo.png" alt="Soft water for Home Assistant" width="300"></p>

# Grünbeck softliQ SE for Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Release](https://img.shields.io/github/v/release/pcipci/ha-gruenbeck-softliq-se)](https://github.com/pcipci/ha-gruenbeck-softliq-se/releases)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Your water softener in Home Assistant: how much soft water is left, what the house uses, when salt and maintenance are due. With a card that shows it all in one picture.**

| The softener at a glance | Water, salt and lime over time | Your water meter, read from a photo |
|:---:|:---:|:---:|
| <img src="images/card.png" alt="Dashboard card" width="260"> | <img src="images/card-chart.png" alt="Water usage as a chart" width="260"> | <img src="images/card-meter-total.png" alt="Drawn water meter with the current reading" width="260"> |

## Why this integration

* 🖼️ **Everything in one picture.** The card draws your softener with its remaining capacity, the flow, salt, warnings and the next dates. Tap a part for charts and details. It finds its entities by itself, without any YAML.
* 💧 **Know what your house uses.** Water in litres per day, month and year and in the Energy dashboard, although the softener itself only counts whole m³.
* 📷 **Check it against your real water meter.** Type its reading or [take a photo](docs/card.md#read-the-water-meter-from-a-photo). The photo works for [one meter type](docs/water-meter-types.md) so far and is not uploaded. Every adjustment is listed with its deviation, so you see how good the figures are.
* 🧂 **No surprise with the salt.** A message when it runs low, and after an entered refill an estimate of how long it lasts.
* 🔧 **Maintenance on time.** Due dates, a list of what to do, a button for "done" and a reminder.
* 🔔 **Tells you when something is wrong.** Errors, long water flow, an unreachable cloud, and also frozen values that would otherwise look normal. All from one [ready-made blueprint](docs/notifications.md).
* 🎛️ **The controls of the app, for your automations.** iQ-Mode, signal tone and LED ring as switches.
* 🔄 **Remembers what the cloud does not.** The last 20 regenerations, refills, and totals of salt and lime.
* 🛡️ **Careful with the cloud.** The interval keeps clear of its limit, and the faster *Live mode* ends by itself.
* 📈 **Keeps your history.** When you [switch](INSTALL.md#switching-from-another-integration) from another Grünbeck integration, the old long-term curves go on.

## At a glance

| | |
|---|---|
| **Devices** | softliQ SE21 tested, SE18 and SE24 expected to work. [Other models](FAQ.md#which-models-work) |
| **Connection** | Grünbeck cloud with your app login. The SE series has no local interface |
| **New values** | every 10 minutes, on request every 30 seconds for 5 minutes. [Why not faster?](FAQ.md#why-only-every-10-minutes) |
| **You get** | about 55 entities, a dashboard card, notifications and a sensor for the Energy dashboard |
| **You need** | Home Assistant with HACS, a softener that is connected to the Grünbeck app |
| **Languages** | English and German |

## Quick start

1. Add the repository to HACS, download the integration and restart Home Assistant.

   [![Open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. Add the integration and sign in with your Grünbeck login.

   [![Add the integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=gruenbeck_cloud_se)
3. Add the card **Grünbeck softener** to a dashboard. It needs no configuration.

> [!IMPORTANT]
> You already use another Grünbeck integration? Do not run both side by side. Read [Switching](INSTALL.md#switching-from-another-integration) first.

## Documentation

| | |
|---|---|
| [Installation](INSTALL.md) | Step by step, Energy dashboard, switching, updating |
| [Dashboard card](docs/card.md) | What you can tap, options, water meter by photo |
| [Entities and actions](docs/entities.md) | Every sensor, switch and button |
| [Notifications](docs/notifications.md) | What the blueprint can report |
| [Questions and answers](FAQ.md) | Frozen values, models, limits, reporting a problem |
| [Old statistics](docs/OLD_STATISTICS.md) | How earlier curves are taken over |
| [Changelog](CHANGELOG.md) | What is new |

## Contributing

Bug reports and pull requests are welcome. For another water meter, [one file](docs/water-meter-types.md) is enough. The tests run without a Grünbeck account:

```bash
pip install -r requirements_test.txt
pytest
```

The card is built from the sources in [`card/`](card/README.md). Notes about the cloud are in [docs/cloud-api.md](docs/cloud-api.md).

## Licence

[MIT](LICENSE). The project began as a continuation of an integration by Sven Tiffe, see [NOTICE.md](NOTICE.md). It is not affiliated with or supported by Grünbeck.
