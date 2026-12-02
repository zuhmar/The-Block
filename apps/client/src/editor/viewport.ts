import { prepareJailReference } from "../fps/jail-reference";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { primitiveModel } from "./primitives";
import { CATALOG, type CatalogAsset } from "./catalog";
import { snap, type MapDocument, type MapObject } from "./document";
import {
  extractAccess,
  plainBounds,
  worldGuide,
  type ModelGuide,
} from "./access";
import {
  objectBounds,
  placementProblems,
  nearestRoad,
  type AccessArea,
} from "./checks";
type Part = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  matrix: THREE.Matrix4;
  roof: boolean;
};
type Loaded = { parts: Part[]; bounds: THREE.Box3; guides?: ModelGuide[] };
export class EditorViewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2600);
  readonly orbit: OrbitControls;
  readonly transform: TransformControls;
  readonly selected = new Set<string>();
  hiddenLayers = new Set<string>();
  mode: "select" | "place" | "road" | "coast" = "select";
  snapStep = 2;
  snapEnabled = true;
  height = 0;
  onSurfaces = false;
  heightStep = 0.25;
  onAssetLoaded?: () => void;
  rotationStep = 15;
  private accessOverlay = new THREE.Group();
  private showAccess = false;
  private worldOverlay = new THREE.Group();
  private showWorld = false;
  private thumbnailCache = new Map<string, string>();
  hideRoofs = false;
  sectionHeight: number | undefined;
  coastIndex: number | undefined;
  private terrain = new THREE.Group();
  private objects = new THREE.Group();
  private coastPoints = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({
      color: 0xffbd68,
      size: 9,
      sizeAttenuation: false,
    }),
  );
  private grid = new THREE.GridHelper(640, 320, 0x9ea582, 0x81927b);
  private pivot = new THREE.Object3D();
  private outline = new THREE.Box3Helper(new THREE.Box3(), 0xffbe69);
  private collisions = new THREE.Group();
  private showCollisions = false;
  private cache = new Map<string, Loaded>();
  private pending = new Map<string, Promise<void>>();
  private failed = new Set<string>();
  private custom = new Map<string, ArrayBuffer>();
  private refs = new Map<
    string,
    { mesh: THREE.InstancedMesh; index: number; local: THREE.Matrix4 }[]
  >();
  private loader = new GLTFLoader();
  private ray = new THREE.Raycaster();
  private cursor = new THREE.Vector2();
  private frame = 0;
  private rebuildFrame = 0;
  private pointer = new Map<number, { x: number; y: number; skip: boolean }>();
  private multiPointer = false;
  private dragBefore: MapDocument | undefined;
  private originals = new Map<string, THREE.Matrix4>();
  private startPivot = new THREE.Matrix4();
  private coastBefore: MapDocument | undefined;
  private ghost = new THREE.Group();
  private ghostMaterial = new THREE.MeshBasicMaterial({
    color: 0xffbe69,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  private ghostAsset: CatalogAsset | undefined;
  private ghostYaw = 0;
  private ghostScale: [number, number, number] = [1, 1, 1];
  private ghostPoint = new THREE.Vector3();
  constructor(
    readonly canvas: HTMLCanvasElement,
    private doc: () => MapDocument,
    private picked: (id: string | undefined, multi: boolean) => void,
    private placed: (point: THREE.Vector3) => void,
    private changed: (before: MapDocument) => void,
    private notify: (message: string) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
    this.renderer.setClearColor(0x799ba3);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.scene.add(new THREE.HemisphereLight(0xe6f0fa, 0x465a31, 2.2));
    const sun = new THREE.DirectionalLight(0xffe1b2, 2.2);
    sun.position.set(-90, 160, 70);
    this.scene.add(sun);
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400),
      new THREE.MeshStandardMaterial({ color: 0x3e87a2, roughness: 0.6 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.22;
    this.scene.add(
      sea,
      this.terrain,
      this.objects,
      this.pivot,
      this.outline,
      this.collisions,
      this.ghost,
      this.coastPoints,
      this.accessOverlay,
      this.worldOverlay,
    );
    this.grid.position.y = 0.025;
    this.scene.add(this.grid);
    this.coastPoints.visible = false;
    this.ray.params.Points.threshold = 2;
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.orbit.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.minDistance = 3;
    this.orbit.maxDistance = 1300;
    this.orbit.addEventListener("change", () => this.render());
    this.transform = new TransformControls(this.camera, canvas);
    this.transform.setSpace("world");
    this.scene.add(this.transform.getHelper());
    this.transform.addEventListener("change", () => this.render());
    this.transform.addEventListener("dragging-changed", (event) => {
      this.orbit.enabled = !event.value;
      if (event.value) {
        this.dragBefore = structuredClone(this.doc());
        this.originals.clear();
        for (const o of this.doc().objects)
          if (this.selected.has(o.id)) this.originals.set(o.id, this.matrix(o));
        this.startPivot.copy(this.pivot.matrixWorld).invert();
      } else if (this.dragBefore) {
        const before = this.dragBefore;
        this.dragBefore = undefined;
        this.changed(before);
      }
    });
    this.transform.addEventListener("objectChange", () => {
      if (!this.dragBefore) return;
      if (this.transform.getMode() === "translate" && this.snapEnabled) {
        this.pivot.position.x = snap(this.pivot.position.x, this.snapStep);
        this.pivot.position.z = snap(this.pivot.position.z, this.snapStep);
        this.pivot.position.y = snap(this.pivot.position.y, this.heightStep);
      }
      this.pivot.updateMatrixWorld(true);
      const delta = new THREE.Matrix4().multiplyMatrices(
        this.pivot.matrixWorld,
        this.startPivot,
      );
      for (const o of this.doc().objects) {
        const original = this.originals.get(o.id);
        if (!original) continue;
        const m = new THREE.Matrix4().multiplyMatrices(delta, original),
          p = new THREE.Vector3(),
          q = new THREE.Quaternion(),
          s = new THREE.Vector3();
        m.decompose(p, q, s);
        o.x = THREE.MathUtils.clamp(p.x, -320, 320);
        o.y = THREE.MathUtils.clamp(p.y, -10, 80);
        o.z = THREE.MathUtils.clamp(p.z, -320, 320);
        o.yaw = THREE.MathUtils.radToDeg(
          new THREE.Euler().setFromQuaternion(q, "YXZ").y,
        );
        if (
          this.transform.getMode() === "scale" &&
          !this.asset(o.asset)?.primitive
        ) {
          const factor = [
              this.pivot.scale.x,
              this.pivot.scale.y,
              this.pivot.scale.z,
            ].sort((a, b) => Math.abs(b - 1) - Math.abs(a - 1))[0],
            baseScale = new THREE.Vector3().setFromMatrixScale(original);
          const components = baseScale.toArray();
          s.copy(
            baseScale.multiplyScalar(
              THREE.MathUtils.clamp(
                factor,
                0.05 / Math.min(...components),
                640 / Math.max(...components),
              ),
            ),
          );
        }
        o.scale = [s.x, s.y, s.z].map((n) =>
          THREE.MathUtils.clamp(Math.abs(n), 0.05, 640),
        ) as [number, number, number];
        this.updateObject(o);
      }
      this.updateOutline();
      this.render();
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (this.pointer.size) this.multiPointer = true;
      this.pointer.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        skip: this.transform.axis !== null || e.button !== 0,
      });
      if (this.mode === "coast" && e.button === 0) {
        this.setRay(e);
        const hit = this.ray.intersectObject(this.coastPoints)[0];
        if (hit?.index !== undefined) {
          this.coastIndex = hit.index;
          this.coastBefore = structuredClone(this.doc());
          this.orbit.enabled = false;
        }
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const point = this.point(e);
      if (!point) return;
      this.ghostPoint.copy(point);
      this.positionGhost();
      if (this.coastBefore && this.coastIndex !== undefined) {
        this.doc().coast[this.coastIndex] = { x: point.x, z: point.z };
        this.rebuildCoast();
      }
      this.render();
    });
    canvas.addEventListener("pointerup", (e) => {
      const start = this.pointer.get(e.pointerId);
      this.pointer.delete(e.pointerId);
      if (this.coastBefore) {
        const before = this.coastBefore;
        this.coastBefore = undefined;
        this.orbit.enabled = true;
        this.changed(before);
      } else if (
        start &&
        !start.skip &&
        !this.multiPointer &&
        Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6
      ) {
        this.setRay(e);
        if (this.mode === "coast") {
          if (e.shiftKey) {
            const point = this.point(e);
            if (point) this.insertCoast(point);
          }
        } else if (this.mode === "select") {
          const hit = this.ray.intersectObjects(
            this.objects.children,
            false,
          )[0];
          const id =
            hit?.instanceId !== undefined
              ? (hit.object.userData.ids[hit.instanceId] as string)
              : undefined;
          this.picked(id, e.shiftKey);
        } else {
          const point = this.point(e);
          if (point) this.placed(point);
        }
      }
      if (!this.pointer.size) this.multiPointer = false;
    });
    canvas.addEventListener("pointercancel", () => {
      this.pointer.clear();
      this.multiPointer = false;
      if (this.coastBefore) {
        this.changed(this.coastBefore);
        this.coastBefore = undefined;
      }
      this.orbit.enabled = true;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.city();
    this.resize();
  }
  isReady(id: string) {
    return this.cache.has(id);
  }
  objectBounds(o: MapObject) {
    const b = this.bounds(o);
    return b ? plainBounds(b) : undefined;
  }
  accessAreas(): AccessArea[] {
    const areas: AccessArea[] = [];
    for (const o of this.doc().objects) {
      if (!o.visible) continue;
      if (o.setup?.kind === "access")
        areas.push({
          id: o.id,
          owner: o.setup.target || o.id,
          label: o.name,
          kind:
            o.behavior === "access-stairs"
              ? "stairs"
              : o.behavior === "walkway"
                ? "walkway"
                : "door",
          bounds: objectBounds(o),
        });
      else if (o.layer === "Buildings")
        for (const g of this.cache.get(o.asset)?.guides ?? [])
          areas.push(worldGuide(o.id, g, this.matrix(o)));
    }
    return areas;
  }
  modelDoors(o: MapObject) {
    return (this.cache.get(o.asset)?.guides ?? []).filter(
      (g) => g.kind === "door",
    );
  }
  faceRoad(o: MapObject) {
    const road = nearestRoad(this.doc(), o);
    if (!road || road.distance < 0.01) return undefined;
    const guides = this.modelDoors(o),
      guide =
        guides.find((g) => g.id === o.accessDoor) ??
        guides.find((g) => g.exterior);
    const p =
      guide?.box.getCenter(new THREE.Vector3()) ?? new THREE.Vector3(0, 0, 1);
    return THREE.MathUtils.radToDeg(
      Math.atan2(road.x - o.x, road.z - o.z) - Math.atan2(p.x, p.z),
    );
  }
  placementWarnings(o: MapObject) {
    return placementProblems(
      o,
      this.doc(),
      (p) => this.objectBounds(p),
      this.accessAreas(),
    );
  }
  setAccess(show: boolean) {
    this.showAccess = show;
    this.updateAccessOverlay();
    this.render();
  }
  setWorld(show: boolean) {
    this.showWorld = show;
    this.updateWorldOverlay();
    this.render();
  }
  private clearOverlay(group: THREE.Group) {
    group.traverse((o) => {
      if (o instanceof THREE.Line || o instanceof THREE.Box3Helper) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
          m.dispose(),
        );
      }
    });
    group.clear();
  }
  private updateAccessOverlay() {
    this.clearOverlay(this.accessOverlay);
    if (!this.showAccess) return;
    const areas = this.accessAreas().filter(
      (a) =>
        !this.selected.size ||
        this.selected.has(a.owner) ||
        this.selected.has(a.id),
    );
    for (const a of areas.slice(0, 400)) {
      const b = a.bounds,
        box = new THREE.Box3(
          new THREE.Vector3(b.minX, b.minY, b.minZ),
          new THREE.Vector3(b.maxX, b.maxY, b.maxZ),
        );
      this.accessOverlay.add(
        new THREE.Box3Helper(
          box,
          a.kind === "stairs"
            ? 0x6ea8ff
            : a.kind === "walkway"
              ? 0x6edbdf
              : 0x73e6a2,
        ),
      );
      if (a.hinge && a.radius) {
        const points = Array.from(
          { length: 25 },
          (_, i) =>
            new THREE.Vector3(
              a.hinge!.x + Math.cos((i * Math.PI) / 12) * a.radius!,
              b.minY + 0.07,
              a.hinge!.z + Math.sin((i * Math.PI) / 12) * a.radius!,
            ),
        );
        this.accessOverlay.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color: 0xffbc66 }),
          ),
        );
      }
      if (a.exterior) {
        const p = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 },
          road = nearestRoad(this.doc(), p);
        if (road && road.distance < 40)
          this.accessOverlay.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(p.x, b.minY + 0.07, p.z),
                new THREE.Vector3(road.x, b.minY + 0.07, road.z),
              ]),
              new THREE.LineBasicMaterial({ color: 0x73e6a2 }),
            ),
          );
      }
    }
  }
  private updateWorldOverlay() {
    this.clearOverlay(this.worldOverlay);
    if (!this.showWorld) return;
    const routes = new Map<string, MapObject[]>();
    for (const o of this.doc().objects) {
      if (!o.visible || this.hiddenLayers.has(o.layer)) continue;
      const s = o.setup;
      if (s?.kind === "patrol") {
        if (!routes.has(s.route)) routes.set(s.route, []);
        routes.get(s.route)!.push(o);
      }
      if (s && "radius" in s && s.radius > 0) {
        const points = Array.from(
          { length: 49 },
          (_, i) =>
            new THREE.Vector3(
              o.x + Math.cos((i * Math.PI) / 24) * s.radius,
              o.y + 0.08,
              o.z + Math.sin((i * Math.PI) / 24) * s.radius,
            ),
        );
        this.worldOverlay.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({
              color: s.kind === "capture" ? 0xff8070 : 0x84d8b4,
            }),
          ),
        );
      }
    }
    for (const route of routes.values()) {
      route.sort(
        (a, b) =>
          (a.setup?.kind === "patrol" ? a.setup.order : 0) -
          (b.setup?.kind === "patrol" ? b.setup.order : 0),
      );
      const points = route.map((o) => new THREE.Vector3(o.x, o.y + 0.15, o.z));
      if (
        route[0]?.setup?.kind === "patrol" &&
        route[0].setup.loop &&
        points.length > 2
      )
        points.push(points[0].clone());
      if (points.length > 1)
        this.worldOverlay.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.LineBasicMaterial({ color: 0xf5cb72 }),
          ),
        );
    }
  }
  async thumbnail(asset: CatalogAsset) {
    const cached = this.thumbnailCache.get(asset.id);
    if (cached) return cached;
    await (this.pending.get(asset.id) ?? this.load(asset));
    const loaded = this.cache.get(asset.id);
    if (!loaded) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x202832);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x69705f, 2.5));
    const light = new THREE.DirectionalLight(0xffedda, 3);
    light.position.set(-3, 5, 4);
    scene.add(light);
    for (const p of loaded.parts) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.applyMatrix4(p.matrix);
      scene.add(mesh);
    }
    const center = loaded.bounds.getCenter(new THREE.Vector3()),
      size = loaded.bounds.getSize(new THREE.Vector3()),
      radius = Math.max(size.x, size.y, size.z, 0.2) * 0.8;
    const camera = new THREE.OrthographicCamera(
      (-radius * 4) / 3,
      (radius * 4) / 3,
      radius,
      -radius,
      0.01,
      Math.max(100, radius * 20),
    );
    camera.position
      .copy(center)
      .add(
        new THREE.Vector3(2.5, 1.8, 3).normalize().multiplyScalar(radius * 5),
      );
    camera.lookAt(center);
    const target = new THREE.WebGLRenderTarget(128, 96),
      pixels = new Uint8Array(128 * 96 * 4),
      previous = this.renderer.getRenderTarget();
    target.texture.colorSpace = THREE.SRGBColorSpace;
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, 128, 96, pixels);
    } finally {
      this.renderer.setRenderTarget(previous);
      target.dispose();
      this.render();
    }
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 96;
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(128, 96);
    for (let row = 0; row < 96; row++)
      image.data.set(
        pixels.subarray((95 - row) * 128 * 4, (96 - row) * 128 * 4),
        row * 128 * 4,
      );
    context.putImageData(image, 0, 0);
    const url = canvas.toDataURL("image/png");
    this.thumbnailCache.set(asset.id, url);
    if (this.thumbnailCache.size > 160)
      this.thumbnailCache.delete(this.thumbnailCache.keys().next().value!);
    if (
      !this.doc().objects.some((o) => o.asset === asset.id) &&
      this.ghostAsset?.id !== asset.id
    )
      this.releaseAsset(asset.id);
    return url;
  }
  private releaseAsset(id: string) {
    const loaded = this.cache.get(id);
    if (!loaded) return;
    const geometries = new Set(loaded.parts.map((p) => p.geometry)),
      materials = new Set(
        loaded.parts.flatMap((p) =>
          Array.isArray(p.material) ? p.material : [p.material],
        ),
      ),
      textures = new Set<THREE.Texture>();
    for (const m of materials)
      for (const value of Object.values(m))
        if (value instanceof THREE.Texture) textures.add(value);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    this.cache.delete(id);
  }
  setCustom(assets: Map<string, ArrayBuffer>) {
    this.custom = assets;
    for (const key of [...this.cache.keys()])
      if (key.startsWith("custom:") && !assets.has(key)) this.releaseAsset(key);
  }
  asset(id: string): CatalogAsset | undefined {
    return (
      CATALOG.find((a) => a.id === id) ??
      (this.custom.has(id)
        ? {
            id,
            name:
              this.doc().assets.find((a) => a.id === id)?.name ??
              "Custom model",
            layer: "Props",
            behavior: "solid",
          }
        : undefined)
    );
  }
  private matrix(o: MapObject) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(o.x, o.y, o.z),
      new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        THREE.MathUtils.degToRad(o.yaw),
      ),
      new THREE.Vector3(...o.scale),
    );
  }
  private async load(asset: CatalogAsset) {
    if (
      this.cache.has(asset.id) ||
      this.pending.has(asset.id) ||
      this.failed.has(asset.id)
    )
      return;
    const task = (async () => {
      await Promise.resolve();
      try {
        let root: THREE.Object3D;
        if (asset.primitive) root = primitiveModel(asset.primitive);
        else if (this.custom.has(asset.id))
          root = (
            await this.loader.parseAsync(
              this.custom.get(asset.id)!.slice(0),
              "",
            )
          ).scene;
        else root = (await this.loader.loadAsync(asset.url!)).scene;
        if (asset.id === "model:buildings/jail.glb")
          prepareJailReference(root as THREE.Group);
        root.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(root),
          center = bounds.getCenter(new THREE.Vector3());
        const anchor = asset.anchor ?? [center.x, bounds.min.y, center.z];
        root.position.sub(new THREE.Vector3(...anchor));
        root.updateMatrixWorld(true);
        const parts: Part[] = [];
        root.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          let geometry = o.geometry;
          if (o instanceof THREE.SkinnedMesh) {
            geometry = geometry.clone();
            const a = geometry.attributes.position,
              v = new THREE.Vector3();
            for (let i = 0; i < a.count; i++) {
              v.fromBufferAttribute(a, i);
              o.applyBoneTransform(i, v);
              a.setXYZ(i, v.x, v.y, v.z);
            }
            geometry.computeVertexNormals();
          }
          parts.push({
            geometry,
            material: o.material,
            matrix: o.matrixWorld.clone(),
            roof: o.userData.part === "roof",
          });
        });
        this.cache.set(asset.id, {
          parts,
          bounds: new THREE.Box3().setFromObject(root),
          guides: extractAccess(root),
        });
        if (
          this.doc().objects.some(
            (o) => this.selected.has(o.id) && o.asset === asset.id,
          )
        )
          this.onAssetLoaded?.();
        if (
          this.doc().objects.some((o) => o.asset === asset.id) ||
          this.ghostAsset?.id === asset.id
        )
          this.requestRebuild();
      } catch {
        this.failed.add(asset.id);
        this.notify(
          "Could not load " +
            asset.name +
            ". A placeholder remains; export keeps the asset reference.",
        );
      } finally {
        this.pending.delete(asset.id);
      }
    })();
    this.pending.set(asset.id, task);
    return task;
  }
  private requestRebuild() {
    if (!this.rebuildFrame)
      this.rebuildFrame = requestAnimationFrame(() => {
        this.rebuildFrame = 0;
        this.rebuild();
      });
  }
  rebuild() {
    for (const child of this.objects.children)
      if (child instanceof THREE.InstancedMesh) {
        child.dispose();
        if (child.userData.ownedMaterial)
          (Array.isArray(child.material)
            ? child.material
            : [child.material]
          ).forEach((m) => m.dispose());
      }
    this.objects.clear();
    this.refs.clear();
    const objectLookup = new Map(this.doc().objects.map((o) => [o.id, o]));
    const groups = new Map<
      string,
      {
        part: Part;
        items: { id: string; matrix: THREE.Matrix4; local: THREE.Matrix4 }[];
      }
    >();
    for (const o of this.doc().objects) {
      if (!o.visible || this.hiddenLayers.has(o.layer)) continue;
      const a = this.asset(o.asset);
      if (!a) continue;
      void this.load(a);
      const loaded = this.cache.get(o.asset),
        world = this.matrix(o);
      let parts = loaded?.parts;
      if (!parts) {
        const placeholder = this.placeholder(a);
        parts = placeholder.parts;
      }
      for (const part of parts) {
        if (this.hideRoofs && part.roof) continue;
        const materials = Array.isArray(part.material)
          ? part.material
          : [part.material];
        const materialKey = materials.map((m) => m.uuid).join("-");
        const key = part.geometry.uuid + materialKey + o.color;
        let group = groups.get(key);
        if (!group) {
          let material = part.material;
          if (o.color !== "#ffffff") {
            material = materials.map((m) => {
              const copy = m.clone();
              if (copy instanceof THREE.MeshStandardMaterial)
                copy.color.multiply(new THREE.Color(o.color));
              return copy;
            });
            if (!Array.isArray(part.material)) material = material[0];
          }
          group = { part: { ...part, material }, items: [] };
          groups.set(key, group);
        }
        group.items.push({
          id: o.id,
          matrix: new THREE.Matrix4().multiplyMatrices(world, part.matrix),
          local: part.matrix,
        });
      }
    }
    for (const { part, items } of groups.values()) {
      const batch = new THREE.InstancedMesh(
        part.geometry,
        part.material,
        items.length,
      );
      batch.frustumCulled = false;
      batch.userData.ownedMaterial = items.some(
        (item) => objectLookup.get(item.id)?.color !== "#ffffff",
      );
      batch.userData.ids = items.map((i) => i.id);
      items.forEach((item, index) => {
        batch.setMatrixAt(index, item.matrix);
        if (!this.refs.has(item.id)) this.refs.set(item.id, []);
        this.refs.get(item.id)!.push({ mesh: batch, index, local: item.local });
      });
      this.objects.add(batch);
    }
    const used = new Set(this.doc().objects.map((o) => o.asset));
    if (this.ghostAsset) used.add(this.ghostAsset.id);
    for (const id of this.cache.keys())
      if (this.cache.size > used.size + 8 && !used.has(id))
        this.releaseAsset(id);
    this.rebuildCoast();
    this.updateWorldOverlay();
    this.updateSelection();
    this.refreshGhost();
    this.render();
  }
  private placeholders = new Map<string, Loaded>();
  private placeholder(a: CatalogAsset) {
    if (!this.placeholders.has(a.id)) {
      const size = a.size ?? [1, 1, 1],
        g = new THREE.BoxGeometry(...size),
        m = new THREE.MeshStandardMaterial({
          color: 0x7c8173,
          wireframe: true,
        });
      this.placeholders.set(a.id, {
        parts: [
          {
            geometry: g,
            material: m,
            matrix: new THREE.Matrix4().makeTranslation(0, size[1] / 2, 0),
            roof: false,
          },
        ],
        bounds: new THREE.Box3(
          new THREE.Vector3(-size[0] / 2, 0, -size[2] / 2),
          new THREE.Vector3(size[0] / 2, size[1], size[2] / 2),
        ),
      });
    }
    return this.placeholders.get(a.id)!;
  }
  updateObject(o: MapObject) {
    for (const ref of this.refs.get(o.id) ?? []) {
      ref.mesh.setMatrixAt(
        ref.index,
        new THREE.Matrix4().multiplyMatrices(this.matrix(o), ref.local),
      );
      ref.mesh.instanceMatrix.needsUpdate = true;
    }
    this.render();
  }
  private bounds(o: MapObject) {
    const a = this.asset(o.asset);
    return (this.cache.get(o.asset) ?? (a && this.placeholder(a)))?.bounds
      .clone()
      .applyMatrix4(this.matrix(o));
  }
  setSelection(ids: Iterable<string>) {
    this.selected.clear();
    for (const id of ids) this.selected.add(id);
    this.updateSelection();
    this.render();
  }
  updateSelection() {
    this.transform.detach();
    const selected = this.doc().objects.filter((o) => this.selected.has(o.id));
    if (
      selected.length &&
      !selected.some((o) => o.locked) &&
      this.mode === "select"
    ) {
      const center = selected
        .reduce(
          (p, o) => p.add(new THREE.Vector3(o.x, o.y, o.z)),
          new THREE.Vector3(),
        )
        .divideScalar(selected.length);
      this.pivot.position.copy(center);
      this.pivot.rotation.set(0, 0, 0);
      this.pivot.scale.setScalar(1);
      this.pivot.updateMatrixWorld(true);
      this.transform.attach(this.pivot);
    }
    this.updateOutline();
  }
  private updateOutline() {
    const box = new THREE.Box3();
    for (const o of this.doc().objects)
      if (this.selected.has(o.id)) {
        const bounds = this.bounds(o);
        if (bounds) box.union(bounds);
      }
    this.outline.box.copy(box);
    this.outline.visible = !box.isEmpty();
    this.outline.updateMatrixWorld(true);
    this.updateCollisions();
    this.updateAccessOverlay();
    this.updateWorldOverlay();
  }
  setTransform(mode: "translate" | "rotate" | "scale") {
    if (mode === "scale" && this.selected.size > 1) {
      this.notify(
        "Scale one object at a time. Group move and rotate are supported.",
      );
      return;
    }
    if (
      mode === "scale" &&
      this.doc().objects.some(
        (o) => this.selected.has(o.id) && o.setup?.kind === "capture",
      )
    ) {
      this.notify("Set the capture radius in World Setup.");
      return;
    }
    this.transform.setMode(mode);
    this.transform.showX = mode !== "rotate";
    this.transform.showY = true;
    this.transform.showZ = mode !== "rotate";
    this.configureSnap();
  }
  configureSnap() {
    this.transform.setTranslationSnap(null);
    this.transform.setRotationSnap(
      this.snapEnabled ? (this.rotationStep * Math.PI) / 180 : null,
    );
    this.transform.setScaleSnap(this.snapEnabled ? 0.1 : null);
    if (this.grid) {
      const visible = this.grid.visible;
      this.grid.removeFromParent();
      this.grid.geometry.dispose();
      (Array.isArray(this.grid.material)
        ? this.grid.material
        : [this.grid.material]
      ).forEach((m) => m.dispose());
      this.grid = new THREE.GridHelper(
        640,
        Math.round(640 / Math.max(0.5, this.snapStep)),
        0xc4b089,
        0x859477,
      );
      this.grid.position.y = 0.025;
      this.grid.visible = visible;
      this.scene.add(this.grid);
    }
    this.render();
  }
  setGrid(visible: boolean) {
    this.grid.visible = visible;
    this.render();
  }
  setSection(height: number | undefined) {
    this.sectionHeight = height;
    this.renderer.clippingPlanes =
      height === undefined
        ? []
        : [new THREE.Plane(new THREE.Vector3(0, -1, 0), height)];
    this.render();
  }
  setCollisions(value: boolean) {
    this.showCollisions = value;
    this.updateCollisions();
    this.render();
  }
  private updateCollisions() {
    for (const o of this.collisions.children) {
      if (o instanceof THREE.Box3Helper) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    }
    this.collisions.clear();
    if (this.showCollisions)
      for (const o of this.doc().objects)
        if (o.visible && o.solid && !this.hiddenLayers.has(o.layer)) {
          const bounds = this.bounds(o);
          if (bounds)
            this.collisions.add(new THREE.Box3Helper(bounds, 0xff9069));
        }
  }
  private setRay(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect();
    this.cursor.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      (-(e.clientY - r.top) / r.height) * 2 + 1,
    );
    this.ray.setFromCamera(this.cursor, this.camera);
  }
  private point(e: { clientX: number; clientY: number }) {
    this.setRay(e);
    let point: THREE.Vector3 | undefined;
    if (this.onSurfaces && this.mode !== "coast") {
      const hit = this.ray
        .intersectObjects(this.objects.children, false)
        .find((h) => {
          if (!h.face || h.instanceId === undefined) return false;
          const matrix = new THREE.Matrix4();
          (h.object as THREE.InstancedMesh).getMatrixAt(h.instanceId, matrix);
          return h.face.normal.clone().transformDirection(matrix).y > 0.5;
        });
      if (hit)
        point = hit.point.clone().add(new THREE.Vector3(0, this.height, 0));
    }
    point ??=
      this.ray.ray.intersectPlane(
        new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.height),
        new THREE.Vector3(),
      ) ?? undefined;
    if (!point || Math.abs(point.x) > 320 || Math.abs(point.z) > 320) return;
    const s = this.snapEnabled ? this.snapStep : 0;
    if (s) {
      point.x = snap(point.x, s);
      point.z = snap(point.z, s);
    }
    return point;
  }
  setGhost(
    asset: CatalogAsset | undefined,
    yaw = 0,
    scale?: [number, number, number],
  ) {
    this.ghostAsset = asset;
    this.ghostYaw = yaw;
    this.ghostScale = scale ?? asset?.scale ?? [1, 1, 1];
    if (asset) void this.load(asset);
    this.refreshGhost();
  }
  private refreshGhost() {
    this.ghost.clear();
    if (this.ghostAsset) {
      const loaded =
        this.cache.get(this.ghostAsset.id) ?? this.placeholder(this.ghostAsset);
      for (const p of loaded.parts) {
        const mesh = new THREE.Mesh(p.geometry, this.ghostMaterial);
        mesh.applyMatrix4(p.matrix);
        this.ghost.add(mesh);
      }
    }
    this.ghost.visible =
      !!this.ghostAsset && (this.mode === "place" || this.mode === "road");
    this.positionGhost();
  }
  private positionGhost() {
    this.ghost.position.copy(this.ghostPoint);
    this.ghost.rotation.y = THREE.MathUtils.degToRad(this.ghostYaw);
    this.ghost.scale.set(...this.ghostScale);
    if (this.ghostAsset) {
      const candidate = {
        id: "preview",
        asset: this.ghostAsset.id,
        name: this.ghostAsset.name,
        x: this.ghostPoint.x,
        y: this.ghostPoint.y,
        z: this.ghostPoint.z,
        yaw: this.ghostYaw,
        scale: this.ghostScale,
        solid: [
          "solid",
          "loot",
          "tree",
          "rock",
          "sulfur",
          "metal",
          "workbench",
          "furnace",
        ].includes(this.ghostAsset.behavior),
        layer: this.ghostAsset.layer,
      } as MapObject;
      this.ghostMaterial.color.setHex(
        this.placementWarnings(candidate).length ? 0xed7568 : 0x78dcac,
      );
    }
  }
  setMode(mode: typeof this.mode) {
    this.mode = mode;
    this.coastPoints.visible = mode === "coast";
    this.ghost.visible =
      !!this.ghostAsset && (mode === "place" || mode === "road");
    this.updateSelection();
    this.render();
  }
  rebuildCoast() {
    for (const child of this.terrain.children)
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    this.terrain.clear();
    const shape = new THREE.Shape();
    this.doc().coast.forEach((p, i) =>
      i ? shape.lineTo(p.x, -p.z) : shape.moveTo(p.x, -p.z),
    );
    shape.closePath();
    const land = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshStandardMaterial({ color: 0x819b5d, roughness: 0.9 }),
    );
    land.rotation.x = -Math.PI / 2;
    land.position.y = -0.04;
    this.terrain.add(land);
    const vertices = this.doc().coast.flatMap((p) => [p.x, 0.15, p.z]);
    this.coastPoints.geometry.dispose();
    this.coastPoints.geometry = new THREE.BufferGeometry();
    this.coastPoints.geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(vertices, 3),
    );
    this.render();
  }
  private insertCoast(point: THREE.Vector3) {
    const d = this.doc();
    if (d.coast.length >= 256) {
      this.notify("Shoreline limit: 256 points");
      return;
    }
    let index = 0,
      best = Infinity,
      nearest = { x: 0, z: 0 };
    for (let i = 0; i < d.coast.length; i++) {
      const a = d.coast[i],
        b = d.coast[(i + 1) % d.coast.length],
        dx = b.x - a.x,
        dz = b.z - a.z,
        t = THREE.MathUtils.clamp(
          ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz),
          0,
          1,
        ),
        x = a.x + t * dx,
        z = a.z + t * dz,
        distance = Math.hypot(x - point.x, z - point.z);
      if (distance < best) {
        best = distance;
        index = i;
        nearest = { x, z };
      }
    }
    const before = structuredClone(d);
    d.coast.splice(index + 1, 0, nearest);
    this.coastIndex = index + 1;
    this.changed(before);
  }
  removeCoastPoint() {
    if (this.coastIndex === undefined || this.doc().coast.length <= 6) return;
    const before = structuredClone(this.doc());
    this.doc().coast.splice(this.coastIndex, 1);
    this.coastIndex = undefined;
    this.changed(before);
  }
  city() {
    this.orbit.target.set(0, 0, 0);
    this.camera.position.set(95, 110, 135);
    this.orbit.update();
    this.render();
  }
  fit() {
    const bounds = new THREE.Box3();
    for (const o of this.doc().objects) {
      const b = this.bounds(o);
      if (b) bounds.union(b);
    }
    for (const p of this.doc().coast)
      bounds.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3()),
      size = bounds.getSize(new THREE.Vector3());
    const distance =
      (Math.max(size.z, size.x / this.camera.aspect) /
        (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) *
      1.12;
    this.orbit.target.copy(center);
    this.camera.position
      .copy(center)
      .add(
        new THREE.Vector3(0.5, 1, 0.7)
          .normalize()
          .multiplyScalar(Math.max(25, distance)),
      );
    this.orbit.update();
    this.render();
  }
  top() {
    const target = this.orbit.target.clone();
    const distance = Math.max(25, this.camera.position.distanceTo(target));
    this.camera.position.copy(target).add(new THREE.Vector3(0, distance, 0.01));
    this.orbit.update();
    this.render();
  }
  focus() {
    const box = new THREE.Box3();
    for (const o of this.doc().objects)
      if (this.selected.has(o.id)) {
        const b = this.bounds(o);
        if (b) box.union(b);
      }
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3()),
      size = box.getSize(new THREE.Vector3()).length();
    this.orbit.target.copy(center);
    this.camera.position
      .copy(center)
      .add(
        new THREE.Vector3(1, 1.2, 1.5)
          .normalize()
          .multiplyScalar(Math.max(8, size * 1.7)),
      );
    this.orbit.update();
    this.render();
  }
  render() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.camera.near = THREE.MathUtils.clamp(
        this.camera.position.distanceTo(this.orbit.target) / 200,
        0.1,
        2,
      );
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
      this.canvas.dataset.editor = JSON.stringify({
        objects: this.doc().objects.length,
        selected: [...this.selected],
        mode: this.mode,
        loaded: this.cache.size,
        loading: this.pending.size,
        failed: [...this.failed],
        drawCalls: this.renderer.info.render.calls,
      });
    });
  }
  private resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.render();
  }
}
