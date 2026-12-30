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

## Ce que cette intégration vous apporte

* 🖼️ **Tout en une image.** La carte montre l'adoucisseur avec sa capacité restante, le débit, le sel, les alertes et les prochaines échéances. Un appui sur un élément ouvre graphiques et détails. Elle trouve ses entités seule, sans YAML.
* 💧 **Vous savez ce que consomme la maison.** L'eau en litres par jour, mois et année et dans le tableau de bord Énergie, alors que l'appareil ne compte que des m³ entiers.
* 📷 **Comparé à votre vrai compteur.** Saisissez son relevé ou [prenez une photo](docs/card.md#read-the-water-meter-from-a-photo). La photo fonctionne pour [un seul type de compteur](docs/water-meter-types.md) pour l'instant et n'est pas envoyée. Chaque alignement figure dans une liste avec son écart, vous voyez ainsi la qualité des valeurs.
* 🧂 **Pas de surprise avec le sel.** Un message quand il en reste peu et, après un ajout enregistré, une estimation de sa durée.
* 🔧 **L'entretien à temps.** Échéances, liste des travaux, bouton « fait » et rappel.
* 🔔 **Vous prévient quand quelque chose ne va pas.** Erreurs, écoulement prolongé, cloud injoignable, et aussi des valeurs figées qui auraient l'air normales. Le tout avec un seul [modèle prêt à l'emploi](docs/notifications.md).
* 🎛️ **Les commandes de l'application pour vos automatisations.** iQ-Mode, signal sonore et anneau lumineux sous forme d'interrupteurs.
* 🔄 **Retient ce que le cloud ne fournit pas.** Les 20 dernières régénérations, les ajouts de sel, les totaux de sel et de calcaire.
* 🛡️ **Ménage le cloud.** L'intervalle reste à distance de sa limite et le *Live mode*, plus rapide, s'arrête seul.
* 📈 **Votre historique reste.** En [venant d'une autre intégration](#changer-dintégration) Grünbeck, les anciennes courbes à long terme continuent.

## En bref

| | |
|---|---|
| **Appareils** | softliQ SE21 testé, SE18 et SE24 devraient fonctionner. Les autres séries comme softliQ SD ne sont pas testées |
| **Connexion** | cloud Grünbeck avec le compte de l'application. Les appareils n'ont pas d'interface locale |
| **Nouvelles valeurs** | toutes les 10 minutes, sur demande toutes les 30 secondes pendant 5 minutes. Interrogé plus vite en permanence, le cloud ne fournit rien de nouveau pendant 1 à 3 heures, y compris dans l'application |
| **Vous obtenez** | environ 55 entités, une carte, des notifications et un capteur pour le tableau de bord Énergie |
| **Il vous faut** | Home Assistant avec HACS et un adoucisseur relié à l'application Grünbeck |
| **Langues** | anglais et allemand |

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
