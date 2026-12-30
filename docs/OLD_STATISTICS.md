# Taking over old long-term statistics

Home Assistant keeps the long-term statistics of an entity under its entity id, even after the entity is gone. If you switch from another Grünbeck integration, the sensors get other ids. The old curves are still in the database then, but belong to nobody, and the charts start from zero.

The integration finds these curves and lets your sensors continue them.

![Old statistics found during setup](../images/old_statistics.png)

## Switching

Make a backup of Home Assistant first. Statistics are only deleted if you ask for it, so do **not** press *Fix issue / Delete* for the old sensors under **Developer tools → Statistics** before the takeover is done.

### From hagruenbeck_cloud (p0l0)

1. Delete the old integration under **Settings → Devices & services**, uninstall it in HACS and restart Home Assistant. Do not run both side by side, see [Installation](../INSTALL.md#before-you-start).
2. Install this integration in HACS, restart and add it.
3. The dialog lists the old curves it found. Leave the box ticked.

### From gruenbeck_cloud_se (sventiffe)

The domain is the same, so nothing has to be deleted: remove the old repository in HACS, download this one and restart. Entry, entities and statistics stay.

If you deleted the old entry anyway, just add the integration again. Home Assistant remembers deleted entities for 30 days and gives them their former ids back. Later, or if the ids are different for another reason, the dialog offers the takeover.

## What happens

- **By itself after the setup:** Home Assistant needs up to five minutes for the first statistics of the new sensors. Then the old hours are put in front of them, and a notification names the sensors. This also survives a restart. If a sensor delivers nothing for a day, it is skipped.
- **Totals go on without a jump:** the sum of the new sensor is raised by the sum of the old one. What the softener counted while no integration was running is added as well.
- **Old curves are only read.** They stay in the database unchanged. When you are happy with the result, you can delete them under **Developer tools → Statistics**.
- **Nothing is taken twice.** Only hours before the first hour of the present sensor are taken. If there are several old curves of one value, they are chained.

## Later: Configure → Take over old statistics

If you unticked the box, or updated from a version without this function: **Settings → Devices & services → Grünbeck softliQ SE → Configure**. The menu entry *Take over old statistics* is only there while there are curves to take over, and lists them before anything happens.

## Which curves

| Now | hagruenbeck_cloud | gruenbeck_cloud_se 0.1.x |
|---|---|---|
| Water volume 0 °dH | Soft Water Quantity | – |
| Salt counter of the unit | Salt Consumption | Salt Usage |
| Regeneration count | no statistics | Regeneration Count |
| Calculated water consumption | – | Calculated Water Consumption |
| Remaining capacity percent | no statistics | Exchanger 1 Remaining Capacity Percent |
| Flow rate | no statistics | Exchanger 1 Flow Rate |

On devices with two exchangers the values of exchanger 2 are included, and also all sensors of earlier versions of this integration.

- **Units:** hagruenbeck_cloud labels the water counter `L`, on the softliQ SE it counts whole m³. Version 0.1.x labelled the flow `m³/h`, it is `L/min`. The number is kept and gets the right unit.
- **Salt:** hagruenbeck_cloud records the salt counter as a measurement without a total. The total is calculated from the readings.
- **How they are found:** by the entity registry, which remembers deleted entities for 30 days even if you renamed them, and by the default ids in English and German. A renamed sensor that was deleted longer ago is not found.
- Sensors of another softener are not touched. With several softeners in this integration, curves of 0.1.x are only found through the registry, because their ids do not tell the device.

## What you have to adapt

The new sensors keep their own ids. Automations, dashboards and the Energy dashboard that use a former id have to be pointed to the new one. For the Energy dashboard after hagruenbeck_cloud: *Water volume 0 °dH* continues the old water curve, in whole m³. *Calculated water consumption* is finer, but starts new. Do not add both, the water would count twice.

States from the history (the last days in detail) are not part of the statistics and stay with the old ids.
