import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  JAIL_REFERENCE_URL,
  prepareJailReference,
} from "../apps/client/src/fps/jail-reference";

test("reference jail preserves the open courtyard and opens its entrance on the existing pivot", async () => {
  const bytes = await readFile(
    "art/buildings/jail-reference/jail-building.glb",
  );
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  prepareJailReference(scene);
  prepareJailReference(scene);
  const hinge = scene.getObjectByName("jail-door-hinge")!;
  assert(hinge.children.length > 0);
  assert.deepEqual(hinge.position.toArray(), [-0.8, 0, -1]);
  const leaves: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh && o.userData.part === "door") leaves.push(o);
  });
  assert(leaves.length > 0);
  assert(leaves.every((o) => o.parent === hinge));
  assert(!scene.getObjectByName("west-wing-left-door-hinge.001"));
  const ray = (x: number, z: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, 1.4, z + 1),
      new THREE.Vector3(0, 0, -1),
      0,
      2,
    ).intersectObject(scene, true);
  assert(ray(0.3, -1).some((hit) => hit.object.userData.part === "door"));
  hinge.rotation.y = Math.PI / 2;
  scene.updateMatrixWorld(true);
  assert.equal(
    ray(0.3, -1).length,
    0,
    "entrance opens fully with existing interaction",
  );
  assert.equal(ray(-6, 7).length, 0, "west wing stays passable");
  assert.equal(ray(6, 7).length, 0, "east wing stays passable");
  assert.equal(
    new THREE.Raycaster(
      new THREE.Vector3(0, 10, 3),
      new THREE.Vector3(0, -1, 0),
      0,
      12,
    ).intersectObject(scene, true).length,
    0,
    "courtyard stays open",
  );
});
