[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · **Italiano**

<p align="center"><img src="images/logo.png" alt="Soft water for Home Assistant" width="300"></p>

# Grünbeck softliQ SE per Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Release](https://img.shields.io/github/v/release/pcipci/ha-gruenbeck-softliq-se)](https://github.com/pcipci/ha-gruenbeck-softliq-se/releases)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Il tuo addolcitore in Home Assistant: quanta acqua dolce resta, quanto consuma la casa, quando servono sale e manutenzione. Con una scheda che mostra tutto in un'immagine.**

| L'addolcitore a colpo d'occhio | Acqua, sale e calcare nel tempo | Il tuo contatore, letto da una foto |
|:---:|:---:|:---:|
| <img src="images/card.png" alt="L'addolcitore a colpo d'occhio" width="260"> | <img src="images/card-chart.png" alt="Acqua, sale e calcare nel tempo" width="260"> | <img src="images/card-meter-total.png" alt="Il tuo contatore, letto da una foto" width="260"> |

## In breve

| | |
|---|---|
| **Apparecchi** | softliQ SE21 testato, SE18 e SE24 dovrebbero funzionare. Altre serie, come softliQ SD, non sono testate |
| **Collegamento** | cloud Grünbeck con l'account dell'app. Gli apparecchi non hanno un'interfaccia locale |
| **Nuovi valori** | ogni 10 minuti, su richiesta ogni 30 secondi per 5 minuti. Se interrogato sempre più spesso, il cloud non fornisce nulla di nuovo per 1–3 ore, nemmeno nell'app |
| **Ottieni** | circa 55 entità, una scheda, notifiche e un sensore per la plancia Energia |
| **Ti serve** | Home Assistant con HACS e un addolcitore collegato all'app Grünbeck |
| **Lingue** | inglese e tedesco |

## Funzioni

* **Misure:** capacità residua, portata, rigenerazione, errori e avviso sale, oltre ai valori giornalieri di acqua, sale e calcare.
* **Consumo d'acqua** per la plancia Energia, calcolato dalla capacità residua.
* **Impostazioni** come nell'app: iQ-Mode, segnale acustico, anello LED.
* **Manutenzione, ispezione e rabbocco del sale:** scadenze, cronologia e durata stimata del sale.
* **Contatore dell'acqua:** allineamento al contatore reale, se si vuole con una foto. La foto viene letta nel browser e non viene caricata. Tutti gli allineamenti sono in un elenco con lo scostamento.
* **Scheda** `custom:gruenbeck-card` con un'immagine dell'apparecchio, grafici e comandi, senza configurazione.
* **Notifiche** con un modello di automazione incluso.
* **Vecchie statistiche conservate:** passando da un'altra integrazione Grünbeck, le curve a lungo termine continuano.

## Installazione

Usi già un'altra integrazione Grünbeck? Leggi prima [Passare da un'altra integrazione](#passare-da-unaltra-integrazione).

1. In HACS, in **Repository personalizzati**, aggiungi `https://github.com/pcipci/ha-gruenbeck-softliq-se` con la categoria **Integrazione**.

   [![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. Scarica l'integrazione e riavvia Home Assistant.
3. **Impostazioni → Dispositivi e servizi → Aggiungi integrazione**, cerca **Grünbeck softliQ SE**.
4. Accedi con il tuo account Grünbeck, con l'indirizzo e-mail esatto della registrazione (`@googlemail.com` non è `@gmail.com`), e scegli l'apparecchio.

## Passare da un'altra integrazione

Fai prima un backup di Home Assistant.

* **Da [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** elimina l'integrazione, disinstallala in HACS e riavvia. Le due non funzionano insieme. Poi installa e aggiungi questa. La configurazione mostra le vecchie curve a lungo termine e propone di continuarle.
* **Da [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** sostituisci solo il repository in HACS e riavvia. Voce, entità e statistiche restano. Se la voce è già stata eliminata, aggiungi di nuovo l'integrazione: le entità riottengono i vecchi ID, altrimenti le vecchie curve vengono proposte come sopra.

Avviene da sé alcuni minuti dopo la configurazione. I totali proseguono senza salti e le vecchie curve non vengono modificate. È possibile anche più tardi nella configurazione dell'integrazione (**Configure → Take over old statistics**). Le automazioni e le plance che usano vecchi ID vanno adattate. Dettagli: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (in inglese).

## Scheda per la plancia

Aggiungi una scheda di tipo `custom:gruenbeck-card` (nell'elenco: **Grünbeck softener**). Toccando le parti dell'immagine si aprono grafici, sale, rigenerazioni e manutenzione. Il cloud fornisce la portata solo ogni 10 minuti. Se un altro apparecchio la misura in tempo reale, per esempio una protezione antiperdite, la scheda può mostrare [il suo sensore](docs/card.md#a-faster-flow-rate-sensor): opzione *Flow rate sensor* (`flow_rate_entity`).

## Aiuto e licenza

Altri dettagli in inglese: [scheda](docs/card.md), [entità e azioni](docs/entities.md), [notifiche](docs/notifications.md), [domande e risposte](FAQ.md), [installazione](INSTALL.md).

Segnala gli errori [qui](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) allegando il file di diagnostica. Credenziali e numeri di serie vi sono oscurati.

Licenza: [MIT](LICENSE). Il progetto è iniziato come prosecuzione di un'integrazione di Sven Tiffe, vedi [NOTICE.md](NOTICE.md). Non è affiliato a Grünbeck né supportato da Grünbeck.
