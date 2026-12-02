import type { MapDocument, MapObject } from "./document";
export type Bounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};
export type AccessArea = {
  id: string;
  owner: string;
  label: string;
  kind: "door" | "stairs" | "walkway";
  bounds: Bounds;
  exterior?: boolean;
  hinge?: { x: number; z: number };
  radius?: number;
};
export type EditorIssue = {
  object: string;
  message: string;
  kind: "access" | "placement" | "setup";
};
export const intersects = (a: Bounds, b: Bounds, margin = 0.025) =>
  a.maxX > b.minX + margin &&
  b.maxX > a.minX + margin &&
  a.maxZ > b.minZ + margin &&
  b.maxZ > a.minZ + margin &&
  a.maxY > b.minY + margin &&
  b.maxY > a.minY + margin;
export function objectBounds(
  o: MapObject,
  size: [number, number, number] = [1, 1, 1],
): Bounds {
  const a = (o.yaw * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const w = size[0] * o.scale[0],
    d = size[2] * o.scale[2],
    x = (c * w + s * d) / 2,
    z = (s * w + c * d) / 2;
  return {
    minX: o.x - x,
    maxX: o.x + x,
    minZ: o.z - z,
    maxZ: o.z + z,
    minY: o.y,
    maxY: o.y + size[1] * o.scale[1],
  };
}
export function nearestRoad(doc: MapDocument, point: { x: number; z: number }) {
  let result:
    | { x: number; z: number; distance: number; id: string }
    | undefined;
  for (const road of doc.objects) {
    if (!road.visible || !["road", "junction", "sidewalk"].includes(road.asset))
      continue;
    const a = (road.yaw * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a),
      dx = point.x - road.x,
      dz = point.z - road.z;
    const lx = dx * c - dz * s,
      lz = dx * s + dz * c,
      x = Math.max(-road.scale[0] / 2, Math.min(road.scale[0] / 2, lx)),
      z = Math.max(-road.scale[2] / 2, Math.min(road.scale[2] / 2, lz));
    const world = { x: road.x + x * c + z * s, z: road.z - x * s + z * c },
      distance = Math.hypot(world.x - point.x, world.z - point.z);
    if (!result || distance < result.distance)
      result = { ...world, distance, id: road.id };
  }
  return result;
}
export function onLand(doc: MapDocument, x: number, z: number) {
  let inside = false;
  for (let i = 0, j = doc.coast.length - 1; i < doc.coast.length; j = i++) {
    const a = doc.coast[i],
      b = doc.coast[j];
    if (
      a.z > z !== b.z > z &&
      x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x
    )
      inside = !inside;
  }
  if (!inside)
    inside = doc.objects.some(
      (o) =>
        o.asset === "jail-island" &&
        ((x - o.x) / (o.scale[0] / 2)) ** 2 +
          ((z - o.z) / (o.scale[2] / 2)) ** 2 <
          1,
    );
  return inside;
}
function segmentHits(
  a: { x: number; z: number },
  b: { x: number; z: number },
  box: Bounds,
) {
  let low = 0,
    high = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, box.minX - 0.35, box.maxX + 0.35],
    [a.z, b.z - a.z, box.minZ - 0.35, box.maxZ + 0.35],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (start < min || start > max) return false;
      continue;
    }
    const p = (min - start) / delta,
      q = (max - start) / delta;
    low = Math.max(low, Math.min(p, q));
    high = Math.min(high, Math.max(p, q));
    if (low > high) return false;
  }
  return true;
}
export function placementProblems(
  o: MapObject,
  doc: MapDocument,
  bounds: (o: MapObject) => Bounds | undefined,
  areas: AccessArea[] = [],
) {
  const problems: string[] = [],
    box = bounds(o);
  if (!box) return problems;
  if (box.minX < -320 || box.maxX > 320 || box.minZ < -320 || box.maxZ > 320)
    problems.push("Footprint extends beyond the map");
  if (!o.solid) return problems;
  for (const other of doc.objects) {
    if (other.id === o.id || !other.visible || !other.solid) continue;
    // Furnished buildings are hollow: their entire volume must not reject interior props.
    if (
      o.layer !== other.layer ||
      !["Buildings", "Props", "Nature"].includes(o.layer)
    )
      continue;
    if (o.asset.startsWith("assembly:") || other.asset.startsWith("assembly:"))
      continue;
    const b = bounds(other);
    if (b && intersects(box, b)) {
      problems.push("Solid overlap with " + other.name);
      break;
    }
  }
  for (const area of areas)
    if (area.owner !== o.id && intersects(box, area.bounds)) {
      problems.push("Blocks " + area.label);
      break;
    }
  return problems;
}
export function auditMap(
  doc: MapDocument,
  bounds: (o: MapObject) => Bounds | undefined,
  areas: AccessArea[],
) {
  const result: EditorIssue[] = [],
    seen = new Set<string>(),
    byId = new Map(doc.objects.map((o) => [o.id, o]));
  const add = (o: MapObject, message: string, kind: EditorIssue["kind"]) => {
    const key = o.id + message;
    if (!seen.has(key)) {
      seen.add(key);
      result.push({ object: o.id, message, kind });
    }
  };
  const boxes = new Map(doc.objects.map((o) => [o.id, bounds(o)])),
    solids = doc.objects.filter((o) => o.visible && o.solid);
  for (let i = 0; i < solids.length; i++) {
    const o = solids[i],
      box = boxes.get(o.id);
    if (
      !box ||
      o.asset.startsWith("assembly:") ||
      !["Buildings", "Props", "Nature"].includes(o.layer)
    )
      continue;
    for (let j = i + 1; j < solids.length; j++) {
      const other = solids[j],
        otherBox = boxes.get(other.id);
      if (
        o.layer === other.layer &&
        !other.asset.startsWith("assembly:") &&
        otherBox &&
        intersects(box, otherBox)
      ) {
        add(o, "Solid overlap with " + other.name, "placement");
      }
    }
  }
  for (const area of areas) {
    const owner = byId.get(area.owner);
    if (!owner) continue;
    for (const other of solids) {
      if (
        other.id === area.owner ||
        other.setup?.kind === "access" ||
        other.asset.startsWith("assembly:")
      )
        continue;
      const box = boxes.get(other.id);
      if (box && intersects(box, area.bounds))
        add(owner, area.label + " blocked by " + other.name, "access");
    }
    if (area.exterior) {
      const p = {
          x: (area.bounds.minX + area.bounds.maxX) / 2,
          z: (area.bounds.minZ + area.bounds.maxZ) / 2,
        },
        road = nearestRoad(doc, p);
      if (!road || road.distance > 40)
        add(
          owner,
          "Entrance has no nearby road or sidewalk connection",
          "access",
        );
      else if (road.distance > 1) {
        const obstruction = solids.find(
          (o) =>
            o.id !== area.owner &&
            !o.asset.startsWith("assembly:") &&
            boxes.get(o.id) &&
            boxes.get(o.id)!.minY < area.bounds.minY + 1.8 &&
            boxes.get(o.id)!.maxY > area.bounds.minY + 0.15 &&
            segmentHits(p, road, boxes.get(o.id)!),
        );
        if (obstruction)
          add(
            owner,
            "Route from entrance to street crosses " + obstruction.name,
            "access",
          );
      }
    }
  }
  const routes = new Map<string, MapObject[]>();
  for (const o of doc.objects) {
    if (!o.visible) continue;
    const s = o.setup;
    const box = boxes.get(o.id);
    if (
      box &&
      (box.minX < -320 || box.maxX > 320 || box.minZ < -320 || box.maxZ > 320)
    )
      add(o, "Footprint extends beyond the map", "placement");
    if (s?.kind === "patrol") {
      if (!routes.has(s.route)) routes.set(s.route, []);
      routes.get(s.route)!.push(o);
    }
    if (o.layer === "Markers" && o.y < 0.1 && !onLand(doc, o.x, o.z))
      add(o, "Marker is outside land; verify bridge or dock access", "setup");
    if (s?.kind === "access" && s.target && !byId.has(s.target))
      add(o, "Linked building no longer exists", "setup");
    if (s?.kind === "housing" && box) {
      for (const other of doc.objects) {
        if (
          other.id === o.id ||
          !other.visible ||
          !(
            other.solid ||
            ["road", "junction", "water"].includes(other.asset) ||
            other.setup?.kind === "housing"
          )
        )
          continue;
        const b = boxes.get(other.id);
        if (
          b &&
          b.minX < box.maxX &&
          b.maxX > box.minX &&
          b.minZ < box.maxZ &&
          b.maxZ > box.minZ &&
          b.minY < o.y + 2 &&
          b.maxY > o.y - 0.1
        )
          add(o, "Housing footprint overlaps " + other.name, "setup");
      }
    }
    if (
      (s?.kind === "npc" ||
        o.behavior === "player-spawn" ||
        s?.kind === "resource") &&
      box
    ) {
      const blocker = solids.find(
        (b) =>
          b.id !== o.id &&
          b.layer !== "Buildings" &&
          b.layer !== "Terrain" &&
          boxes.get(b.id) &&
          intersects(box, boxes.get(b.id)!),
      );
      if (blocker) add(o, "Spawn point overlaps " + blocker.name, "setup");
    }
  }
  for (const [name, points] of routes) {
    points.sort(
      (a, b) =>
        (a.setup?.kind === "patrol" ? a.setup.order : 0) -
        (b.setup?.kind === "patrol" ? b.setup.order : 0),
    );
    if (points.length < 2)
      add(
        points[0],
        "Patrol " + name + " needs at least two waypoints",
        "setup",
      );
    const orders = new Set<number>();
    for (const point of points) {
      const order = point.setup!.kind === "patrol" ? point.setup!.order : 0;
      if (orders.has(order))
        add(point, "Duplicate waypoint order in " + name, "setup");
      orders.add(order);
    }
    const pairs = points.slice(1).map((b, i) => [points[i], b]);
    if (
      points.length > 2 &&
      points[0].setup?.kind === "patrol" &&
      points[0].setup.loop
    )
      pairs.push([points.at(-1)!, points[0]]);
    for (const [a, b] of pairs) {
      const obstacle = solids.find(
        (o) =>
          o.layer !== "Terrain" &&
          !o.asset.startsWith("assembly:") &&
          boxes.get(o.id) &&
          boxes.get(o.id)!.minY < a.y + 1.8 &&
          boxes.get(o.id)!.maxY > a.y + 0.15 &&
          segmentHits(a, b, boxes.get(o.id)!),
      );
      if (obstacle)
        add(
          a,
          "Patrol segment to " + b.name + " crosses " + obstacle.name,
          "setup",
        );
    }
  }
  for (const o of doc.objects)
    if (o.setup?.kind === "npc" && o.setup.route && !routes.has(o.setup.route))
      add(o, "Assigned patrol route does not exist", "setup");
  return result;
}

