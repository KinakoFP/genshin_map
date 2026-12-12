# Carnet de Teyvat

## Installer l'application

- **Téléchargement direct** : page *Releases* du dépôt GitHub, fichier `Carnet de Teyvat_…_x64-setup.exe`. Double-clic, c'est installé, sans droits administrateur. L'installateur est publié par `.github/workflows/release.yml` à chaque tag `v*` (voir plus bas).

## Publier une mise à jour

Les applications installées vérifient à chaque lancement la dernière release GitHub et proposent la mise à jour dans une fenêtre (téléchargement, installation, redémarrage).

1. Une seule fois : dans GitHub, *Settings > Secrets and variables > Actions > New repository secret*, nom `TAURI_SIGNING_PRIVATE_KEY`, valeur : le contenu du fichier `%USERPROFILE%\.tauri\carnet-de-teyvat.key`. **Sauvegardez ce fichier** : sans lui, plus aucune mise à jour ne sera acceptée par les applications déjà installées.
2. À chaque version : poussez vos commits, puis un tag avec un numéro plus grand que le précédent :
   ```
   git tag -a v0.2.0 -m "Farm de région et priorité des aptitudes"
   git push origin v0.2.0
   ```
   Le message du tag devient le texte de la fenêtre de mise à jour (sans message : la liste des commits depuis le tag précédent). Le workflow fixe lui-même le numéro de version, compile, signe et publie ; suivez-le dans l'onglet *Actions*.

Une fois installée, l'application est dans le menu Démarrer : tapez « Carnet de Teyvat » dans la recherche Windows.

Icône : `src-tauri/icons/app-icon.svg` ; après une modification, régénérez les tailles avec `npx tauri icon src-tauri/icons/app-icon.svg`.

## Développer

Node.js et Rust requis.

- `npm install`, puis `npm run dev` : l'application en mode développement (rechargement à chaud).
- `npm run build` : l'installateur local, dans `src-tauri/target/release/bundle/nsis/`.
- `npm run typecheck` : vérification TypeScript.
- `npm run snapshot:characters` : rafraîchit les données de personnages intégrées à l'app (utilisées hors ligne au premier lancement).
