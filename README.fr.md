[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Français** · [Español](README.es.md) · [Italiano](README.it.md)

<p align="center"><img src="images/logo.png" alt="Soft water for Home Assistant" width="300"></p>

# Grünbeck softliQ SE pour Home Assistant

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Release](https://img.shields.io/github/v/release/pcipci/ha-gruenbeck-softliq-se)](https://github.com/pcipci/ha-gruenbeck-softliq-se/releases)
[![Validate](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml/badge.svg)](https://github.com/pcipci/ha-gruenbeck-softliq-se/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Votre adoucisseur dans Home Assistant : l'eau douce restante, la consommation de la maison, le moment de remettre du sel ou de faire l'entretien. Avec une carte qui montre tout en une image.**

| L'adoucisseur en un coup d'œil | Eau, sel et calcaire dans le temps | Votre compteur d'eau, lu sur une photo |
|:---:|:---:|:---:|
| <img src="images/card.png" alt="L'adoucisseur en un coup d'œil" width="260"> | <img src="images/card-chart.png" alt="Eau, sel et calcaire dans le temps" width="260"> | <img src="images/card-meter-total.png" alt="Votre compteur d'eau, lu sur une photo" width="260"> |

## En bref

| | |
|---|---|
| **Appareils** | softliQ SE21 testé, SE18 et SE24 devraient fonctionner. Les autres séries comme softliQ SD ne sont pas testées |
| **Connexion** | cloud Grünbeck avec le compte de l'application. Les appareils n'ont pas d'interface locale |
| **Nouvelles valeurs** | toutes les 10 minutes, sur demande toutes les 30 secondes pendant 5 minutes. Interrogé plus vite en permanence, le cloud ne fournit rien de nouveau pendant 1 à 3 heures, y compris dans l'application |
| **Vous obtenez** | environ 55 entités, une carte, des notifications et un capteur pour le tableau de bord Énergie |
| **Il vous faut** | Home Assistant avec HACS et un adoucisseur relié à l'application Grünbeck |
| **Langues** | anglais et allemand |

## Fonctions

* **Mesures :** capacité restante, débit, régénération, erreurs et alerte de sel, ainsi que les valeurs journalières d'eau, de sel et de calcaire.
* **Consommation d'eau** pour le tableau de bord Énergie, calculée à partir de la capacité restante.
* **Réglages** comme dans l'application : iQ-Mode, signal sonore, anneau lumineux.
* **Entretien, inspection et ajout de sel :** échéances, historique et autonomie estimée du sel.
* **Compteur d'eau :** alignement sur le compteur réel, au besoin avec une photo. Elle est lue dans le navigateur et n'est pas envoyée. Tous les alignements figurent dans une liste avec leur écart.
* **Carte** `custom:gruenbeck-card` avec une image de l'appareil, des graphiques et les commandes, sans configuration.
* **Notifications** grâce à un modèle d'automatisation fourni.
* **Reprise des anciennes statistiques :** en venant d'une autre intégration Grünbeck, les courbes à long terme continuent.

## Installation

Vous utilisez déjà une autre intégration Grünbeck ? Lisez d'abord la section [Changer d'intégration](#changer-dintégration).

1. Dans HACS, sous **Dépôts personnalisés**, ajoutez `https://github.com/pcipci/ha-gruenbeck-softliq-se` avec la catégorie **Intégration**.

   [![HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=pcipci&repository=ha-gruenbeck-softliq-se&category=integration)
2. Téléchargez l'intégration et redémarrez Home Assistant.
3. **Paramètres → Appareils et services → Ajouter une intégration**, cherchez **Grünbeck softliQ SE**.
4. Connectez-vous avec votre compte Grünbeck, avec l'adresse e-mail exacte de l'inscription (`@googlemail.com` n'est pas `@gmail.com`), et choisissez l'appareil.

## Changer d'intégration

Faites d'abord une sauvegarde de Home Assistant.

* **Depuis [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud) :** supprimez l'intégration, désinstallez-la dans HACS et redémarrez. Ne faites pas fonctionner les deux en même temps. Installez et ajoutez ensuite celle-ci. La configuration affiche les anciennes courbes à long terme et propose de les reprendre.
* **Depuis [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) :** remplacez seulement le dépôt dans HACS et redémarrez. L'entrée, les entités et les statistiques restent. Si l'entrée a déjà été supprimée, ajoutez à nouveau l'intégration : les entités retrouvent leurs anciens identifiants, sinon les anciennes courbes sont proposées comme ci-dessus.

La reprise se fait d'elle-même quelques minutes après la configuration. Les totaux continuent sans saut et les anciennes courbes ne sont pas modifiées. Elle est aussi possible plus tard : **Configurer → Reprendre les anciennes statistiques**. Les automatisations et tableaux de bord qui utilisent d'anciens identifiants doivent être adaptés. Détails : [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (en anglais).

## Carte du tableau de bord

Ajoutez une carte de type `custom:gruenbeck-card` (dans la liste : **Grünbeck softener**). Un appui sur les parties de l'image ouvre les graphiques, le sel, les régénérations et l'entretien. Le cloud ne fournit le débit que toutes les 10 minutes. Si un autre appareil le mesure en temps réel, par exemple une protection contre les fuites, la carte peut afficher [son capteur](docs/card.md#a-faster-flow-rate-sensor) : option *Flow rate sensor* (`flow_rate_entity`).

## Aide et licence

Plus de détails en anglais : [carte](docs/card.md), [entités et actions](docs/entities.md), [notifications](docs/notifications.md), [questions et réponses](FAQ.md), [installation](INSTALL.md).

Signalez les erreurs [ici](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) en joignant le fichier de diagnostic. Les identifiants et numéros de série y sont masqués.

Licence : [MIT](LICENSE). Le projet a commencé comme la suite d'une intégration de Sven Tiffe, voir [NOTICE.md](NOTICE.md). Il n'est ni affilié à Grünbeck ni pris en charge par Grünbeck.
