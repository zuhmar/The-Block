import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  makeObject,
  validateMap,
  duplicateObjects,
  type MapDocument,
  type MapObject,
} from "../apps/client/src/editor/document";
import { defaultSetup } from "../apps/client/src/editor/setup";
import {
  auditMap,
  followAccessMarkers,
  nearestRoad,
  objectBounds,
  placementProblems,
  type AccessArea,
} from "../apps/client/src/editor/checks";
import { extractAccess, worldGuide } from "../apps/client/src/editor/access";
import {
  exportBundle,
  importBundle,
  mergeImportedAssets,
} from "../apps/client/src/editor/storage";
function doc(objects: MapObject[] = []): MapDocument {
  return {
    format: "street-survival-map",
    version: 1,
    name: "Workshop test",
    worldSize: 640,
    coast: [
      { x: -200, z: -200 },
      { x: 0, z: -220 },
      { x: 200, z: -200 },
      { x: 200, z: 200 },
      { x: 0, z: 220 },
      { x: -200, z: 200 },
    ],
    objects,
    assets: [],
  };
}
const known = new Set([
  "box",
  "road",
  "housing-plot",
  "capture-point",
  "patrol-waypoint",
  "spawn-police",
  "door-clearance",
  "nature:node-rock",
]);
function binary(tag: string) {
  const json = JSON.stringify({ asset: { version: "2.0" }, extras: { tag } }),
    pad = json + " ".repeat((4 - (json.length % 4)) % 4),
    bytes = new ArrayBuffer(20 + pad.length),
    v = new DataView(bytes);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, bytes.byteLength, true);
  v.setUint32(12, pad.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(bytes, 20).set(new TextEncoder().encode(pad));
  return bytes;
}
const bounds = (o: MapObject) =>
  objectBounds(o, o.layer === "Buildings" ? [10, 4, 8] : [1, 1, 1]);
