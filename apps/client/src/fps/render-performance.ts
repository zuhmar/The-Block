import * as THREE from "three";

/** Buildings are stationary; only named interactive pivots need local matrix recomputation. */
export function freezeBuildingTransforms(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (
      o.userData.dynamicDoor ||
      o.userData.doorHinge ||
      /hinge|apartment-door-\d+/.test(o.name)
    )
      return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
}

export function syncDoorRotation(hinge: THREE.Object3D, angle: number) {
  if (hinge.rotation.y === angle) return false;
  hinge.rotation.y = angle;
  hinge.updateMatrixWorld(true);
  return true;
}

/** Slow, bounded changes avoid reacting to a load stall or a background-tab resume. */
export class AdaptiveResolution {
  private elapsed = 0;
  private frames = 0;
  private cooldown = 0;
  sample(frameMs: number, current: number, maximum: number) {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) {
      this.elapsed = this.frames = 0;
      return current;
    }
    this.cooldown = Math.max(0, this.cooldown - frameMs);
    this.elapsed += frameMs;
    this.frames++;
    if (this.elapsed < 2500 || this.frames < 20) return current;
    const average = this.elapsed / this.frames;
    this.elapsed = this.frames = 0;
    if (this.cooldown > 0) return current;
    const minimum = Math.min(maximum, 0.65);
    const next =
      average > 26
        ? Math.max(minimum, current * 0.85)
        : average < 17
          ? Math.min(maximum, current + 0.05)
          : current;
    if (
      Math.abs(next - current) < 0.025 &&
      next !== minimum &&
      next !== maximum
    )
      return current;
    this.cooldown = 4000;
    return next;
  }
}

/** Reject whole stationary building proxies before traversing their rooms and stairs. */
export function boundBuildingRaycasts(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  // Include the full swing of exterior doors, not just their closed positions.
  const bounds = new THREE.Box3().setFromObject(root).expandByScalar(3);
  const point = new THREE.Vector3();
  root.raycast = (raycaster) => {
    if (bounds.containsPoint(raycaster.ray.origin)) return;
    const hit = raycaster.ray.intersectBox(bounds, point);
    if (
      !hit ||
      raycaster.ray.origin.distanceToSquared(point) > raycaster.far ** 2
    )
      return false;
  };
}
