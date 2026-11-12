# Prototype overlay Tauri

Vérifie sur Windows que l'overlay Tauri remplace `electron-overlay-window`.

## Lancer (Windows)
Prérequis : Rust (rustup, toolchain MSVC) + WebView2 (déjà présent sous Windows 11).

```
cd tauri-proto/src-tauri
cargo run
```

## À tester
1. Lance Genshin en **mode fenêtré sans bordure** (ou fenêtré). Le plein écran exclusif n'accepte aucun overlay.
2. L'overlay (cadre pointillé + panneau) se cale sur la zone client de « Genshin Impact ».
3. Il se cache quand le jeu n'est plus au premier plan (Alt+Tab), et réapparaît au retour.
4. Alt+G : passe en `click-through` (les clics atteignent le jeu, le focus revient au jeu), puis revient en `interactif`.
5. Déplace/redimensionne la fenêtre du jeu : l'overlay suit (polling 250 ms).

Sur macOS/Linux, c'est une simple fenêtre transparente toujours au premier plan (pas de calage sur le jeu).
