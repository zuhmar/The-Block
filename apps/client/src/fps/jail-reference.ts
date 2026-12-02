import * as THREE from "three";
import { DOOR_WIDTH } from "./building-layout";
import { JAIL_DOOR_Z } from "./jail-kit-layout";

export const JAIL_REFERENCE_URL = new URL(
  "../../../../art/buildings/jail-reference/jail-building.glb",
  import.meta.url,
).href;

/** Fit the new artwork to the established single-leaf interaction and open wing passages. */
export function prepareJailReference(root: THREE.Group) {
  if (root.getObjectByName("jail-door-hinge")) return;
  root.updateMatrixWorld(true);
  const pivots: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData.doorHinge) pivots.push(o);
    if (o.userData.part === "door") o.userData.part = "shell";
  });
  const entrance = pivots.filter((o) => o.name.startsWith("jail-entrance-"));
  if (entrance.length !== 2) throw Error("Jail reference entrance is missing");
  const hinge = new THREE.Group();
  hinge.name = "jail-door-hinge";
  hinge.userData.doorHinge = true;
  hinge.position.set(-DOOR_WIDTH / 2, 0, JAIL_DOOR_Z);
  root.add(hinge);
  root.updateMatrixWorld(true);
  for (const pivot of pivots) {
    if (entrance.includes(pivot)) {
      for (const child of [...pivot.children]) {
        hinge.attach(child);
        child.position.z -= 0.15;
        child.traverse((o) => (o.userData.part = "door"));
      }
    }
    // Wing passages are already open in the authoritative collision plan.
    pivot.removeFromParent();
  }
  root.updateMatrixWorld(true);
}
