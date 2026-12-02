# Family homes · reference-led Blender models

Two distinct standalone environmental homes, built from `reference.jpg` in the existing glossy cartoon style. No buildings on the live map, gameplay systems or player saves are changed by this asset delivery.

## Family ranch

`family-ranch/family-ranch.blend` contains the editable single-story ranch: sage siding over cream masonry, a hip roof, covered porch and railings, attached garage, three bedrooms, bathroom, kitchen/dining space, living room and connecting hallway. The garage has a separate overhead-door pivot. Main interior footprint: 16 × 10 m, plus garage and porch. Floor elevation: 0.3 m.

## Three-bedroom house

`three-bedroom/three-bedroom.blend` contains the editable two-story house: red brick lower walls, ivory siding above, gabled roof, two-level bay window, front porch and a one-story side kitchen. Upstairs has three furnished bedrooms, a bathroom, central hall, stair corridor and landing. Downstairs has living/dining space, kitchen and entry/stairs. Main footprint: 10 × 10 m, plus bay, kitchen wing and porch. Floor elevations: 0.3 and 3.5 m. A continuous 16-step stair connects them through a real floor opening.

## Files and use

Each house includes:

- An editable `.blend` with separate shell, roof, interior and door components, named hinges, packed reference, materials, lighting and preview camera.
- `exports.zip`, containing the self-contained furnished GLB and its lighter exterior `-lod.glb`. Extract before importing into a game or 3D application. ZIP packaging preserves the full GLBs while reducing storage/download size.
- `layout.json`, with room rectangles, wall openings, door anchors, floor levels, footprint and stairs for later collision/interaction integration.
- `report.json` with measured mesh and triangle counts, and `preview.jpg` rendered from the native model.

Furnishings are original Blender geometry, including beds, wardrobes, lamps, sofas, tables/chairs, kitchens, refrigerators, bathroom fixtures and garage detail. PBR colors are embedded; window glass uses transparency. Static geometry is merged by material/role in the exports while door leaves retain separate named hinge parents. Distance exports omit interiors and fine detail. There are no external texture dependencies in the GLBs.

`validation.json` records reopening both Blender files, applied unit scales, three beds/bedrooms per house, matching door openings, connected room plans, a usable upper landing, stair headroom, outward gable/upward floor normals and valid packaged GLBs. Room connectivity checks use the authored wall/opening plan with doors open; these are asset checks, not a live-game collision or multiplayer test. Runtime door/garage controllers and map placement remain a separate integration step.

Rebuild and validate from the repository root:

```sh
blender -b -t 4 --python-exit-code 1 --python packages/art-tools/build-family-homes.py
blender -b -t 4 --python-exit-code 1 --python packages/art-tools/check-family-homes.py
```

Set `STB_BUILD_HOME=family-ranch` or `STB_BUILD_HOME=three-bedroom` to rebuild one home. The source generation sheet remains preserved in `/workspace/generated_images/exec-3836d6fc-d7a7-4653-8456-97a6740b7b44.png` in this working environment; the repository contains a compact reference copy.
