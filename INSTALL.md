# Installer SWADE Arnok Repository en local

## Prérequis

| Logiciel | Version | Rôle |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | `^22.22.3`, `^24.15.0` ou `26` et plus | exécute l'application (`npm` est fourni avec) |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | récente | fait tourner la base de données MongoDB |
| [Git](https://git-scm.com/) | récente | récupère le projet |
| [Foundry VTT](https://foundryvtt.com/) avec le système SWADE | — | fournit le contenu de jeu à importer |

**MongoDB n'est pas à installer** : au premier lancement, Docker télécharge l'image `mongo:8` et crée la base tout seul. Si vous préférez vous passer de Docker, voir [Sans Docker](#sans-docker).

### Installer Node.js

- **Windows** : téléchargez l'installateur « LTS » sur [nodejs.org](https://nodejs.org/fr/download) et gardez les options proposées, ou tapez dans PowerShell :

  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```

- **macOS et Linux** : suivez les instructions de [nodejs.org](https://nodejs.org/fr/download) pour votre système. Les paquets des distributions Linux sont souvent trop anciens.

Ouvrez ensuite un **nouveau** terminal et vérifiez :

```sh
node --version
npm --version
```

Sous Windows, si PowerShell répond que « l'exécution de scripts est désactivée sur ce système », autorisez les scripts pour votre compte (sans droits d'administrateur), puis recommencez :

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

Les scripts présents sur votre ordinateur peuvent alors s'exécuter ; ceux téléchargés d'Internet doivent rester signés. Si vous préférez ne rien changer, ou si votre entreprise l'interdit, utilisez l'**Invite de commandes** (`cmd`), ou tapez `npm.cmd` à la place de `npm`.

### Installer Docker

- **Windows** : installez [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), ou tapez dans PowerShell :

  ```powershell
  winget install Docker.DockerDesktop
  ```

  Docker Desktop s'appuie sur WSL 2. S'il le réclame, lancez `wsl --install` dans un PowerShell ouvert en administrateur, puis redémarrez l'ordinateur. La virtualisation doit être activée dans le BIOS (elle l'est le plus souvent).
- **macOS** : installez [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) en choisissant la version de votre processeur (Apple ou Intel).
- **Linux** : installez [Docker Engine](https://docs.docker.com/engine/install/) avec le module Compose, puis [autorisez votre compte](https://docs.docker.com/engine/install/linux-postinstall/) à utiliser Docker sans `sudo`.

### Démarrer Docker Desktop

Docker doit être démarré avant `npm start`.

- **Windows** : ouvrez le menu Démarrer, tapez « Docker Desktop » et lancez-le.
- **macOS** : ouvrez **Docker** depuis le dossier Applications.
- **Linux** (Docker Engine) : `sudo systemctl start docker`.

Au premier lancement de Docker Desktop, acceptez les conditions d'utilisation ; la création d'un compte n'est pas nécessaire. Attendez que l'indication **Engine running** apparaisse en bas à gauche de la fenêtre. Vous pouvez ensuite la fermer : Docker continue de fonctionner, son icône (une baleine) restant dans la zone de notification.

Pour ne plus avoir à le lancer, cochez dans Docker Desktop **Settings > General > Start Docker Desktop when you sign in to your computer**.

Vérifiez ensuite :

```sh
docker --version
docker compose version
docker info
```

`docker info` échoue tant que Docker n'est pas démarré.

Docker Desktop est gratuit pour un usage personnel ; ses conditions sont différentes pour les grandes entreprises.

## Installation

```sh
git clone https://github.com/Torgan-net/swade-arnok-repository.git
cd swade-arnok-repository
npm install
```

## Lancement

Démarrez Docker Desktop, ouvrez un terminal **dans le dossier du projet** (`cd swade-arnok-repository`), puis :

```sh
npm start
```

Toutes les commandes `npm` et `docker compose` de cette page se lancent depuis ce dossier.

La commande démarre MongoDB (dans Docker), compile le projet et lance l'application. Attendez le message « Application disponible », puis ouvrez <http://localhost:4200>.

> **Laissez le terminal ouvert** tant que vous utilisez l'application : le fermer l'arrête. Vous pouvez le réduire dans la barre des tâches.

Le premier lancement est plus long : Docker télécharge l'image MongoDB.

Pour importer le contenu de jeu, suivez la guide d'utilisation du [README](README.md#1-importer-le-contenu-de-jeu).

## Arrêt

1. `Ctrl+C` dans le terminal arrête l'application.
2. `npm run db:down` arrête MongoDB. Les données sont conservées.

## Mise à jour

Arrêtez l'application, puis :

```sh
git pull
npm install
npm start
```

Quand une mise à jour lit de nouvelles informations dans les compendiums, réimportez le contenu depuis **Contenu de jeu**. Vos univers et personnages ne sont pas touchés.

## Sauvegarde et restauration

Univers, personnages et contenu importé sont dans la base MongoDB, conservée par Docker dans un volume. Les commandes suivantes se lancent depuis le dossier du projet, MongoDB démarré (`npm run db:up`). Sous Windows, utilisez PowerShell.

Sauvegarder dans le fichier `sauvegarde.archive` :

```sh
docker compose exec mongo mongodump --db=swade-arnok-repository --archive=/tmp/sauvegarde.archive
docker compose cp mongo:/tmp/sauvegarde.archive sauvegarde.archive
```

Restaurer (**remplace** les données actuelles) :

```sh
docker compose cp sauvegarde.archive mongo:/tmp/sauvegarde.archive
docker compose exec mongo mongorestore --archive=/tmp/sauvegarde.archive --drop
```

La sauvegarde contient le contenu importé de vos livres : ne la publiez pas.

> `docker compose down -v` efface le volume, donc toutes les données.

## Réglages

Deux variables d'environnement sont prises en compte :

| Variable | Valeur par défaut | Rôle |
| --- | --- | --- |
| `PORT` | `4200` | port de l'application |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/swade-arnok-repository` | base à utiliser |

Exemple sous PowerShell :

```powershell
$env:PORT = "4300"; npm start
```

### Sans Docker

Installez [MongoDB Community Server](https://www.mongodb.com/try/download/community) 8 (sous Windows : `winget install MongoDB.Server`) et laissez-le tourner en service. Les commandes de sauvegarde ci-dessus deviennent alors `mongodump` et `mongorestore`, fournis par les [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools).

Avec ce MongoDB, indiquez-le dans `MONGO_URI` si son adresse diffère de celle par défaut, puis :

```sh
npm run build
npm start -w @swade-repo/api
```

## Dépannage

| Symptôme | Solution |
| --- | --- |
| « l’exécution de scripts est désactivée sur ce système » (`npm.ps1`) | Voir [Installer Node.js](#installer-nodejs). |
| « Could not read package.json » (`ENOENT`) | Le terminal n'est pas dans le dossier du projet : `cd swade-arnok-repository`, puis relancez la commande. |
| `npm start` échoue sur `docker compose` | [Démarrez Docker Desktop](#démarrer-docker-desktop) et attendez qu'il soit prêt. |
| Le navigateur ne peut pas se connecter à `localhost:4200` | L'application n'est pas démarrée : lancez `npm start`, attendez « Application disponible » et laissez le terminal ouvert. |
| Port 4200 ou 27017 déjà utilisé | Fermez le programme qui l'occupe, ou changez `PORT` (pour l'application). |
| « Ce dossier ne contient pas de données Foundry VTT » | Indiquez le dossier qui contient `Data` (« User Data Path » dans Foundry). |
| Un module ou un monde manque à l'analyse | Vérifiez qu'il utilise SWADE et contient un compendium d'objets utiles à la création (l'équipement seul n'est pas listé). |
| La page ne répond plus après une mise à jour | Rechargez-la. |
| En développement (`npm run dev`), une grosse réponse reste bloquée | Rechargez la page ; `npm start` n'est pas concerné. |
| Les tests de l'API échouent au démarrage de MongoDB | Relancez-les : sous Windows, un fichier temporaire est parfois verrouillé. |

## Traductions du Torgan Stat Bloc (facultatif)

Créez `local/stat-bloc-fr.json` à la racine du projet. Ce dossier est ignoré par Git, car les résumés d'Atouts proviennent d'ouvrages officiels : ne le publiez pas, et pensez à le sauvegarder.

```json
{
  "ancestries": { "human": "Humains" },
  "skills": { "fighting": "Combat" },
  "edges": { "frenzy": "Frénésie" },
  "hindrances": { "greedy": "Cupide" },
  "summaries": { "Frénésie": "Résumé de l'Atout." },
  "actions": { "Frénésie": "Effet affiché avec les Actions." }
}
```

Les clés sont les noms anglais en minuscules, sauf pour `summaries` et `actions`, indexés par le nom français.
