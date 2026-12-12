# Carnet de Teyvat

Carte interactive et planificateur de farm pour **Genshin Impact**, sous forme d'overlay : une fenêtre transparente, toujours au premier plan, posée par-dessus le jeu. On garde la carte sous les yeux en jouant, on coche ce qu'on ramasse, et on suit des itinéraires de farm sans quitter le jeu.

Les données viennent de la carte officielle HoYoLAB (points, catégories, sous-cartes, photos de la communauté) et de [genshin-db](https://github.com/theBowja/genshin-db) (personnages, coûts d'élévation et d'aptitudes, jours des domaines). Tout se met à jour tout seul : un nouveau personnage, une nouvelle région ou une nouvelle sous-carte apparaissent sans mise à jour de l'application.

## Fonctionnalités

### La carte
- Toute la carte de Teyvat et ses sous-cartes (Enkanomiya, le Gouffre, la Mer d'antan, la Lune de givre…), avec les tuiles haute définition de HoYoLAB.
- Toutes les catégories du site officiel : téléporteurs, coffres, oculus, spécialités régionales, ennemis, boss de monde, énigmes…
- Progression par catégorie et globale : chaque point peut être coché comme ramassé (clic droit sur un marqueur), et la progression est comptée sur toutes les cartes.
- Clic sur un marqueur : la capture d'écran et l'indice laissés par les joueurs sur HoYoLAB (où est le coffre, quel mur escalader).
- Étages : les points des structures à plusieurs niveaux sont repérés et filtrables par étage.

### Le farm
- **Personnages** : choisissez un ou plusieurs personnages, réglez leurs niveaux (personnage et aptitudes), et le carnet calcule tout ce qu'il faut : gemmes, spécialités, matériaux communs, boss, livres, EXP et Mora. Vue cumulée pour toute l'équipe, ou affichage réduit en tuiles.
- **Où farmer** : les lieux de farm de l'équipe s'affichent sur la carte, avec ce qui reste à ramasser.
- **Itinéraires** : un trajet optimisé à travers les points d'un matériau (ou spécialités + boss de toute l'équipe), groupe par groupe, qui s'arrête quand la quantité nécessaire est atteinte.
- **Mode région** : choisissez une région de Teyvat ou d'une sous-carte (Lune de givre, Enkanomiya…) ; la carte n'affiche plus que ses coffres et épreuves, vous y emmène et propose un itinéraire à travers tout ce qui reste, zone par zone. En quittant le mode, l'affichage d'avant revient.
- **Armes** : l'arme signature est proposée pour chaque personnage choisi ; on peut aussi farmer une arme seule (« Farmer pour une arme », filtrée par type et rareté). Matériaux d'élévation, ennemis à farmer et jours des domaines.
- **Préfarm** : les personnages à venir et ceux de leurs matériaux qu'on peut déjà farmer avant leur sortie.
- **Domaines du jour** : les personnages dont les livres d'aptitude se farment aujourd'hui.
- **Priorité des aptitudes** : l'ordre conseillé par la communauté (Genshin Impact Helper Team) pour monter les aptitudes de chaque personnage.

### L'overlay
- **Alt+G** : bascule entre *interactif* (la fenêtre prend les clics) et *traversant* (les clics passent au jeu).
- **Alt+M** : mini-carte, une petite fenêtre carrée qui suit l'itinéraire en cours dans un coin de l'écran.
- Opacité de la fenêtre et contraste de la carte réglables.
- Mises à jour proposées automatiquement au lancement.

## Installation

Windows 10 ou 11 (64 bits).

1. Ouvrez la page [**Releases**](https://github.com/KinakoFP/genshin_map/releases) du dépôt et téléchargez le fichier `Carnet de Teyvat_…_x64-setup.exe` de la dernière version.
2. Lancez-le. L'installation ne demande pas de droits administrateur.
3. L'application est ensuite dans le menu Démarrer : tapez « Carnet de Teyvat » dans la recherche Windows.

Au premier lancement, l'application télécharge les données de la carte (quelques secondes), puis les garde en cache. Quand une nouvelle version sort, une fenêtre propose de l'installer au lancement suivant.

Pour jouer avec l'overlay, mettez Genshin Impact en **plein écran fenêtré** (ou en fenêtré) : une fenêtre ne peut pas s'afficher par-dessus un jeu en plein écran exclusif.

### Vos données
Les points cochés, les niveaux des personnages et les réglages sont enregistrés sur votre ordinateur uniquement, dans `%APPDATA%\dev.genshinmap.overlay`. Désinstaller l'application ne les supprime pas.

### Tuiles personnalisées
Le bouton « dossier » de la barre d'outils ouvre un dossier où l'on peut déposer ses propres images de tuiles (`<ligne>-<colonne>.png`, `.jpg` ou `.webp`) pour remplacer celles de HoYoLAB.

## Développer

Prérequis : [Node.js](https://nodejs.org) (18 ou plus) et [Rust](https://rustup.rs). Sous Windows, il faut aussi les *Microsoft C++ Build Tools* et WebView2 (déjà présent sur Windows 11) — voir les [prérequis Tauri](https://tauri.app/start/prerequisites/).

```bash
git clone https://github.com/KinakoFP/genshin_map.git
cd genshin_map
npm install
npm run dev
```

`npm run dev` lance l'application en mode développement, avec rechargement à chaud de l'interface.

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Application en mode développement |
| `npm run build` | Installateur local, dans `src-tauri/target/release/bundle/nsis/` |
| `npm run typecheck` | Vérification TypeScript |
| `npm run snapshot:characters` | Rafraîchit les données de personnages intégrées à l'app (utilisées hors ligne au premier lancement) |

### Personnages à venir (onglet Préfarm)
Aucune source publique ne liste les personnages annoncés avec leurs matériaux : on les ajoute à la main dans `src/renderer/src/data/upcoming.ts` (nom, portrait, élément, rareté, date de sortie et identifiants des matériaux ; un exemple est en tête du fichier). Les identifiants sont ceux du jeu, visibles dans l'adresse des pages de matériaux de [Project Amber](https://gi.yatta.moe/fr/archive/material). L'application retrouve elle-même le nom, la rareté et les quantités d'un build complet, et indique ce qui est déjà farmable.

### Organisation du code
- `src/renderer/src` : l'interface (React + Leaflet). `components/` pour les panneaux et la carte, `lib/` pour les calculs (coûts, itinéraires, correspondance matériaux ↔ catégories de la carte), `hooks/` pour le chargement des données.
- `src/shared` : les types partagés (données de la carte HoYoLAB, personnages).
- `src-tauri/src` : la partie Rust : appels à HoYoLAB et genshin-db avec cache, fenêtre overlay et raccourcis globaux, points cochés, mises à jour.

L'icône de l'application est `src-tauri/icons/app-icon.svg` ; après une modification, régénérez les tailles avec `npx tauri icon src-tauri/icons/app-icon.svg`.

## Crédits

Données de carte : [HoYoLAB](https://act.hoyolab.com/ys/app/interactive-map/). Données de jeu : [genshin-db](https://github.com/theBowja/genshin-db). Priorités d'aptitudes : Genshin Impact Helper Team. Genshin Impact est une marque de HoYoverse ; ce projet n'y est pas affilié.
