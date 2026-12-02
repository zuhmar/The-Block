import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  AdaptiveResolution,
  freezeBuildingTransforms,
  syncDoorRotation,
} from "../apps/client/src/fps/render-performance";

test("static building matrices stop recomposing while interactive doors still move", () => {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  const root = new THREE.Group();
  root.position.set(10, 0, 20);
  scene.add(root);
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.MeshBasicMaterial(),
  );
  wall.position.x = 3;
  root.add(wall);
  const hinge = new THREE.Group();
  hinge.name = "jail-door-hinge";
  root.add(hinge);
  const leaf = wall.clone();
  leaf.position.x = 1;
  hinge.add(leaf);
  freezeBuildingTransforms(root);
  scene.updateMatrixWorld(true);
  let compositions = 0;
  wall.updateMatrix = () => {
    compositions++;
  };
  for (let i = 0; i < 100; i++) scene.updateMatrixWorld();
  assert.equal(compositions, 0);
  assert.equal(wall.matrixWorld.elements[12], 13);
  assert(syncDoorRotation(hinge, Math.PI / 2));
  scene.updateMatrixWorld();
  assert(Math.abs(leaf.getWorldPosition(new THREE.Vector3()).z - 19) < 1e-6);
  assert.equal(syncDoorRotation(hinge, Math.PI / 2), false);
});

test("stationary doors avoid recursive matrix work and changed angles update once", () => {
  const door = new THREE.Group();
  let updates = 0;
  door.updateMatrixWorld = () => {
    updates++;
  };
  for (let i = 0; i < 1000; i++) syncDoorRotation(door, 0);
  assert.equal(updates, 0);
  syncDoorRotation(door, 0.5);
  assert.equal(updates, 1);
});

test("adaptive resolution ignores stalls, reduces sustained slow rendering and recovers within the chosen cap", () => {
  const a = new AdaptiveResolution();
  let ratio = 1.5;
  for (let i = 0; i < 10; i++) ratio = a.sample(1000, ratio, 1.5);
  assert.equal(ratio, 1.5);
  for (let i = 0; i < 1000; i++) ratio = a.sample(50, ratio, 1.5);
  assert.equal(ratio, 0.65);
  for (let i = 0; i < 10000; i++) ratio = a.sample(16, ratio, 1.5);
  assert.equal(ratio, 1.5);
  const b = new AdaptiveResolution();
  let low = 0.5;
  for (let i = 0; i < 1000; i++) low = b.sample(50, low, 0.5);
  assert.equal(low, 0.5);
});

test("building ray bounds skip distant geometry without losing nearby hits", async () => {
  const { boundBuildingRaycasts } = await import(
    "../apps/client/src/fps/render-performance"
  );
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshBasicMaterial(),
  );
  root.add(mesh);
  root.position.z = -100;
  boundBuildingRaycasts(root);
  let calls = 0;
  const raycast = mesh.raycast.bind(mesh);
  mesh.raycast = (r, hits) => {
    calls++;
    raycast(r, hits);
  };
  const ray = new THREE.Raycaster(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -1),
    0,
    10,
  );
  assert.equal(ray.intersectObject(root, true).length, 0);
  assert.equal(calls, 0);
  ray.far = 200;
  assert(ray.intersectObject(root, true).length > 0);
  assert.equal(calls, 1);
  ray.ray.origin.z = -97;
  ray.far = 4;
  assert(ray.intersectObject(root, true).length > 0);
});
