# Astrolabe

An interactive map and farming planner for **Genshin Impact**, as an overlay: a transparent, always-on-top window that sits over the game. Keep the map in view while you play, tick off what you pick up and follow farming routes without leaving the game.

The data comes from the official HoYoLAB map (points, categories, sub-maps, community photos) and from [genshin-db](https://github.com/theBowja/genshin-db) (characters, weapons, ascension and talent costs, domain days). Everything updates on its own: a new character, region or sub-map shows up without updating the app.

## Features

### The map
- The whole Teyvat map and its sub-maps (Enkanomiya, the Chasm, the Ancient Sea, the Frostmoon…), with HoYoLAB's high-definition tiles.
- Every category from the official site: teleporters, chests, oculi, local specialties, enemies, world bosses, puzzles…
- Progress per category and overall: any point can be marked as collected (right-click a marker), counted across all maps.
- Click a marker to see the screenshot and hint players left on HoYoLAB (where the chest is, which wall to climb).
- Floors: points inside multi-level structures are detected and can be filtered by floor.

### Farming
- **Characters**: pick one or more characters, set their levels (character and talents), and the planner works out everything needed: gems, specialties, common materials, bosses, books, EXP and Mora. Combined view for the whole team, or a compact tile view.
- **Where to farm**: the team's farming spots are shown on the map, with what is left to collect.
- **Routes**: an optimised path through the points of a material (or specialties + bosses for the whole team), group by group, stopping once you have enough.
- **Region mode**: pick a region of Teyvat or of a sub-map (Frostmoon, Enkanomiya…); the map then shows only its chests and challenges, takes you there and offers a route through everything left, zone by zone. Leaving the mode brings back what you had on screen before.
- **Weapons**: each chosen character's signature weapon is suggested; you can also farm a single weapon ("Farm for a weapon", filtered by type and rarity). Ascension materials, enemies to farm and domain days.
- **Pre-farm**: upcoming characters and which of their materials can already be farmed before release.
- **Today's domains**: the characters whose talent books can be farmed today.
- **Talent priority**: the order recommended by the community (Genshin Impact Helper Team) to level each character's talents.

### The overlay
- **Alt+G**: switches between *interactive* (the window takes clicks) and *click-through* (clicks go to the game).
- **Alt+M**: minimap, a small square window that follows the current route in a corner of the screen.
- Adjustable window opacity and map contrast.
- HoYoLAB map announcements shown the first time you open the app after they are published.
- Updates offered automatically at launch.

The interface is in French.

## Installation

Windows 10 or 11 (64-bit).

1. Open the repository's [**Releases**](https://github.com/KinakoFP/genshin_map/releases) page and download the `Astrolabe_…_x64-setup.exe` file from the latest version.
2. Run it. The installer does not need administrator rights.
3. The app is then in the Start menu: type "Astrolabe" in Windows search.

Updating from a version called *Carnet de Teyvat* removes the old copy on its own; your saved data is kept.

On first launch the app downloads the map data (a few seconds), then keeps it cached. When a new version is out, a window offers to install it on the next launch.

To play with the overlay, run Genshin Impact in **borderless windowed** (or windowed) mode: a window cannot be drawn over a game in exclusive fullscreen.

### Your data
Collected points, character levels and settings are stored on your computer only, in `%APPDATA%\dev.genshinmap.overlay`. Uninstalling the app does not remove them.

### Custom tiles
The "folder" button in the toolbar opens a folder where you can drop your own tile images (`<row>-<column>.png`, `.jpg` or `.webp`) to replace HoYoLAB's.

## Credits

Made by **Kinako** ([@KinakoFP](https://github.com/KinakoFP)).

© 2026 Kinako. All rights reserved: see [LICENSE.md](LICENSE.md).

Map data: [HoYoLAB](https://act.hoyolab.com/ys/app/interactive-map/). Game data: [genshin-db](https://github.com/theBowja/genshin-db) and [Project Amber](https://gi.yatta.moe). Talent priorities: Genshin Impact Helper Team.

Genshin Impact is a trademark of HoYoverse; this project is not affiliated with it.
