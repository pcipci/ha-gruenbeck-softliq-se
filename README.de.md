[English](README.md) · **Deutsch** · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md)

# Grünbeck softliQ SE für Home Assistant

Eine Integration für Wasserenthärter der Reihe **Grünbeck softliQ SE** (SE18, SE21, SE24) mit Cloud-Anbindung, samt Dashboard-Karte. Sie führt [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) von Sven Tiffe weiter (siehe [NOTICE.md](NOTICE.md)).

Diese Seite fasst das Wichtigste zusammen. Alle Entitäten, Abfrageintervalle und Fehlersuche stehen im [englischen README](README.md). Entitäten, Zustände und die Karte gibt es auf Deutsch und Englisch.

> [!WARNING]
> **Nur über die Cloud:** Die Geräte haben keine lokale Schnittstelle. Wird länger als einmal pro Minute abgefragt, liefert die Cloud 1 bis 3 Stunden keine neuen Daten, auch nicht in der Grünbeck-App. Voreingestellt sind 10 Minuten.

## Funktionen

* **Messwerte:** Restkapazität, Durchfluss, Regeneration, Fehler und Salzwarnung, dazu die Tageswerte für Wasser, Salz und Kalk.
* **Wasserverbrauch** für das Energie-Dashboard, abgeleitet aus der Restkapazität.
* **Einstellungen** wie in der App: iQ-Mode, Signalton, LED-Ring.
* **Wartung, Inspektion und Salz nachgefüllt:** Termine, Verlauf und geschätzte Reichweite des Salzes.
* **Wasseruhr:** mit der echten Uhr abgleichen, auf Wunsch per Foto. Das Foto wird im Browser gelesen und nicht hochgeladen.
* **Dashboard-Karte** `custom:gruenbeck-card` mit Bild des Geräts, Diagrammen und Bedienung, ohne Konfiguration.
* **Benachrichtigungen** über eine mitgelieferte Automatisierungsvorlage.
* **Alte Statistik übernehmen:** Beim Umstieg von einer anderen Grünbeck-Integration laufen die Langzeitkurven weiter.

## Geräte

Getestet mit dem softliQ SE21. SE18 und SE24 sollten funktionieren, andere Reihen wie softliQ SD sind nicht getestet.

## Installation

Du verwendest schon eine andere Grünbeck-Integration? Dann lies zuerst den [Umstieg](#umstieg-von-einer-anderen-integration).

1. In HACS unter **Benutzerdefinierte Repositories** `https://github.com/pcipci/ha-gruenbeck-softliq-se` mit der Kategorie **Integration** hinzufügen.
2. Integration herunterladen und Home Assistant neu starten.
3. **Einstellungen → Geräte & Dienste → Integration hinzufügen**, **Grünbeck softliQ SE** suchen.
4. Mit dem Grünbeck-Konto anmelden, genau mit der registrierten E-Mail-Adresse (`@googlemail.com` ist nicht `@gmail.com`), und das Gerät wählen.

## Umstieg von einer anderen Integration

Lege zuerst eine Sicherung von Home Assistant an.

* **Von [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** Integration löschen, in HACS deinstallieren und neu starten. Beide zusammen laufen nicht. Dann diese installieren und hinzufügen. Der Dialog zeigt die alten Langzeitkurven und bietet an, sie zu übernehmen.
* **Von [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** nur das Repository in HACS austauschen und neu starten. Eintrag, Entitäten und Statistik bleiben. Wurde der Eintrag schon gelöscht, füge die Integration neu hinzu: Die Entitäten bekommen ihre alten IDs zurück, sonst werden die alten Kurven wie oben angeboten.

Die Übernahme läuft einige Minuten nach der Einrichtung von selbst. Summen gehen ohne Sprung weiter, die alten Kurven werden nicht verändert. Später geht es unter **Konfigurieren → Alte Statistik übernehmen**. Automationen und Dashboards mit alten Entitäts-IDs musst du anpassen. Einzelheiten: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (Englisch).

## Dashboard-Karte

<img src="images/card.png" alt="Dashboard-Karte" width="420">

Eine Karte vom Typ `custom:gruenbeck-card` hinzufügen (in der Auswahl: **Grünbeck Enthärter**). Ein Tipp auf die Teile des Bildes öffnet Diagramme, Salz, Regenerationen und Wartung. Die Cloud liefert den Durchfluss nur alle 10 Minuten. Misst ein anderes Gerät in Echtzeit, zum Beispiel ein Leckageschutz, zeigt die Karte auf Wunsch [dessen Sensor](docs/card.md#a-faster-flow-rate-sensor): Option *Durchflusssensor* (`flow_rate_entity`).

Optionen: [docs/card.md](docs/card.md) (Englisch).

## Hilfe und Lizenz

Fehler bitte [hier](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) melden, mit den heruntergeladenen Diagnosedaten. Zugangsdaten und Seriennummern sind darin geschwärzt. Der hier ergänzte Code steht unter der [MIT-Lizenz](LICENSE). Das Projekt gehört nicht zu Grünbeck und wird von Grünbeck nicht unterstützt.
