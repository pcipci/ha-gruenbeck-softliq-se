[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Français](README.fr.md) · [Español](README.es.md) · **Italiano**

# Grünbeck softliQ SE per Home Assistant

Un'integrazione per gli addolcitori **Grünbeck softliQ SE** (SE18, SE21, SE24) collegati al cloud, con una scheda per la plancia. Prosegue [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) di Sven Tiffe (vedi [NOTICE.md](NOTICE.md)).

Questa pagina riassume l'essenziale. Tutte le entità, gli intervalli di interrogazione e la risoluzione dei problemi sono nel [README inglese](README.md). Le entità e la scheda sono disponibili in inglese e tedesco.

> [!WARNING]
> **Solo tramite cloud:** gli apparecchi non hanno un'interfaccia locale. Se vengono interrogati a lungo più di una volta al minuto, il cloud non fornisce nuovi dati per 1–3 ore, nemmeno nell'app Grünbeck. L'intervallo predefinito è di 10 minuti.

## Funzioni

* **Misure:** capacità residua, portata, rigenerazione, errori e avviso sale, oltre ai valori giornalieri di acqua, sale e calcare.
* **Consumo d'acqua** per la plancia Energia, calcolato dalla capacità residua.
* **Impostazioni** come nell'app: iQ-Mode, segnale acustico, anello LED.
* **Manutenzione, ispezione e rabbocco del sale:** scadenze, cronologia e durata stimata del sale.
* **Contatore dell'acqua:** allineamento al contatore reale, se si vuole con una foto. La foto viene letta nel browser e non viene caricata.
* **Scheda** `custom:gruenbeck-card` con un'immagine dell'apparecchio, grafici e comandi, senza configurazione.
* **Notifiche** con un modello di automazione incluso.
* **Vecchie statistiche conservate:** passando da un'altra integrazione Grünbeck, le curve a lungo termine continuano.

## Apparecchi

Testato con il softliQ SE21. SE18 e SE24 dovrebbero funzionare; altre serie, come softliQ SD, non sono testate.

## Installazione

Usi già un'altra integrazione Grünbeck? Leggi prima [Passare da un'altra integrazione](#passare-da-unaltra-integrazione).

1. In HACS, in **Repository personalizzati**, aggiungi `https://github.com/pcipci/ha-gruenbeck-softliq-se` con la categoria **Integrazione**.
2. Scarica l'integrazione e riavvia Home Assistant.
3. **Impostazioni → Dispositivi e servizi → Aggiungi integrazione**, cerca **Grünbeck softliQ SE**.
4. Accedi con il tuo account Grünbeck, con l'indirizzo e-mail esatto della registrazione (`@googlemail.com` non è `@gmail.com`), e scegli l'apparecchio.

## Passare da un'altra integrazione

Fai prima un backup di Home Assistant.

* **Da [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud):** elimina l'integrazione, disinstallala in HACS e riavvia. Le due non funzionano insieme. Poi installa e aggiungi questa. La configurazione mostra le vecchie curve a lungo termine e propone di continuarle.
* **Da [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se):** sostituisci solo il repository in HACS e riavvia. Voce, entità e statistiche restano. Se la voce è già stata eliminata, aggiungi di nuovo l'integrazione: le entità riottengono i vecchi ID, altrimenti le vecchie curve vengono proposte come sopra.

Avviene da sé alcuni minuti dopo la configurazione. I totali proseguono senza salti e le vecchie curve non vengono modificate. È possibile anche più tardi nella configurazione dell'integrazione (**Configure → Take over old statistics**). Le automazioni e le plance che usano vecchi ID vanno adattate. Dettagli: [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (in inglese).

## Scheda per la plancia

<img src="images/card.png" alt="Scheda per la plancia" width="420">

Aggiungi una scheda di tipo `custom:gruenbeck-card` (nell'elenco: **Grünbeck softener**). Toccando le parti dell'immagine si aprono grafici, sale, rigenerazioni e manutenzione. Il cloud fornisce la portata solo ogni 10 minuti. Se un altro apparecchio la misura in tempo reale, per esempio una protezione antiperdite, la scheda può mostrare [il suo sensore](docs/card.md#a-faster-flow-rate-sensor): opzione *Flow rate sensor* (`flow_rate_entity`).

Opzioni: [docs/card.md](docs/card.md) (in inglese).

## Aiuto e licenza

Segnala gli errori [qui](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) allegando il file di diagnostica. Credenziali e numeri di serie vi sono oscurati. Il codice aggiunto qui è sotto [licenza MIT](LICENSE). Questo progetto non è affiliato a Grünbeck né supportato da Grünbeck.
