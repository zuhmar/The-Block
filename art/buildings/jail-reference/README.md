# Reference-built jail · Blender source

Built locally in Blender from the approved coordinated jail reference sheet, especially `art/building-kits/jail-meshy/references/entrance.png`. This is a new asset alongside the existing game models; it does not replace the live jail or its collision/door systems.

- `jail-compound.blend`: editable source, with named collections, separate doors and hinges, packed entrance reference, materials, studio lighting and a preview camera.
- `jail-building.glb`: standalone U-shaped jail, grounded at local origin, using the existing 16 × 14 m shell plan. Raised roof trim and HVAC extend above the 5.5 m walls.
- `jail-compound.glb`: complete assembly within the existing 34 × 34 m perimeter. The jail sits 5 m toward the rear, leaving the exercise courtyard clear.
- `preview.png`: rendered compound preview.
- `report.json`: measured geometry/export sizes and reference hash.

Reference details are modeled geometry: gray concrete panel seams and belt courses, rounded navy parapets, recessed barred windows, yellow safety stripes, amber entrance lamps, double steel doors and rooftop ventilation. Four identical octagonal guard towers have cyan glazing, catwalk railings, stairs and searchlights. The courtyard has basketball markings, a hoop, benches, exercise equipment and a bin. Fences use actual open diagonal wire geometry, continuous shared post positions, and clear vehicle/pedestrian openings.

PBR materials are embedded and texture-free; the Blender source also embeds the entrance reference for review. GLB static meshes are batched by material and role; doors keep independent named hinge parents for later animation. No animation clips, runtime collision changes, or gameplay integration are included. The source preserves individual modeled components for editing. The bridge and surrounding island remain separate existing assets.

Rebuild from the repository root:

```sh
blender -b -t 4 --python-exit-code 1 --python packages/art-tools/build-jail-reference.py
```

Validate the saved source and self-contained exports:

```sh
blender -b -t 4 --python-exit-code 1 --python packages/art-tools/check-jail-reference.py
```

`validation.json` records the reopened source, applied unit scales, all 11 pivot hierarchies, four towers, open courtyard, clear vehicle opening and self-contained GLBs. The building export has 28,412 triangles across 36 mesh batches; the compound has 65,360 triangles across 59 mesh batches. These are asset checks, not runtime navigation or collision tests.
