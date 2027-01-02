# SWADE Arnok Repository

**Créez et rangez les personnages de vos parties de SWADE (Savage Worlds Adventure Edition), univers par univers.**

Cette application est faite pour les meneurs de jeu. Elle tourne sur votre ordinateur, sans compte ni service en ligne, et s'affiche dans votre navigateur. Elle vous aide à monter un PJ ou un PNJ pas à pas et vous signale tout ce qui sort des règles de votre univers.

## Sommaire

- [Ce que vous pouvez faire](#ce-que-vous-pouvez-faire)
- [Démarrage rapide](#démarrage-rapide)
- [Guide d'utilisation](#guide-dutilisation)
  - [1. Importer le contenu de jeu](#1-importer-le-contenu-de-jeu)
  - [2. Créer un univers](#2-créer-un-univers)
  - [3. Ajuster le catalogue](#3-ajuster-le-catalogue)
  - [4. Créer un personnage](#4-créer-un-personnage)
  - [5. Comprendre le statut d'un personnage](#5-comprendre-le-statut-dun-personnage)
  - [6. Exporter un personnage](#6-exporter-un-personnage)
- [Questions fréquentes](#questions-fréquentes)
- [Ce que l'application ne fait pas encore](#ce-que-lapplication-ne-fait-pas-encore)
- [Pour les développeurs](#pour-les-développeurs)

## Ce que vous pouvez faire

| En bref | |
| --- | --- |
| **Plusieurs univers** | Chacun a son thème, ses compagnons, ses règles maison et ses personnages. |
| **Votre contenu** | Livre de base, compagnons Fantasy et Science-fiction, compendiums de vos mondes Foundry VTT, et vos propres créations. |
| **Des interdits** | Retirez d'un univers les ascendances, Atouts, pouvoirs… que vous ne voulez pas y voir. |
| **Des PJ et des PNJ** | Contrôle complet pour les PJ, liberté pour les PNJ. |
| **Une feuille claire** | Attributs, compétences, Allure, Parade, Résistance et modificateurs dus aux Handicaps et aux Atouts. |
| **Des exports** | Foundry VTT, feuille PDF et Stat Bloc au format Torgan.net. |

## Démarrage rapide

1. Installez l'application en suivant le guide **[INSTALL.md](INSTALL.md)**.
2. Lancez-la avec `npm start`, puis ouvrez <http://localhost:4200>.
3. Importez votre contenu dans **Contenu de jeu**.
4. Créez un univers dans **Univers**.
5. Ouvrez les **Personnages** de cet univers et créez votre premier PJ.

> **Important :** l'application est livrée **sans aucun contenu de jeu**. Il vous faut une installation de [Foundry VTT](https://foundryvtt.com/) avec le système SWADE et les livres que vous possédez.

## Guide d'utilisation

### 1. Importer le contenu de jeu

Menu **Contenu de jeu**.

1. Indiquez le **dossier des données de Foundry VTT**, celui qui contient `Data`. Vous le trouvez dans Foundry, dans Configuration, à la ligne « User Data Path ». L'emplacement habituel est proposé d'office.
2. Cliquez sur **Analyser**.
3. Cochez ce que vous voulez importer :
   - les **livres officiels** trouvés : livre de base, compagnon Fantasy, compagnon Science-fiction ;
   - les **compendiums de vos mondes**, classés monde par monde.
4. Cliquez sur **Importer la sélection**.

Bon à savoir :

- Vos fichiers Foundry sont **seulement lus** : l'application travaille sur une copie.
- Les éléments gardent la **langue du module** (souvent l'anglais).
- Vous avez modifié quelque chose dans Foundry ? Importez à nouveau : l'ancien contenu est remplacé, vos univers et personnages ne bougent pas.

### 2. Créer un univers

Menu **Univers**, puis **Nouvel univers**.

| Réglage | À quoi il sert |
| --- | --- |
| Nom et description | Identifier l'univers. |
| Thème | L'ambiance visuelle : Neutre, Fantasy, Western, Science-fiction, Horreur ou Super-pouvoirs. |
| Logo et image de fond | Personnaliser l'affichage (facultatif). |
| Compagnons | Ajouter le contenu Fantasy ou Science-fiction au livre de base. |
| Compendiums de mes mondes | Choisir ceux que cet univers utilise. |
| Total de points d'une ascendance | Pour les ascendances que vous composez (2 par défaut). |
| Atouts de Background en progression | Interdits par défaut ; cochez la case pour les autoriser. |
| Règles d'univers | Vos règles maison. Elles peuvent changer les points d'attributs, de compétences, les Atouts gratuits ou le maximum de points de Handicaps, ou rester un simple rappel. |

> Si les capacités d'une ascendance sont rangées dans un compendium à part, sélectionnez **les deux compendiums**.

Vous préparez une variante d'un univers ? Utilisez **Dupliquer**, avec ou sans les personnages.

### 3. Ajuster le catalogue

Depuis la liste des univers, ouvrez le **Catalogue**. Il rassemble les ascendances, Handicaps, compétences, Atouts et pouvoirs disponibles, avec recherche, filtres et tris. La barre en bas de page permet de remonter ou de passer à la catégorie suivante.

Dans les compétences, la case **Par défaut** désigne les compétences de base de l’univers (au départ, celles du livre). La feuille PDF les signale en italique avec une étoile. Toute feuille mentionne aussi l’Unskilled Attempt à d4−2.

- **Interdire** : désactivez l'interrupteur « Autorisé » d'un élément. Il ne sera plus proposé à la création.
- **Ajouter** : créez vos propres éléments, y compris leurs prérequis et leurs effets en jeu (par exemple Allure −2, ou un malus de Persuasion selon les circonstances).
- **Choisir une version** : quand un élément existe dans plusieurs sources, une seule est utilisée. Par défaut, la priorité est, de la plus faible à la plus forte : livre de base, compagnons, compendiums de vos mondes, vos éléments. Vous pouvez en choisir une autre.

### 4. Créer un personnage

Ouvrez les **Personnages** d'un univers, puis **Nouveau PJ** ou **Nouveau PNJ**. Un assistant vous guide :

| Étape | Vous y choisissez |
| --- | --- |
| 1. Identité et ascendance | nom, joueur (pour un PJ) ou case **Joker** (pour un PNJ), occupation, portrait, ascendance |
| 2. Handicaps | Handicaps mineurs et majeurs, qui rapportent des points |
| 3. Attributs | les dés d'attributs |
| 4. Compétences | les dés de compétences |
| 5. Atouts | les Atouts, filtrables par catégorie |
| 6. Pouvoirs | les pouvoirs, avec un Atout Arcanes |
| 7. Capacités | des capacités supplémentaires (sur dérogation pour un PJ) |
| 8. Progressions (PJ) | ce qu’apporte chaque progression |
| 9. Description et histoire | apparence et passé du personnage |

Vous pouvez passer d'une étape à l'autre et revenir en arrière. La barre du haut montre où vous en êtes dans vos points, et la **feuille de personnage** sous l'assistant se met à jour au fil des choix.

N'oubliez pas de cliquer sur **Enregistrer**.

| | PJ | PNJ |
| --- | --- | --- |
| Points d'attributs, de compétences, d'Atouts | contrôlés | libres |
| Rang et progressions | oui | sans objet |
| Prérequis | bloquants | simples avertissements |

#### Faire progresser un personnage

Dans le bandeau du haut, cliquez sur **Faire progresser** (ou, à l'étape Progressions, sur **Ajouter une progression**), puis choisissez :

- un nouvel Atout ;
- une compétence égale ou supérieure à son attribut lié ;
- deux compétences inférieures à leur attribut lié ;
- un attribut, une seule fois par Rang (une progression sur deux au rang Légendaire) ;
- un Handicap : réduire un Majeur en Mineur ou supprimer un Mineur.

Les étapes précédentes restent la fiche **telle que créée** ; les progressions s'y ajoutent dans l'ordre, et le Rang en découle. Les prérequis sont jugés au moment de la progression. Les Atouts de Background (Atouts Arcanes compris) sont réservés à la création, sauf si l'univers coche « Autoriser les Atouts de Background lors des progressions ». Pour créer un personnage déjà expérimenté, ajoutez autant de progressions qu'il en faut. Seule la dernière peut être retirée.

Les PNJ n'ont ni Rang ni progressions.

### 5. Comprendre le statut d'un personnage

| Statut | Signification | Que faire ? |
| --- | --- | --- |
| **Conforme** | Tout respecte les règles. | Rien. |
| **Incomplet** | Il reste des points à dépenser ou le nom à saisir. | Terminer la fiche ; vous pouvez l'enregistrer en l'état. |
| **Non conforme** | Au moins une règle n'est pas respectée. | Corriger, ou accorder une dérogation. |
| **Conforme par dérogation** | Vous avez accepté un écart. | Rien ; la dérogation reste visible. |

Les écarts sont expliqués un par un dans l'encadré **Conformité**. Si vous changez les règles d'un univers, ses personnages sont revérifiés et signalés, **jamais modifiés**.

### 6. Exporter un personnage

Les boutons d'export sont en tête de la **feuille de personnage**. La fiche doit être **enregistrée** ; un PJ doit en plus être complet et conforme (ou conforme par dérogation). Un PNJ n'est jamais bloqué.

| Export | Ce que vous obtenez |
| --- | --- |
| **Exporter pour Foundry VTT** | Un fichier `.json`. Dans Foundry, créez un acteur, faites un clic droit dessus puis **Import Data**. |
| **Feuille PDF** | Une feuille A4 aux couleurs de l'univers. Cliquez sur **Imprimer / PDF**, puis choisissez « Enregistrer au format PDF ». |
| **Copier le Stat Bloc** | Le profil au format Torgan.net, copié dans le presse-papier : collez-le dans un Google Doc. |

À savoir :

- **Foundry VTT** : le portrait n'est pas transmis ; ajoutez-le directement sur l'acteur.
- **Stat Bloc** : les armes, l'équipement, l'Aspect des pouvoirs n'y figurent pas encore. Si le navigateur refuse le presse-papier, un fichier `.html` est téléchargé à la place.
- **Stat Bloc en français** : les traductions et les résumés d'Atouts viennent du fichier local `local/stat-bloc-fr.json`, qui n'est pas distribué avec le projet (voir [INSTALL.md](INSTALL.md#traductions-du-torgan-stat-bloc-facultatif)). Sans lui, les noms restent en anglais et les résumés sont à compléter à la main.

## Questions fréquentes

**Mes données sont-elles envoyées quelque part ?**
Non. Tout reste sur votre ordinateur, et l'application n'est pas accessible depuis le réseau.

**Comment sauvegarder mes personnages ?**
Voir [Sauvegarde et restauration](INSTALL.md#sauvegarde-et-restauration).

**Comment changer de langue ?**
Avec le bouton de langue, en haut à droite (français ou anglais).

**Un Atout que j'attendais n'apparaît pas.**
Vérifiez qu'il n'est pas interdit dans l'univers, que le bon compagnon ou compendium est sélectionné, et, pour un PJ, désactivez « Accessibles seulement » pour voir aussi les Atouts dont les prérequis ne sont pas remplis.

**Le catalogue indique « Contenu non importé ».**
L'univers utilise un compagnon ou un compendium qui n'a pas été importé : passez par **Contenu de jeu**.

**Un effet affiché me semble faux.**
Les effets sont repris tels que les modules Foundry les décrivent. En cas de doute, le livre fait foi.

## Ce que l'application ne fait pas encore

- Gérer les compagnons Horreur et Super-pouvoirs.
- Gérer les armes, l'équipement et la Richesse.
- Noter l'Aspect des pouvoirs.
- Retirer un compendium déjà importé (il suffit de ne le sélectionner dans aucun univers).

## Pour les développeurs

Projet en TypeScript : Angular et Material pour l'interface, NestJS et MongoDB pour le serveur.

| Dossier | Rôle |
| --- | --- |
| `packages/rules` | règles de jeu en fonctions pures, partagées entre l'interface et l'API |
| `apps/api` | API NestJS et Mongoose |
| `apps/web` | interface Angular, traductions dans `public/i18n` |

```sh
npm run db:up   # démarre MongoDB
npm run dev     # rechargement à chaud : interface sur 4200, API sur 3000
npm test        # tous les tests
```

Les tests n'ont pas besoin de Docker : ils téléchargent un MongoDB temporaire à la première exécution (plusieurs centaines de Mo). Le projet suit le TDD ; les conventions et les décisions sont dans [CLAUDE.md](CLAUDE.md).

## Licence et contenu

Le code est sous licence [MIT](LICENSE). Le dépôt ne contient aucun contenu officiel Pinnacle : le vôtre reste dans votre base locale.

Ce projet n'est ni affilié à Pinnacle Entertainment Group ni approuvé par celui-ci.
