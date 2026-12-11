# Carnet de Teyvat

## Installer l'application

- **Téléchargement direct** : page *Releases* du dépôt GitHub, fichier `Carnet de Teyvat_…_x64-setup.exe`. Double-clic, c'est installé, sans droits administrateur. L'installateur est publié par `.github/workflows/release.yml` à chaque tag `v*` (voir plus bas).
- **Depuis les sources** : double-clic sur `installer.bat`. Il installe les dépendances, compile l'installateur (Node.js et Rust requis), l'exécute en silencieux puis lance l'application.

## Publier une mise à jour

Les applications installées vérifient à chaque lancement la dernière release GitHub et proposent la mise à jour dans une fenêtre (téléchargement, installation, redémarrage).

1. Une seule fois : dans GitHub, *Settings > Secrets and variables > Actions > New repository secret*, nom `TAURI_SIGNING_PRIVATE_KEY`, valeur : le contenu du fichier `%USERPROFILE%\.tauri\carnet-de-teyvat.key`. **Sauvegardez ce fichier** : sans lui, plus aucune mise à jour ne sera acceptée par les applications déjà installées.
2. À chaque version : poussez vos commits, puis un tag avec un numéro plus grand que le précédent :
   ```
   git tag -a v0.2.0 -m "Farm de région et priorité des aptitudes"
   git push origin v0.2.0
   ```
   Le message du tag devient le texte de la fenêtre de mise à jour (sans message : la liste des commits depuis le tag précédent). Le workflow fixe lui-même le numéro de version, compile, signe et publie ; suivez-le dans l'onglet *Actions*.

Une fois installée, l'application est dans le menu Démarrer : tapez « Carnet de Teyvat » dans la recherche Windows. `lancer.bat` reste là pour le mode développement.

Icône : `src-tauri/icons/app-icon.svg` ; après une modification, régénérez les tailles avec `npx tauri icon src-tauri/icons/app-icon.svg`.

# Handoff: Carnet de Teyvat — Map Tracker Frame Redesign

## Overview
A redesigned "chrome" (frame/UI shell) around an interactive item-tracker map. The map content itself is untouched — this handoff is about the surrounding UI: floating navigation panel, character showcase, category browser, zoom controls, and top toolbar. Aesthetic: quiet, elegant fantasy/exploration theme (dark ink background, warm gold accents, serif display type), full-bleed map with floating glass panels rather than a boxed/docked layout.

## About the Design Files
The file in this bundle (`Carnet de Teyvat.dc.html`) is a **design reference built in HTML** — a working prototype showing intended look, layout, and interaction, not production code to copy directly. Recreate this design in the target codebase's existing environment (React, Vue, native, etc.) using its established component patterns and libraries. If no frontend framework exists yet in the target project, choose the most appropriate one and implement there.

## Fidelity
**High-fidelity.** Colors, typography, spacing, and interactions in the HTML file are final — treat exact hex/oklch values, font sizes, and spacing as the source of truth. `map-cropped-reference.png` is a placeholder/reference for the map imagery only — the actual map (tiles, pins, world art) is out of scope for this handoff and should be supplied by the target app's existing map system.

## Screens / Views
Single screen: **Map Tracker**.

### Layout
- Full viewport (`100vw` × `100vh`), `overflow: hidden`, `position: relative`.
- Base layer: full-bleed map image, `position: absolute; inset: 0`, `background-size: cover; background-position: center`, scaled via a `zoom` state (`transform: scale(zoom)`) and filtered by a contrast/brightness slider (`filter: brightness() saturate()`).
- A radial gradient + inset box-shadow vignette sits above the map for depth/legibility (does not block pointer events).
- Everything else is layered on top as independently positioned floating panels — nothing is docked/boxed except the sidebar (which floats but spans full height with margin).

### Components

**1. Corner brackets (viewport frame accent)**
- Four `L`-shaped brackets, one per screen corner, 34×34px, 2px gold border (`oklch(0.75 0.12 55 / 0.8)`), 18px inset from viewport edges, `pointer-events: none`. This is the only "frame" ornament — deliberately minimal.

