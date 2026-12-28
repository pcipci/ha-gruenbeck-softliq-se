[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **Français** · [Español](README.es.md) · [Italiano](README.it.md)

# Grünbeck softliQ SE pour Home Assistant

Une intégration pour les adoucisseurs d'eau **Grünbeck softliQ SE** (SE18, SE21, SE24) connectés au cloud, avec une carte pour le tableau de bord. Elle poursuit [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) de Sven Tiffe (voir [NOTICE.md](NOTICE.md)).

Cette page résume l'essentiel. Toutes les entités, les intervalles d'interrogation et le dépannage se trouvent dans le [README anglais](README.md). Les entités et la carte sont disponibles en anglais et en allemand.

> [!WARNING]
> **Uniquement par le cloud :** les appareils n'ont pas d'interface locale. Si on les interroge longtemps plus d'une fois par minute, le cloud ne fournit plus de nouvelles données pendant 1 à 3 heures, y compris dans l'application Grünbeck. L'intervalle par défaut est de 10 minutes.

## Fonctions

* **Mesures :** capacité restante, débit, régénération, erreurs et alerte de sel, ainsi que les valeurs journalières d'eau, de sel et de calcaire.
* **Consommation d'eau** pour le tableau de bord Énergie, calculée à partir de la capacité restante.
* **Réglages** comme dans l'application : iQ-Mode, signal sonore, anneau lumineux.
* **Entretien, inspection et ajout de sel :** échéances, historique et autonomie estimée du sel.
* **Compteur d'eau :** alignement sur le compteur réel, au besoin avec une photo. Elle est lue dans le navigateur et n'est pas envoyée.
* **Carte** `custom:gruenbeck-card` avec une image de l'appareil, des graphiques et les commandes, sans configuration.
* **Notifications** grâce à un modèle d'automatisation fourni.
* **Reprise des anciennes statistiques :** en venant d'une autre intégration Grünbeck, les courbes à long terme continuent.

## Appareils

Testé avec le softliQ SE21. Les SE18 et SE24 devraient fonctionner, les autres séries comme softliQ SD ne sont pas testées.

## Installation

Vous utilisez déjà une autre intégration Grünbeck ? Lisez d'abord la section [Changer d'intégration](#changer-dintégration).

1. Dans HACS, sous **Dépôts personnalisés**, ajoutez `https://github.com/pcipci/ha-gruenbeck-softliq-se` avec la catégorie **Intégration**.
2. Téléchargez l'intégration et redémarrez Home Assistant.
3. **Paramètres → Appareils et services → Ajouter une intégration**, cherchez **Grünbeck softliQ SE**.
4. Connectez-vous avec votre compte Grünbeck, avec l'adresse e-mail exacte de l'inscription (`@googlemail.com` n'est pas `@gmail.com`), et choisissez l'appareil.

## Changer d'intégration

Faites d'abord une sauvegarde de Home Assistant.

* **Depuis [hagruenbeck_cloud](https://github.com/p0l0/hagruenbeck_cloud) :** supprimez l'intégration, désinstallez-la dans HACS et redémarrez. Les deux ne fonctionnent pas ensemble. Installez et ajoutez ensuite celle-ci. La configuration affiche les anciennes courbes à long terme et propose de les reprendre.
* **Depuis [gruenbeck_cloud_se](https://github.com/sventiffe/gruenbeck_cloud_se) :** remplacez seulement le dépôt dans HACS et redémarrez. L'entrée, les entités et les statistiques restent. Si l'entrée a déjà été supprimée, ajoutez à nouveau l'intégration : les entités retrouvent leurs anciens identifiants, sinon les anciennes courbes sont proposées comme ci-dessus.

La reprise se fait d'elle-même quelques minutes après la configuration. Les totaux continuent sans saut et les anciennes courbes ne sont pas modifiées. Elle est aussi possible plus tard : **Configurer → Reprendre les anciennes statistiques**. Les automatisations et tableaux de bord qui utilisent d'anciens identifiants doivent être adaptés. Détails : [docs/OLD_STATISTICS.md](docs/OLD_STATISTICS.md) (en anglais).

## Carte du tableau de bord

<img src="images/card.png" alt="Carte du tableau de bord" width="420">

Ajoutez une carte de type `custom:gruenbeck-card` (dans la liste : **Grünbeck softener**). Un appui sur les parties de l'image ouvre les graphiques, le sel, les régénérations et l'entretien. Le cloud ne fournit le débit que toutes les 10 minutes. Si un autre appareil le mesure en temps réel, par exemple une protection contre les fuites, la carte peut afficher [son capteur](docs/card.md#a-faster-flow-rate-sensor) : option *Flow rate sensor* (`flow_rate_entity`).

Options : [docs/card.md](docs/card.md) (en anglais).

## Aide et licence

Signalez les erreurs [ici](https://github.com/pcipci/ha-gruenbeck-softliq-se/issues) en joignant le fichier de diagnostic. Les identifiants et numéros de série y sont masqués. Le code ajouté ici est sous [licence MIT](LICENSE). Ce projet n'est ni affilié à Grünbeck ni pris en charge par Grünbeck.