test("legacy version-1 maps roundtrip without introducing new setup metadata", () => {
  const d = doc([
    makeObject("spawn-police", "Old police", "Markers", "enemy-police"),
  ]);
  delete d.objects[0].setup;
  assert.deepEqual(validateMap(d, known), d);
  assert.deepEqual(importBundle(exportBundle(d, new Map()), known).doc, d);
});
test("world setup and manual access metadata survive JSON validation and ZIP roundtrip", () => {
  const behaviors = [
    "housing-plot",
    "capture-zone",
    "patrol-point",
    "enemy-police",
    "rock",
    "loot",
    "access-door",
  ] as const;
  const objects = behaviors.map((b) => makeObject("box", b, "Markers", b));
  const d = doc(objects);
  assert.deepEqual(importBundle(exportBundle(d, new Map()), known).doc, d);
  assert.equal(objects[0].setup?.kind, "housing");
  assert.equal(objects[1].setup?.kind, "capture");
  assert.equal(defaultSetup("decoration"), undefined);
});
test("invalid gameplay setup is rejected rather than silently changing a saved map", () => {
  const cases: [string, string, unknown][] = [
    ["housing-plot", "price", -1],
    ["housing-plot", "daily", Infinity],
    ["capture-zone", "radius", 0],
    ["capture-zone", "seconds", NaN],
    ["capture-zone", "resource", "gold"],
    ["enemy-police", "count", 21],
    ["enemy-police", "weapon", "laser"],
    ["patrol-point", "route", "bad route/name"],
    ["patrol-point", "order", 0.5],
    ["rock", "count", 0],
    ["loot", "radius", 999],
    ["access-door", "target", "x".repeat(91)],
  ];
  for (const [behavior, key, value] of cases) {
    const o = makeObject("box", "Invalid", "Markers", behavior as any);
    (o.setup as any)[key] = value;
    assert.throws(() => validateMap(doc([o]), known), behavior + " " + key);
  }
  const o = makeObject("box", "Mismatch", "Props");
  o.setup = { kind: "housing", price: 1, daily: 1 };
  assert.throws(() => validateMap(doc([o]), known));
});
test("nearest road uses its rotated edges and does not mutate the road", () => {
  const road = makeObject("road", "East-west street", "Terrain", "decoration", {
      z: 8,
      yaw: 90,
      scale: [4, 0.08, 20],
    }),
    d = doc([road]);
  const r = nearestRoad(d, { x: 0, z: 0 })!;
  assert.ok(Math.abs(r.x) < 1e-6);
  assert.ok(Math.abs(r.z - 6) < 1e-6);
  assert.equal(r.distance, 6);
  assert.equal(road.yaw, 90);
});
test("placement checks permit touching stacked objects and interior props but reject solid overlap", () => {
  const a = makeObject("box", "Lower", "Props", "solid", { scale: [2, 2, 2] }),
    b = makeObject("box", "Upper", "Props", "solid", {
      y: 2,
      scale: [2, 2, 2],
    });
  assert.deepEqual(placementProblems(b, doc([a]), bounds), []);
  b.y = 1;
  assert.match(placementProblems(b, doc([a]), bounds)[0], /Lower/);
  const building = makeObject("box", "Hollow building", "Buildings");
  b.y = 0;
  assert.deepEqual(placementProblems(b, doc([building]), bounds), []);
  b.x = 320;
  assert.match(placementProblems(b, doc(), bounds)[0], /beyond/);
});
test("door/stair checks ignore their owning building and props on another floor", () => {
  const building = makeObject("box", "House", "Buildings"),
    crate = makeObject("box", "Door crate", "Props", "solid", { z: 4 }),
    road = makeObject("road", "Street", "Terrain", "decoration", {
      z: 8,
      yaw: 90,
      scale: [4, 0.08, 20],
    });
  const area: AccessArea = {
    id: "front",
    owner: building.id,
    label: "Front door",
    kind: "door",
    exterior: true,
    bounds: { minX: -1, maxX: 1, minZ: 3, maxZ: 5, minY: 0, maxY: 2.3 },
  };
  const issues = auditMap(doc([building, crate, road]), bounds, [area]);
  assert.ok(
    issues.some((i) => /Front door blocked by Door crate/.test(i.message)),
  );
  assert.ok(!issues.some((i) => /blocked by House/.test(i.message)));
  crate.y = 4;
  assert.ok(
    !auditMap(doc([building, crate, road]), bounds, [area]).some((i) =>
      /Door crate/.test(i.message),
    ),
  );
});
test("rotated housing footprints report road overlaps", () => {
  const plot = makeObject(
      "housing-plot",
      "City plot",
      "Markers",
      "housing-plot",
      { yaw: 90, scale: [8, 1, 20] },
    ),
    road = makeObject("road", "Street", "Terrain", "decoration", {
      x: 9,
      scale: [2, 0.08, 4],
    });
  assert.ok(
    auditMap(doc([plot, road]), (o) => objectBounds(o), []).some((i) =>
      /Housing footprint overlaps Street/.test(i.message),
    ),
  );
});
test("route checks catch missing assignments, duplicate order and blocked segments", () => {
  const a = makeObject("patrol-waypoint", "A", "Markers", "patrol-point", {
      x: -5,
    }),
    b = makeObject("patrol-waypoint", "B", "Markers", "patrol-point", { x: 5 }),
    block = makeObject("box", "Wall", "Props", "solid", { scale: [2, 2, 2] }),
    npc = makeObject(
      "spawn-police",
      "Patrol officer",
      "Markers",
      "enemy-police",
    );
  if (npc.setup?.kind === "npc") npc.setup.route = "missing";
  const issues = auditMap(doc([a, b, block, npc]), (o) => objectBounds(o), []);
  assert.ok(issues.some((i) => /Duplicate waypoint order/.test(i.message)));
  assert.ok(issues.some((i) => /crosses Wall/.test(i.message)));
  assert.ok(
    issues.some((i) => /Assigned patrol route does not exist/.test(i.message)),
  );
});
test("linked clearance markers follow owner translation, rotation and scaling exactly once", () => {
  const owner = makeObject("box", "Building", "Buildings"),
    marker = makeObject("door-clearance", "Door", "Markers", "access-door", {
      z: 6,
      scale: [2, 2, 3],
      setup: { kind: "access", target: owner.id },
    }),
    before = doc([owner, marker]),
    next = structuredClone(before);
  Object.assign(next.objects[0], { x: 10, yaw: 90, scale: [2, 2, 2] });
  followAccessMarkers(before, next);
  assert.ok(Math.abs(next.objects[1].x - 22) < 1e-6);
  assert.ok(Math.abs(next.objects[1].z) < 1e-6);
  assert.deepEqual(next.objects[1].scale, [4, 4, 6]);
  assert.equal(next.objects[1].yaw, 90);
  assert.equal(before.objects[1].z, 6);
  const explicit = structuredClone(before);
  explicit.objects[0].x = 10;
  explicit.objects[1].x = 10;
  followAccessMarkers(before, explicit);
  assert.equal(explicit.objects[1].x, 10);
});
test("duplication carries linked guides and complete routes without changing originals", () => {
  const owner = makeObject("box", "Building", "Buildings"),
    guide = makeObject("door-clearance", "Door", "Markers", "access-door", {
      z: 6,
      setup: { kind: "access", target: owner.id },
    }),
    d = doc([owner, guide]),
    copies = duplicateObjects(d, new Set([owner.id]), 2);
  assert.equal(copies.length, 2);
  assert.equal(
    copies[1].setup?.kind === "access" && copies[1].setup.target,
    copies[0].id,
  );
  assert.equal(copies[1].z, 8);
  assert.equal(guide.z, 6);
  const a = makeObject("patrol-waypoint", "A", "Markers", "patrol-point"),
    b = makeObject("patrol-waypoint", "B", "Markers", "patrol-point", { x: 5 });
  if (b.setup?.kind === "patrol") b.setup.order = 1;
  const npc = makeObject("spawn-police", "Officer", "Markers", "enemy-police");
  if (npc.setup?.kind === "npc") npc.setup.route = "police-main";
  const group = doc([a, b, npc]),
    copy = duplicateObjects(group, new Set(group.objects.map((o) => o.id)), 2);
  assert.ok(copy[0].setup?.kind === "patrol");
  if (copy[0].setup?.kind === "patrol") {
    assert.notEqual(copy[0].setup.route, "police-main");
    assert.equal(
      copy[2].setup?.kind === "npc" && copy[2].setup.route,
      copy[0].setup.route,
    );
  }
  const partial = duplicateObjects(group, new Set([a.id]), 2);
  assert.equal(
    partial[0].setup?.kind === "patrol" && partial[0].setup.order,
    2,
  );
});
test("locked/edge selections cannot produce distorted or out-of-bounds duplicates", () => {
  const locked = makeObject("box", "Locked", "Props", "solid", {
    locked: true,
  });
  assert.deepEqual(
    duplicateObjects(doc([locked]), new Set([locked.id]), 2),
    [],
  );
  const edge = makeObject("box", "Edge", "Props", "solid", { x: 320 });
  assert.throws(() => duplicateObjects(doc([edge]), new Set([edge.id]), 2));
  assert.equal(edge.x, 320);
});
test("custom asset ID conflicts are remapped so undo cannot restore the wrong model bytes", () => {
  const id = "custom:fixture",
    old = binary("old"),
    bytes = binary("new"),
    o = makeObject(id, "Imported", "Props"),
    d = doc([o]);
  d.assets = [{ id, name: "Fixture", bytes: bytes.byteLength }];
  const existing = new Map([[id, old]]),
    merged = mergeImportedAssets(d, new Map([[id, bytes]]), existing);
  assert.notEqual(merged.doc.assets[0].id, id);
  assert.equal(merged.doc.objects[0].asset, merged.doc.assets[0].id);
  assert.equal(merged.assets.get(id), old);
  assert.equal(merged.assets.get(merged.doc.assets[0].id), bytes);
  assert.equal(d.objects[0].asset, id);
  const same = mergeImportedAssets(d, new Map([[id, old.slice(0)]]), existing);
  assert.equal(same.doc.assets[0].id, id);
});
test("model access guides come from real hinges and transform with the prefab", () => {
  const root = new THREE.Group(),
    body = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 8));
  body.position.y = 1.5;
  root.add(body);
  const hinge = new THREE.Group();
  hinge.name = "home-door-hinge";
  hinge.position.set(-0.8, 0, 4);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2, 0.1));
  leaf.position.set(0.8, 1, 0);
  hinge.add(leaf);
  root.add(hinge);
  root.updateMatrixWorld(true);
  const guides = extractAccess(root);
  assert.equal(guides.length, 1);
  assert.equal(guides[0].exterior, true);
  const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(10, 3, 20),
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.PI / 2,
      ),
      new THREE.Vector3(2, 2, 2),
    ),
    world = worldGuide("owner", guides[0], matrix);
  assert.ok(Math.abs(world.hinge!.x - 18) < 1e-5);
  assert.equal(world.bounds.minY, 3);
  assert.ok(Math.abs(world.radius! - 3.2) < 1e-5);
  body.geometry.dispose();
  leaf.geometry.dispose();
});
