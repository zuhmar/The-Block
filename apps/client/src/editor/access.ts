import * as THREE from "three";
import type { AccessArea, Bounds } from "./checks";
export type ModelGuide = {
  id: string;
  label: string;
  kind: "door" | "stairs";
  box: THREE.Box3;
  exterior?: boolean;
  hinge?: THREE.Vector3;
  radius?: number;
};
export function plainBounds(b: THREE.Box3): Bounds {
  return {
    minX: b.min.x,
    maxX: b.max.x,
    minY: b.min.y,
    maxY: b.max.y,
    minZ: b.min.z,
    maxZ: b.max.z,
  };
}
export function extractAccess(root: THREE.Object3D) {
  const all = new THREE.Box3().setFromObject(root),
    guides: ModelGuide[] = [],
    stairs = new Map<string, THREE.Box3>();
  root.traverse((o) => {
    if (
      o.userData.doorHinge ||
      (!(o instanceof THREE.Mesh) && /door-hinge(?:\.\d+)?$/.test(o.name))
    ) {
      const box = new THREE.Box3().setFromObject(o);
      if (box.isEmpty()) return;
      const p = box.getCenter(new THREE.Vector3()),
        size = box.getSize(new THREE.Vector3()),
        acrossX = size.x >= size.z,
        width = Math.max(1, size.x, size.z),
        exterior =
          p.y < all.min.y + 2 &&
          Math.min(
            Math.abs(p.x - all.min.x),
            Math.abs(p.x - all.max.x),
            Math.abs(p.z - all.min.z),
            Math.abs(p.z - all.max.z),
          ) < 1.7;
      const clearance = new THREE.Box3(
        new THREE.Vector3(
          p.x - (acrossX ? width / 2 + 0.3 : width),
          box.min.y,
          p.z - (acrossX ? width : width / 2 + 0.3),
        ),
        new THREE.Vector3(
          p.x + (acrossX ? width / 2 + 0.3 : width),
          box.min.y + 2.3,
          p.z + (acrossX ? width : width / 2 + 0.3),
        ),
      );
      guides.push({
        id: o.name,
        label: (exterior ? "Entrance" : "Interior door") + " · " + o.name,
        kind: "door",
        box: clearance,
        exterior,
        hinge: o.getWorldPosition(new THREE.Vector3()),
        radius: width,
      });
    }
    if (
      o instanceof THREE.Mesh &&
      (/step|stair.*(?:tread|flight)|ramp/i.test(o.name) ||
        o.userData.part === "stairs")
    ) {
      const box = new THREE.Box3().setFromObject(o),
        size = box.getSize(new THREE.Vector3());
      if (size.x > 12 || size.z > 14) return;
      const center = box.getCenter(new THREE.Vector3()),
        key = Math.round(center.x) + "/" + Math.round(center.z / 6);
      if (!stairs.has(key)) stairs.set(key, box);
      else stairs.get(key)!.union(box);
    }
  });
  for (const [key, box] of stairs) {
    box.expandByVector(new THREE.Vector3(0.2, 0.05, 0.2));
    box.max.y += 1.8;
    guides.push({
      id: "stairs-" + key,
      label: "Stair passage and headroom",
      kind: "stairs",
      box,
    });
  }
  const doors = guides.filter((g) => g.kind === "door");
  if (doors.length && !doors.some((g) => g.exterior)) doors[0].exterior = true;
  return guides;
}
export function worldGuide(
  owner: string,
  g: ModelGuide,
  matrix: THREE.Matrix4,
): AccessArea {
  return {
    id: g.id,
    owner,
    label: g.label,
    kind: g.kind,
    bounds: plainBounds(g.box.clone().applyMatrix4(matrix)),
    exterior: g.exterior,
    hinge: g.hinge
      ? {
          x: g.hinge.clone().applyMatrix4(matrix).x,
          z: g.hinge.clone().applyMatrix4(matrix).z,
        }
      : undefined,
    radius: g.radius
      ? g.radius * new THREE.Vector3().setFromMatrixScale(matrix).x
      : undefined,
  };
}
