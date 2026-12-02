# Street Survival map editor

Open `/editor.html` (production: https://the-block-tau-eight.vercel.app/editor.html). For development, run `pnpm dev` and open that path. The editor is a separate Vite entry with its own camera and UI. It does not load the game bootstrap, run combat, or read/write player saves.

## Workflow

1. Start with **Current map** or **Blank island**. The current-map starter reuses the city's building prefabs, road centerlines, loot locations, nature models, jail perimeter, harbor assembly and spawn markers. River segments and base terrain are editable authoring approximations; this is not a simulation of every runtime terrain detail.
2. Search the library, choose a category, pick an asset, then click/tap to place it. Press **R** to turn the placement 90°. Escape returns to selection. Use the height control or **On surfaces** to furnish upper floors.
3. Select in the viewport or choose **Scene objects** in the library. Use Move, Rotate and Scale gizmos, or enter exact transforms in Properties. Shift-click selects several objects for move/rotate, duplication or shared metadata changes. Locked objects must be unlocked first.
4. Draw roads using successive endpoints. Set their width in the inspector. To shape the island, choose Shoreline and drag its amber vertices. Shift-click inserts a vertex on the nearest edge; Delete removes the selected vertex. Invalid coastlines are rejected.
5. Hide roofs or set a Cutaway height to work inside buildings. Existing building furniture and the jail/harbor assemblies are grouped prefabs; place individual library props to add detail. Layer visibility and solid-bound overlays help inspect the layout. Solid bounds are approximate object boxes, not the game's precise doorway physics.
6. **Save draft** writes only to the editor's IndexedDB database (`street-survival-map-editor-v1`). Changes autosave after a short delay. This draft belongs to this browser/device, does not sync between phones, and can be removed by clearing site data.
7. **Export ZIP** is the complete backup/share file, including custom GLBs. JSON is useful for reviewing layout data but does not embed custom models. Import a ZIP to continue on another device. Invalid files leave the current layout in place.

**Exports do not publish changes to the playable game.** Share the ZIP for a separate, reviewed integration step. Behavior, loot tier, respawn time and collision flags are authoring metadata for that step; NPC markers do not spawn active AI in the editor.

## Models and limits

The catalog includes the existing buildings, wooden construction pieces, loot chests, street and warehouse props, nature models, crafting stations, plus simple road, terrain, furniture, fence, dock and spawn-marker primitives. Import additional self-contained GLB v2 models with embedded textures. Imported models are grounded/centered automatically; adjust their scale in Properties. The editor limits projects to 2,000 objects, 12 custom models, 16 MB per model and 32 MB of custom models per project. Terrain uses a 640 × 640 m authoring area matching the current 3D prototype.

Undo/redo retains 40 layout snapshots per session. **Versions** stores up to 20 named snapshots plus five automatic recovery snapshots before replacing the layout (new map, import, restore). Restoring is undoable. Each saved version includes its own imported models, deduplicated by content; reimporting a different GLB with the same asset ID does not overwrite bytes needed by undo or earlier versions. Versions and autosave belong to this browser/device; export ZIPs for portable backups. Existing version-1 map documents and editor drafts remain readable. If restoring browser storage fails, autosave pauses to protect the original draft. Imported files are treated as asset data, never as instructions or executable scripts. External texture/buffer URLs are rejected.

## Controls

- Drag: pan; right-drag: orbit; wheel: zoom. Touch: one finger pans, two fingers zoom/orbit.
- G / T / S: move / rotate / scale gizmo. R: turn 90°. F: focus selection.
- Delete: remove selection (or shoreline vertex).
- Ctrl/Command D: duplicate; Ctrl/Command Z: undo; Ctrl/Command Shift Z or Ctrl Y: redo; Ctrl/Command S: save draft.

On narrow screens, open **Catalog** and **Properties** from the scrolling toolbar. Close a drawer with × to return to the viewport.

## Placement and access

The searchable library uses on-demand model thumbnails and categories for interiors, construction, street props, roads, resources, loot and world setup. The current-map starter includes the timber yard and numbered police patrol routes. Scene-object search helps locate existing placements.

**Grid**, **Height step** and **Angle** configure snapping independently. Imported models use uniform scale, preserving their proportions; primitives such as roads and plot boundaries can resize on each axis. **Reset original proportions** restores a model's original scale. **Prevent overlaps** rejects new placements that overlap another solid in the same layer or obstruct an entrance/stair clearance. Stacked objects on separate floors and props inside building shells remain possible. Disable this check for intentional assemblies. Manual transforms remain editable; run the audit afterward.

**Access guides** shows entrances, door swing envelopes, stairs/headroom, and nearest street connections. **Face road** rotates a building's selected primary entrance toward its nearest road edge. **Check access** lists likely blocked doors/stairs/paths, missing street connections, misplaced plots, and inconsistent patrol setup; click a result to focus it. These are conservative bounds checks, not a full navigation simulation. Named door-hinge/stair geometry supplies guides for supported buildings. For untagged custom GLBs, place **Door clearance**, **Stair clearance** or **Walkway clearance** markers, resize them and link them to the building. Linked guides follow the building's transforms and duplication.

## World setup

Choose a marker/resource/loot object and edit **WORLD SETUP**, either before placement or in the selected object's inspector:

- Housing: plot width/depth, purchase price and daily upkeep.
- Capture point: controlled resource, radius, capture time and reward amount.
- Loot: tier, respawn delay, spawn count and spread.
- Resources: wood/rock/sulfur/metal, yield, count, spread, respawn delay, randomized relocation.
- NPCs: difficulty behavior, weapon, count, spread, optional patrol route.
- Patrol waypoint: route name, order, wait time, loop flag. NPC route names must match. Duplicating a whole route creates a separate route and relinks selected NPCs.

**Zones & patrols** displays radii and ordered route connections. Old objects without setup metadata can use **Configure** to add it. These settings are exported authoring data; they do not change live housing, captures, spawns or AI until a separate game integration is implemented.
