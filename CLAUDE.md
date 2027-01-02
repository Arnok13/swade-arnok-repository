# CLAUDE.md — SWADE Arnok Repository

Dépôt local de personnages SWADE par univers, pour les MJ. Langue de travail : français, vouvoiement, terminologie VF officielle de SWADE.

## Conventions

- **TDD** au front comme au back : test en échec d'abord.
- Règles de jeu : fonctions pures dans `packages/rules`. Le moteur et l'API renvoient des codes (`Anomaly.code`), jamais de texte affiché.
- Tout texte d'interface passe par Transloco ; `fr.json` et `en.json` ont les mêmes clés (testé).
- Accessibilité : RGAA et daltonisme. Jamais la couleur seule (libellé, icône ou forme en plus), couples bleu/orange plutôt que rouge/vert ou ambre/rouge, contraste d’au moins 4,5:1, noms accessibles explicites.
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
3. Moteur de règles de création (fait).
4. Personnages : assistant pas à pas (fait).
5. Duplication d'univers, avec ou sans personnages (fait).

## Repères

- Règles d'univers : effets déclaratifs (`Effect`) sur le budget de création ; `parseUniverse` valide la saisie pour l'API comme pour l'interface.
- Thèmes : `THEMES` (`packages/rules`), `apps/web/src/themes.scss`, `THEME_ICONS` (`core/themes.ts`) et les traductions `themes.*`.
- Import Foundry : `apps/api/src/foundry` lit une copie des compendiums ; `toElement` (`packages/rules`) normalise. Noms en anglais (langue des modules). Les tests utilisent une fausse installation (`test/foundry-fixture.ts`).
- Pièges des données importées (1er janvier 2027) : aucune compétence n'a `isCoreSkill` à vrai (désigner les compétences de base par leur clé) ; plusieurs capacités partagent la même clé (les référencer par `foundryId`) ; les effets actifs ne sont lus que pour les dés, statistiques et jets chiffrés.
- Catalogue : `resolveCatalogue` (base < compagnons < éléments propres) ; interdits = références `nature:clé` dans `universe.banned`, hors de `UniverseInput` pour qu'une modification de l'univers ne les efface pas.
- `npm start` : l'API sert l'application compilée (port 4200). Le relais de `ng serve` bloque par moments les réponses de plusieurs centaines de Ko (Node 26.13, Vite 8.4.6) ; reproduit avec un serveur HTTP minimal, ce n'est pas notre code.
- Versions : `elementRef` rapproche les versions d'un élément (ponctuation ; singulier ou pluriel pour les ascendances). Une seule est affichée ; le choix est dans `universe.versions`. La duplication d'univers devra copier `banned` et `versions`.
- Moteur de création : `validateCharacter` (`packages/rules`) reçoit le personnage, le budget, le catalogue résolu et les capacités. PNJ : prérequis (et éléments interdits ou inconnus) en avertissements, aucun contrôle de points ni de rang. Une dérogation vise un écart précis, chiffres compris.
- Bonus d'ascendance : effets Foundry sur les types de dé (ascendance et capacités accordées). Les armes naturelles ne sont pas importées .
- Assistant de personnage (étape 4) : ne proposer que les éléments autorisés dans l'univers (PJ comme PNJ). L'avertissement ou l'erreur « interdit » ne concerne que les personnages existants après un changement des règles.
- Pouvoirs et points de pouvoir de départ : lus dans la description de l'Atout Arcanes (`arcaneRules`), aucune valeur en dur. Il en va de même des pouvoirs imposés, de la liste autorisée et des lots des Mystic Powers, reconnus par le nom des pouvoirs du catalogue. Sans liste dans la description (livre de base, domaines du Clerc et du Druide), aucune restriction ; les pouvoirs créés pour l'univers sont toujours permis. Un pouvoir imposé ou fourni par un lot échappe au contrôle de rang. Les pouvoirs imposés sont attribués d'office (`CreationResult.powers.granted`, PJ et PNJ) : ils ne dépendent pas de `character.powers` et l'interface doit les afficher verrouillés.
- Personnages : la fiche saisie est validée par `parseCharacter` et stockée telle quelle ; la conformité est recalculée à chaque lecture, jamais enregistrée. `changeAncestry` et `rebase` conservent les types de dé achetés. Les codes d'écart du moteur ont tous une traduction (`anomalies.*`, liste testée dans `i18n.spec.ts`).
- Images d'univers (logo, fond) : hors de `UniverseInput` ; le fond est servi à part (`/api/universes/:id/background`). La duplication devra les copier. Sans logo, l'icône du thème reste.
- Capacités et ascendances composées : le coût des capacités est lu dans les tableaux des journaux Foundry (`parseAbilityValues`) ; une ascendance créée dans un univers doit totaliser `ancestryPoints` (2 par défaut), sinon refus (`element.ancestry.points`). Les ascendances importées ne sont pas contrôlées. Les capacités données à un PJ hors ascendance demandent une dérogation ; libres pour un PNJ.
- Progressions (PJ seulement ; un PNJ n’a ni rang ni progressions) : `character.progressions` (`progression.ts`), `advances` et `rank` en sont déduits. Les champs de la fiche restent ceux de la création, jugée au rang Novice ; `validateCharacter` renvoie `effective` (fiche après progressions), `creationHoldings` et `holdings`. Les exports et récapitulatifs lisent `effective`, jamais `character.attributes/skills/edges/hindrances`. Les Atouts de Background (catégorie contenant « Background », Arcanes compris) sont refusés en progression (`advance.background-edge`), sauf `universe.backgroundEdgesLater`. Les fiches antérieures ont des progressions « à préciser » (incomplètes). Foundry : `advances.mode` « expanded ».
- Handicaps : la dépense des points est confirmée (PJ) et relève le maximum affiché au lieu de le dépasser.
- Statistiques de la fiche (Allure, Parade, Résistance, Taille) : `derivedStats`, à partir des effets importés.
- Choix des Atouts : un PJ ne voit par défaut que les accessibles (désactivable), un PNJ voit tout avec avertissements. Les prérequis en texte libre restent proposés, marqués « À vérifier » ; « Arcane Background (…) » est vérifié.
- Textes libres de la fiche : `appearance` (description physique) et `backstory` (histoire), `STORY_MAX_LENGTH` caractères au plus ; dernière étape de l'assistant.
- Nom et occupation (`occupation`, 80 caractères) se saisissent à l’étape Identité ; la barre fixe les affiche, et enregistrer sans nom ramène au champ.
- Portrait facultatif (`portrait`, image en `data:` dans la fiche, réduite à 600 px) ; à conserver lors de la duplication.
- Statut affiché (`displayStatus`) : « Incomplet » tant qu'il reste des points ou le nom à saisir ; une fiche de PJ incomplète s’enregistre mais n’est pas exportable.
- Duplication (`POST /api/universes/:id/duplicate`) : copie réglages, interdits, versions, images, éléments propres et, à la demande, les fiches. Tout nouveau contenu lié à un univers doit y être ajouté.
- Effets (`data.modifiers` pour les statistiques, `data.rollModifiers` pour les jets) : gravité (`severity`), circonstance (`conditional`), précision (`note`). Pour les Atouts et Handicaps, les effets désactivés dans Foundry sont lus aussi : variante « (Minor) / (Major) » ou « Very X », sinon « selon circonstances ». Seuls les effets permanents à la gravité choisie comptent dans les statistiques ; les dés achetés et les points ne changent jamais. La fiche liste chaque effet avec sa cause ; le MJ peut en saisir sur ses Atouts et Handicaps. Les données de Foundry ne sont pas toujours fidèles (Phobia : −1 aux deux gravités, sans circonstance).
- Compendiums personnels : sources `world:<monde>/<compendium>` (`isPackSource`), lus dans les mondes SWADE de Foundry (objets seulement, sans les compendiums d'équipement ni les modules non officiels). Chaque univers choisit les siens (`universe.packs`) ; ordre de remplacement : base < compagnons < compendiums personnels < éléments propres.
- Exports : JSON pour Foundry VTT (`toFoundryActor`, `GET /api/universes/:id/characters/:cid/foundry`) et feuille PDF aux couleurs de l'univers (route `…/print`, impression du navigateur). Refusés pour un PJ non conforme ou incomplet ; un PNJ nommé est toujours exportable. Les documents d'origine des compendiums sont conservés à l'import (`FoundryDocument`) ; les dés exportés excluent les bonus que les effets ajoutent eux-mêmes ; le portrait n'est pas exporté (Foundry refuse les `data:`). À venir : « Torgan Stat Bloc », à détailler avec l'utilisateur (un autre projet à rapatrier).
- Compétences par défaut : `universe.coreSkills` (absent = celles du livre), hors de `UniverseInput` comme `banned` ; `resolveCatalogue` les reporte dans `data.universeCore`. La duplication doit les copier. « Unskilled Attempt d4−2 » (`UNSKILLED`) figure sur les fiches et l’export Foundry.
- Feuille PDF : compétences par défaut en italique avec « * » en exposant ; la ligne « Joueur » n’a de pointillé que vide.
- Torgan Stat Bloc (`toStatBloc`, `GET …/characters/:cid/stat-bloc`) : texte au format Torgan.net, donc libellés français dans `packages/rules` (exception à Transloco). Traductions et résumés officiels dans `local/stat-bloc-fr.json` (ignoré par Git). Normes : bonus permanents inclus dans les dés, situationnels entre parenthèses ; gravité des Handicaps seulement si elle est au choix ; seul l'Atout amélioré est listé ; un PNJ ne liste pas en Atouts ce qui figure dans une section ; sections dans l'ordre Capacités spéciales, Actions, Réactions, Équipement, Progressions ; code de dégâts sans espace, PA accolé ; pouvoirs en italique. Jamais de texte de règle anglais. Plus tard : armes, équipement, Richesse, détail des Progressions, Aspect des pouvoirs. `wildcard` : case « Joker » des PNJ ; pas de cercles de Blessure pour un Extra.