**2. Brand emblem (top, floating)**
- Positioned in the gap between the sidebar's right edge and the right-side cluster (`left: 352px; right: 280px`, horizontally centered within that span via flex — NOT centered on the full viewport, to avoid collision at narrow widths).
- 44×44px circular ring (1.5px gold border) with a small rotated diamond glyph inside, glowing via `box-shadow`.
- Wordmark "Carnet de Teyvat" in Cinzel 600, `clamp(15px, 2vw, 24px)`, gold-to-white gradient text, `letter-spacing: 0.06em`, `white-space: nowrap` + ellipsis for narrow widths.
- Subtitle "EXPLORATION · TRACKER", 10px, `letter-spacing: 0.2em`, gold.

**3. Sidebar (floating, left, collapsible)**
- Container: `position: absolute; top: 26px; bottom: 26px; left: 26px; width: 300px`, rounded 22px, `background: oklch(0.12 0.02 260 / 0.9)`, heavy drop shadow, collapses via `transform: translateX(-340px)` + opacity fade (0.35s cubic-bezier(.4,0,.2,1)).
- Internal content is a **single scrollable column** (`overflow-y: auto` on the whole inner wrapper) — deliberately NOT split into a fixed header + a separately-scrolling list, so no section gets starved of vertical space on short viewports.
- **Character row** (not a boxed card — flat, inline): 42px circular portrait (radial gradient placeholder + thin gold ring), name in Cinzel 600 16px, element label 10px gold, `letter-spacing: 0.18em`.
- **Quest list**: flat rows, small 4px gold dot bullet + name (truncates with ellipsis) + count, no borders/backgrounds — just vertical gap.
- **Search bar**: icon + text input, bottom border only (no box), 12.5px text.
- **Category list**: each row is flat (glyph + name + count + rotating chevron), no badge/box background — hover/expanded state only tints the glyph color gold. Expanding reveals items as **flat rows** (icon glyph, name, count, small checkbox square) with a subtle hover background — no per-item card borders, kept deliberately plain for scanability.
- **Footer**: pinned via `margin-top: auto` inside the scroll column (so it sits at the bottom when content is short, but scrolls into view normally when content overflows) — label + count + 3px thin progress bar, gold fill.
- **Collapse handle**: separate floating circular button (40px, glass) at `left: 332px` (just past the sidebar's right edge), translates in sync with the sidebar via the same transform offset; arrow glyph rotates 180° when collapsed.

**4. Right cluster (floating, top-right)**
- Vertical stack, `gap: 12px`, right-aligned:
  - Small "CHASCA · ANÉMO" label pill (glass, gold text, no character art — just a text badge).
  - "Interactif" toggle pill: glowing dot (gold when on, gray when off) + label + "Alt+G" hint chip; toggles a boolean.
  - Contrast row: icon + custom-styled range slider (see Design Tokens) + folder icon button + reset/zoom-reset icon button.

**5. Zoom rail (floating, bottom-right)**
- Vertical 2-button stack (+ / −), 42×42px each, glass background, rounded 16px, divider line between buttons. Each click steps `zoom` state by 0.15 (clamped 0.8–2.2) and animates the map's `transform: scale()` over 0.35s.

**6. Attribution (floating, bottom, map-area-only)**
- Confined to the map region only: `left: 352px; right: 120px`, content centered within that span via flex (NOT viewport-centered) — this specifically avoids overlapping the sidebar's footer at short viewport heights.
- Single-line glass chip, 10.5px, `letter-spacing: 0.08em`.

## Interactions & Behavior
- **Sidebar collapse/expand**: toggled by the floating handle button; sidebar slides via `translateX` + fades opacity; handle button and brand emblem positions are NOT re-flowed (they're independently positioned), so their offsets are hand-tuned constants matched to the sidebar's collapsed/expanded width — replicate by driving all three from one shared "sidebar open" boolean.
- **Category expand/collapse**: click a category row to toggle its item list open; chevron rotates 180°.
- **Item checkbox**: click toggles a `checked` boolean per item, fills the small square with gold when true.
- **Search input**: controlled input, currently just captures text (no live filtering wired up — add if the target app needs it).
- **Contrast slider**: 0–100 range input; maps to `brightness()` and `saturate()` CSS filter values applied to the map layer (`brightness = 0.8 + value/250`, `saturate = 0.9 + value/500`).
- **Zoom +/-**: steps map scale by 0.15, clamped 0.8–2.2; reset icon button sets zoom back to 1.
- **Interactif toggle**: boolean, changes dot color/glow and pill border/background (gold when active, neutral gray/transparent when off).
- All transitions use `cubic-bezier(.4, 0, .2, 1)` easing, 0.3–0.35s duration.

## State Management
- `sidebarOpen: boolean`
- `interactive: boolean`
- `contrast: number` (0–100)
- `zoom: number` (0.8–2.2)
- `searchValue: string`
- `categories: Array<{ name, glyph, count, expanded, items: Array<{ name, icon, count, checked }> }>`
- Derived per category: `arrowRotate`, `glyphColor`, `hasItems`/`empty`, and per-item `checkBg` — all pure functions of the state above.

## Design Tokens

**Colors** (OKLCH):
- Background base: `#060a12` (near-black ink)
- Panel glass: `oklch(0.12 0.02 260 / 0.9)` (sidebar), `oklch(0.1 0.02 260 / 0.6–0.65)` (smaller floating chips, with `backdrop-filter: blur(6–10px)`)
- Gold accent (primary): `oklch(0.78 0.13 55)` — used for glyphs, active states, progress fill, dividers
- Gold, dim/border variant: `oklch(0.5–0.6 0.1 55 / 0.4–0.8)`
- Text primary: `oklch(0.95 0.01 90)`
- Text secondary: `oklch(0.7–0.85 0.01–0.02 90)`
- Text muted: `oklch(0.46–0.55 0.02 90)`
- Portrait placeholder gradient: `radial-gradient(circle at 35% 30%, oklch(0.55 0.13 25), oklch(0.24 0.07 300))`

**Typography**:
- Display/serif: **Cinzel** (Google Fonts), weights 500/600/700 — used for the brand wordmark, character name, progress figure.
- Body/UI: **Manrope** (Google Fonts), weights 400–700 — everything else.
- Sizes in use: 24px/19px/16px (names/headers), 13–14px (body/list rows), 10–11.5px (labels, counts, meta).
- Letter-spacing: wide tracking (0.14–0.22em) on all-caps micro-labels (ANÉMO, PROGRESSION, section eyebrows).

**Spacing/radius**:
- Sidebar corner radius: 22px. Buttons/chips: 8–16px. Small tiles: 8–9px.
- Sidebar internal horizontal padding: 22px.

**Effects**:
- Glass panels: `backdrop-filter: blur(6–12px)` + translucent background + soft outer shadow (`0 20–30px 60–80px oklch(0 0 0 / 0.4–0.55)`).
- Custom range slider: `appearance: none` track (4px, `oklch(0.32 0.03 258)`) + circular gold thumb (14px, glow via box-shadow) — browser default white track must be fully overridden, not just tinted via `accent-color`.

## Assets
- `map-cropped-reference.png`: placeholder reference for the map imagery region only (crop of the original screenshot, chrome removed). Do not treat as final map art — the real app's live map/tile layer goes here.
- No character portrait art is used — the character "avatar" is a generic gradient-fill circle placeholder (avoids using copyrighted game art). Replace with the target app's real character art/portraits.
- Google Fonts: Cinzel, Manrope (loaded via `<link>`, see file `<head>`).

## Files
- `Carnet de Teyvat.dc.html` — the full design reference (structure + inline styles + interaction logic in one file). Read this for exact markup structure, inline style values, and the state/interaction logic (near the bottom of the file, in the component class).
