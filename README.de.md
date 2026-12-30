[English](README.md) · **Deutsch** · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md)

<p align="center"><img src="images/logo.png" alt="Soft water for Home Assistant" width="300"></p>

# Grünbeck softliQ SE für Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Release](https://img.shields.io/github/v/release/pcipci/ha-gruenbeck-softliq-se)](https://github.com/pcipci/ha-gruenbeck-softliq-se/releases)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Dein Enthärter in Home Assistant: wie viel Weichwasser noch da ist, was das Haus verbraucht, wann Salz und Wartung fällig sind. Dazu eine Karte, die alles in einem Bild zeigt.**

| Der Enthärter auf einen Blick | Wasser, Salz und Kalk im Verlauf | Deine Wasseruhr, abgelesen vom Foto |
|:---:|:---:|:---:|
| <img src="images/card.png" alt="Der Enthärter auf einen Blick" width="260"> | <img src="images/card-chart.png" alt="Wasser, Salz und Kalk im Verlauf" width="260"> | <img src="images/card-meter-total.png" alt="Deine Wasseruhr, abgelesen vom Foto" width="260"> |

## Was dir diese Integration bringt

* 🖼️ **Alles in einem Bild.** Die Karte zeigt deinen Enthärter mit Restkapazität, Durchfluss, Salz, Warnungen und den nächsten Terminen. Ein Tipp auf ein Teil öffnet Diagramme und Einzelheiten. Sie findet ihre Entitäten selbst, ganz ohne YAML.
* 💧 **Du weißt, was dein Haus verbraucht.** Wasser in Litern pro Tag, Monat und Jahr und im Energie-Dashboard, obwohl das Gerät selbst nur ganze m³ zählt.
* 📷 **Abgleich mit deiner echten Wasseruhr.** Stand eintippen oder [fotografieren](docs/card.md#read-the-water-meter-from-a-photo). Das Foto geht bisher bei [einem Uhrentyp](docs/water-meter-types.md) und wird nicht hochgeladen. Jeder Abgleich steht mit seiner Abweichung in einer Liste, so siehst du, wie gut die Werte sind.
* 🧂 **Keine Überraschung beim Salz.** Eine Meldung, wenn es knapp wird, und nach eingetragenem Nachfüllen eine Schätzung, wie lange es reicht.
* 🔧 **Wartung zur rechten Zeit.** Termine, eine Liste der Arbeiten, ein Knopf für „Erledigt“ und eine Erinnerung.
* 🔔 **Meldet sich, wenn etwas nicht stimmt.** Fehler, langer Wasserfluss, Cloud nicht erreichbar und auch eingefrorene Werte, die sonst normal aussehen. Alles aus einer [fertigen Vorlage](docs/notifications.md).
* 🎛️ **Die Bedienung der App für deine Automationen.** iQ-Mode, Signalton und LED-Ring als Schalter.
* 🔄 **Merkt sich, was die Cloud nicht liefert.** Die letzten 20 Regenerationen, Nachfüllungen und Summen für Salz und Kalk.
* 🛡️ **Geht schonend mit der Cloud um.** Die Abfragen bleiben weit unter ihrer Grenze, und der schnellere *Live-Modus* endet von selbst.
* 📈 **Dein Verlauf bleibt.** Beim [Umstieg](#umstieg-von-einer-anderen-integration) von einer anderen Grünbeck-Integration laufen die alten Langzeitkurven weiter.

## Auf einen Blick

| | |
|---|---|
| **Geräte** | softliQ SE21 getestet, SE18 und SE24 sollten funktionieren. Andere Reihen wie softliQ SD sind nicht getestet |
| **Verbindung** | Grünbeck-Cloud mit deinem App-Konto. Die Geräte haben keine lokale Schnittstelle |
| **Neue Werte** | alle 10 Minuten, auf Wunsch 5 Minuten lang alle 30 Sekunden. Fragt man auf Dauer schneller ab, liefert die Cloud 1 bis 3 Stunden nichts Neues, auch nicht in der App |
| **Du bekommst** | rund 55 Entitäten, eine Dashboard-Karte, Benachrichtigungen und einen Sensor für das Energie-Dashboard |
| **Du brauchst** | Home Assistant mit HACS und einen Enthärter, der mit der Grünbeck-App verbunden ist |
| **Sprachen** | Deutsch und Englisch |

## Installation

Du verwendest schon eine andere Grünbeck-Integration? Dann lies zuerst den [Umstieg](#umstieg-von-einer-anderen-integration).

1. In HACS unter **Benutzerdefinierte Repositories** `https://github.com/pcipci/ha-gruenbeck-softliq-se` mit der Kategorie **Integration** hinzufügen.

   [![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. Integration herunterladen und Home Assistant neu starten.
3. **Einstellungen → Geräte & Dienste → Integration hinzufügen**, **Grünbeck softliQ SE** suchen.
4. Mit dem Grünbeck-Konto anmelden, genau mit der registrierten E-Mail-Adresse (`@googlemail.com` ist nicht `@gmail.com`), und das Gerät wählen.

## Umstieg von einer anderen Integration

Lege zuerst eine Sicherung von Home Assistant an.

* **Von [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** Integration löschen, in HACS deinstallieren und neu starten. Lass nicht beide zugleich laufen. Dann diese installieren und hinzufügen. Der Dialog zeigt die alten Langzeitkurven und bietet an, sie zu übernehmen.
* **Von [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** nur das Repository in HACS austauschen und neu starten. Eintrag, Entitäten und Statistik bleiben. Wurde der Eintrag schon gelöscht, füge die Integration neu hinzu: Die Entitäten bekommen ihre alten IDs zurück, sonst werden die alten Kurven wie oben angeboten.

Die Übernahme läuft einige Minuten nach der Einrichtung von selbst. Summen gehen ohne Sprung weiter, die alten Kurven werden nicht verändert. Später geht es unter **Konfigurieren → Alte Statistik übernehmen**. Automationen und Dashboards mit alten Entitäts-IDs musst du anpassen. Einzelheiten: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (Englisch).

## Dashboard-Karte

Eine Karte vom Typ `custom:gruenbeck-card` hinzufügen (in der Auswahl: **Grünbeck Enthärter**). Ein Tipp auf die Teile des Bildes öffnet Diagramme, Salz, Regenerationen und Wartung. Die Cloud liefert den Durchfluss nur alle 10 Minuten. Misst ein anderes Gerät in Echtzeit, zum Beispiel ein Leckageschutz, zeigt die Karte auf Wunsch [dessen Sensor](docs/card.md#a-faster-flow-rate-sensor): Option *Durchflusssensor* (`flow_rate_entity`).

## Hilfe und Lizenz

Mehr auf Englisch: [Karte](docs/card.md), [Entitäten und Aktionen](docs/entities.md), [Benachrichtigungen](docs/notifications.md), [Fragen und Antworten](FAQ.md), [Installation](INSTALL.md).

Fehler bitte [hier](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) melden, mit den heruntergeladenen Diagnosedaten. Zugangsdaten und Seriennummern sind darin geschwärzt.

Lizenz: [MIT](LICENSE). Das Projekt begann als Fortführung einer Integration von Sven Tiffe, siehe [NOTICE.md](NOTICE.md). Es gehört nicht zu Grünbeck und wird von Grünbeck nicht unterstützt.
