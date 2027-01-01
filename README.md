# SWADE Arnok Repository

Création et stockage de personnages SWADE (PJ et PNJ), classés par univers, avec contrôle des règles. Application locale à destination des MJ.

## Prérequis

- Node `^22.22.3`, `^24.15.0` ou `>=26`
- Docker Desktop (démarré), pour MongoDB

## Utilisation

```sh
npm install
npm start          # MongoDB + API + interface : http://localhost:4200
npm test           # tous les tests
npm run db:down    # arrête MongoDB (les données sont conservées)
```

Les tests n'ont pas besoin de Docker : ils téléchargent un MongoDB temporaire à la première exécution (plusieurs centaines de Mo).

Sans Docker, `npm run dev` fonctionne avec un MongoDB existant, indiqué par la variable `MONGO_URI`.

## Organisation

| Dossier | Rôle |
|---|---|
| `packages/rules` | règles pures, partagées entre l'interface et l'API |
| `apps/api` | NestJS et Mongoose (`127.0.0.1:3000`) |
| `apps/web` | Angular et Material, traductions dans `public/i18n` |

## Contenu de jeu

Le dépôt ne contient aucun contenu officiel Pinnacle. Les atouts, handicaps et autres éléments s'importent dans votre base locale.

Ce projet n'est ni affilié à Pinnacle Entertainment Group ni approuvé par celui-ci.
