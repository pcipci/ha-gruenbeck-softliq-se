# Installation

## Before you start

* **Only one Grünbeck integration at a time.** Two of them poll the cloud twice, which can [freeze the values](FAQ.md#why-only-every-10-minutes). They also share the library `pygruenbeck_cloud`, of which Home Assistant can load only one version: as soon as they need different ones, the login fails. If you use another one, read [Switching](#switching-from-another-integration) first.
* **Have your Grünbeck login ready**, the one of the Grünbeck app. The address must be spelled exactly as registered: for the cloud, `@googlemail.com` and `@gmail.com` are two accounts.

## Install

**With HACS**

1. Open this repository in HACS with the button, or add `https://github.com/pcipci/ha-gruenbeck-softliq-se` under **⋮ → Custom repositories** as an **Integration**.

   [![Open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. **Download**, then restart Home Assistant.

**By hand**

Copy the folder `custom_components/gruenbeck_cloud_se` into `config/custom_components` and restart Home Assistant.

## Set up

1. **Settings → Devices & services → Add integration → Grünbeck softliQ SE**, or this button:

   [![Add the integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=gruenbeck_cloud_se)
2. Sign in and choose your softener. For a second softener add the integration once more.
3. If curves of an earlier integration are found, the dialog offers to [take them over](docs/OLD_STATISTICS.md).

Password and polling interval can be changed later under **Configure**. If the cloud no longer accepts the password, Home Assistant asks for the new one by itself.

Then:

* **Card:** reload the browser once, edit a dashboard and add the card **Grünbeck softener**. See [docs/card.md](docs/card.md).
* **Energy dashboard:** under **Settings → Dashboards → Energy → Water consumption** add *Calculated water consumption*. For a counter that starts at zero every day or week, create a **Utility meter** helper with the same sensor.
* **Notifications:** create an automation from the blueprint. See [docs/notifications.md](docs/notifications.md).

## Switching from another integration

Make a backup of Home Assistant first.

| From | What to do |
|---|---|
| [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud) | Delete the integration, remove it in HACS, restart. Then install and set up this one |
| [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) | Only replace the repository in HACS and restart. Entry, entities and statistics stay |

How the old long-term curves get to the new sensors, also later, is described in [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md).

## Updating from an old version

Entity ids do not change with an update.

* **From 0.2.0:** the devices are named after the model now. If the entity ids should follow, use **Recreate entity IDs** on the device page. *Salt usage total* replaces *Salt usage sum of daily values*.
* **From 0.1.x:** entities that never had a value on the SE series disappear at the first start. *Make-up water* counts in `L` instead of `m³`, and *Regeneration status* is no longer a measurement. Home Assistant may report both under **Developer tools → Statistics**; you can accept the suggestion there.
