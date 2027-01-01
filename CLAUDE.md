# CLAUDE.md — SWADE Arnok Repository

Dépôt local de personnages SWADE par univers, pour les MJ. Langue de travail : français, vouvoiement, terminologie VF officielle de SWADE.

## Conventions

- **TDD** au front comme au back : test en échec d'abord.
- Règles de jeu : fonctions pures dans `packages/rules`. Le moteur et l'API renvoient des codes (`Anomaly.code`), jamais de texte affiché.
- Tout texte d'interface passe par Transloco ; `fr.json` et `en.json` ont les mêmes clés (testé).
- Modules ES partout : imports relatifs en `.js` dans `apps/api` et `packages/rules`. Importer `mongoose` par défaut (les exports nommés échouent sous Node, pas sous Vitest).
- Aucun contenu officiel Pinnacle dans le dépôt (il est destiné à GitHub).

## Décisions (1er janvier 2027)

- Contenu de jeu : import depuis les compendiums Foundry VTT.
- Compagnons : Fantasy et Science-fiction d'abord, Horreur ensuite, Super-pouvoirs en dernier.
- Ascendances : éléments d'univers (définir, ajouter, interdire), comme les atouts, handicaps, compétences et pouvoirs.
- Progressions et personnages au-delà de Novice : plus tard, mais le modèle doit le permettre.
- PNJ : aucun contrôle de points ni de rang ; seulement des avertissements sur les prérequis.
- PJ non conforme : enregistrable, clairement identifié, non exportable (JSON, puis PDF). Le MJ peut accepter un écart par dérogation : le PJ redevient exportable, et la dérogation reste visible sur la fiche.
- Changement des règles d'un univers : les personnages sont revérifiés et signalés, jamais modifiés.
- Export vers Foundry VTT : option future.
- Thèmes visuels par grand type d'univers (Fantasy, Western, Science-fiction, Horreur, Super-pouvoirs…) : l'univers porte son thème, choisi indépendamment de ses compagnons. Liste de thèmes prédéfinis (plus un neutre par défaut), pas d'éditeur ; elle doit rester extensible.

## Étapes

1. Socle (fait).
2. Univers : gestion, thèmes, compagnons, règles, import Foundry, catalogue, éléments propres et interdits (fait).
3. Moteur de règles de création.
4. Personnages : assistant pas à pas.
5. Duplication d'univers, avec ou sans personnages.

## Repères

- Règles d'univers : effets déclaratifs (`Effect`) sur le budget de création ; `parseUniverse` valide la saisie pour l'API comme pour l'interface.
- Thèmes : `THEMES` (`packages/rules`), `apps/web/src/themes.scss`, `THEME_ICONS` (`core/themes.ts`) et les traductions `themes.*`.
- Import Foundry : `apps/api/src/foundry` lit une copie des compendiums ; `toElement` (`packages/rules`) normalise. Noms en anglais (langue des modules). Les tests utilisent une fausse installation (`test/foundry-fixture.ts`).
- Pièges des données importées (1er janvier 2027) : aucune compétence n'a `isCoreSkill` à vrai (désigner les compétences de base par leur clé) ; plusieurs capacités partagent la même clé (les référencer par `foundryId`) ; les effets actifs ne sont pas encore importés.
- Catalogue : `resolveCatalogue` (base < compagnons < éléments propres) ; interdits = références `nature:clé` dans `universe.banned`, hors de `UniverseInput` pour qu'une modification de l'univers ne les efface pas.
- `npm start` : l'API sert l'application compilée (port 4200). Le relais de `ng serve` bloque par moments les réponses de plusieurs centaines de Ko (Node 26.13, Vite 8.4.6) ; reproduit avec un serveur HTTP minimal, ce n'est pas notre code.
- Versions : `elementRef` rapproche les versions d'un élément (ponctuation ; singulier ou pluriel pour les ascendances). Une seule est affichée ; le choix est dans `universe.versions`. La duplication d'univers devra copier `banned` et `versions`.