/** Follow a linked manual doorway/stair guide, except when it was moved explicitly. */
export function followAccessMarkers(before: MapDocument, next: MapDocument) {
  const previous = new Map(before.objects.map((o) => [o.id, o])),
    current = new Map(next.objects.map((o) => [o.id, o]));
  for (const marker of next.objects) {
    if (marker.setup?.kind !== "access" || !marker.setup.target) continue;
    const old = previous.get(marker.id),
      a = previous.get(marker.setup.target),
      b = current.get(marker.setup.target);
    if (!old || !a || !b) continue;
    if (
      ["x", "y", "z", "yaw"].some((k) => marker[k as "x"] !== old[k as "x"]) ||
      marker.scale.some((v, i) => v !== old.scale[i])
    )
      continue;
    const angle = (a.yaw * Math.PI) / 180,
      ca = Math.cos(angle),
      sa = Math.sin(angle),
      dx = old.x - a.x,
      dz = old.z - a.z;
    const lx = (dx * ca - dz * sa) / a.scale[0],
      lz = (dx * sa + dz * ca) / a.scale[2],
      cb = Math.cos((b.yaw * Math.PI) / 180),
      sb = Math.sin((b.yaw * Math.PI) / 180);
    marker.x = b.x + lx * b.scale[0] * cb + lz * b.scale[2] * sb;
    marker.z = b.z - lx * b.scale[0] * sb + lz * b.scale[2] * cb;
    marker.y = b.y + ((old.y - a.y) * b.scale[1]) / a.scale[1];
    marker.yaw = (((old.yaw + b.yaw - a.yaw) % 360) + 360) % 360;
    marker.scale = old.scale.map((v, i) => (v * b.scale[i]) / a.scale[i]) as [
      number,
      number,
      number,
    ];
  }
}
