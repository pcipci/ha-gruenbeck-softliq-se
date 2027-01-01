# Questions and answers

## Why only every 10 minutes?

The softliQ SE has no local interface, everything goes through the Grünbeck cloud. To get fresh values the cloud has to wake the softener. Asked more often than about once a minute for a longer time, it stops doing that: the answers still look fine, but the values are frozen for one to three hours, in the Grünbeck app as well.

| What | How often |
|---|---|
| Normal | every 10 minutes, adjustable up to 60 |
| *Live mode* | every 30 seconds, ends by itself after 5 minutes |
| *Track regeneration live* (off by default) | every minute while a regeneration runs, 60 minutes at most |
| Settings, device information, daily values | every hour, or with *Fetch settings now*. They do not wake the softener |

To see the flow in real time all day, use a flow sensor of your own. The card [can show it](docs/card.md#a-faster-flow-rate-sensor).

## My values do not change any more

* **Look at the display of the softener.** As long as a message there is not confirmed, the softener sends nothing.
* **Was it polled too fast?** Then wait a few hours. Another integration or script with the same account counts too.
* *Data last changed* says since when the values are the same, and *No data change* turns on when that takes unusually long.

## Home Assistant asks for a new password

The cloud no longer accepts the stored one, usually because it was changed in the Grünbeck app. The integration stops signing in, so that the account is not locked. Click the message under **Settings → Devices & services** and enter the new password. Everything goes on with the same entities and statistics.

## Which models work?

| Model | |
|---|---|
| softliQ SE21 | Tested on a real unit, with all controls |
| softliQ SE24 | Should work like the SE21 |
| softliQ SE18 | Should work. It has no salt sensor and no LED ring, so these entities are missing |
| softliQ SD and others | Not tested. What the cloud reports is shown, exchanger 2 included |
| softliQ SC | Does not use this cloud. Take [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud) |

You have another model and it works, or does not? Please [open an issue](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) with the diagnostics download.

## Why is "Last regeneration" unknown?

The cloud does not tell when the softener regenerated. The integration records it from the first regeneration after the installation on, and keeps the last 20.

## What is not possible?

* Starting a regeneration: the cloud refuses that for the SE series.
* The leakage protection: it only shows up as a device error.
* Eco, Comfort and Power: the SE series does not have these modes.

## Which cloud value belongs to an option in the app?

Change the option in the app, wait a minute and press *Fetch settings now*. *Changed settings* then lists the value that changed, before and after. For name, phone number and e-mail it only says that they changed.

## Does Grünbeck support this?

No. The project has nothing to do with Grünbeck, and there is no public description of the cloud. What is known about it is in [docs/cloud-api.md](docs/cloud-api.md). If Grünbeck changes the cloud, the integration may stop working until it is adapted.

## How do I report a problem?

[Open an issue](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) and attach the file from **Settings → Devices & services → Grünbeck softliQ SE → ⋮ → Download diagnostics**. Login, name, phone number and serial numbers are blacked out in it.
