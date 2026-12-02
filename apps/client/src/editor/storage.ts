import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import {
  validateMap,
  validateGlb,
  MAX_ASSET_TOTAL,
  MAX_ASSET_BYTES,
  type MapDocument,
} from "./document";
const DB_NAME = "street-survival-map-editor-v1";
let opening: Promise<IDBDatabase> | undefined;
function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 2);
    let blocked = false;
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains("project"))
        r.result.createObjectStore("project");
      r.result.createObjectStore("versions", { keyPath: "id" });
      r.result.createObjectStore("blobs");
    };
    r.onblocked = () => {
      blocked = true;
      reject(
        Error("Close other editor tabs, then retry to enable version storage."),
      );
    };
    r.onsuccess = () => {
      if (blocked) {
        r.result.close();
        return;
      }
      r.result.onversionchange = () => {
        r.result.close();
        opening = undefined;
      };
      resolve(r.result);
    };
    r.onerror = () => reject(r.error ?? Error("Editor storage unavailable"));
  }).catch((error) => {
    opening = undefined;
    throw error;
  }));
}
export async function saveDraft(
  doc: MapDocument,
  assets: Map<string, ArrayBuffer>,
) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("project", "readwrite");
    tx.objectStore("project").put({ doc, assets: [...assets] }, "draft");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export async function loadDraft() {
  const db = await database();
  return new Promise<
    { doc: unknown; assets: [string, ArrayBuffer][] } | undefined
  >((resolve, reject) => {
    const r = db.transaction("project").objectStore("project").get("draft");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export function exportBundle(
  doc: MapDocument,
  assets: Map<string, ArrayBuffer>,
) {
  const files: Record<string, Uint8Array> = {
    "map.json": strToU8(JSON.stringify(doc, null, 2)),
  };
  for (const a of doc.assets) {
    const bytes = assets.get(a.id);
    if (!bytes) throw Error("Missing imported model: " + a.name);
    files["assets/" + a.id.replace("custom:", "") + ".glb"] = new Uint8Array(
      bytes,
    );
  }
  return zipSync(files, { level: 1 });
}
export function importBundle(bytes: Uint8Array, known: ReadonlySet<string>) {
  if (bytes.byteLength > MAX_ASSET_TOTAL + 8 * 1024 * 1024)
    throw Error("Map bundle is too large");
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      const valid =
        file.name === "map.json" ||
        /^assets\/[a-z0-9-]{1,64}\.glb$/i.test(file.name);
      if (!valid) return false;
      total += file.originalSize;
      if (
        file.originalSize > MAX_ASSET_BYTES ||
        total > MAX_ASSET_TOTAL + 4 * 1024 * 1024
      )
        throw Error("Expanded map bundle exceeds its limits");
      return true;
    },
  });
  if (!files["map.json"] || files["map.json"].length > 4 * 1024 * 1024)
    throw Error("Bundle needs a valid map.json");
  const doc = validateMap(JSON.parse(strFromU8(files["map.json"])), known),
    assets = new Map<string, ArrayBuffer>();
  for (const a of doc.assets) {
    const data = files["assets/" + a.id.replace("custom:", "") + ".glb"];
    if (!data || data.byteLength !== a.bytes)
      throw Error("Missing or incorrect model: " + a.name);
    const buffer = data.slice().buffer as ArrayBuffer;
    validateGlb(buffer);
    assets.set(a.id, buffer);
  }
  return { doc, assets };
}
export function download(name: string, bytes: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const MAX_NAMED_VERSIONS = 20,
  MAX_RECOVERY_VERSIONS = 5;
export type MapVersion = {
  id: string;
  name: string;
  createdAt: number;
  automatic: boolean;
  objects: number;
};
type StoredVersion = MapVersion & {
  doc: MapDocument;
  files: [string, string][];
};
function collectBlobs(tx: IDBTransaction, records: StoredVersion[]) {
  const used = new Set(records.flatMap((r) => r.files.map(([, key]) => key))),
    store = tx.objectStore("blobs"),
    cursor = store.openKeyCursor();
  cursor.onsuccess = () => {
    const c = cursor.result;
    if (!c) return;
    if (!used.has(String(c.key))) store.delete(c.key);
    c.continue();
  };
}
export async function saveVersion(
  doc: MapDocument,
  assets: Map<string, ArrayBuffer>,
  name: string,
  automatic = false,
) {
  name = name.trim();
  if (!name || name.length > 80)
    throw Error("Give this version a name (up to 80 characters).");
  const snapshot = structuredClone(doc);
  const files = await Promise.all(
    snapshot.assets.map(async (a) => {
      const bytes = assets.get(a.id);
      if (!bytes || bytes.byteLength !== a.bytes)
        throw Error("Missing imported model: " + a.name);
      validateGlb(bytes);
      const hash = await crypto.subtle.digest("SHA-256", bytes),
        key = Array.from(new Uint8Array(hash), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
      return { id: a.id, key, bytes };
    }),
  );
  const record: StoredVersion = {
    id: crypto.randomUUID(),
    name,
    automatic,
    createdAt: Date.now(),
    objects: snapshot.objects.length,
    doc: snapshot,
    files: files.map((f) => [f.id, f.key]),
  };
  const db = await database();
  return new Promise<MapVersion>((resolve, reject) => {
    const tx = db.transaction(["versions", "blobs"], "readwrite"),
      store = tx.objectStore("versions"),
      all = store.getAll();
    let failure: Error | undefined;
    all.onsuccess = () => {
      const records = all.result as StoredVersion[];
      if (
        !automatic &&
        records.filter((r) => !r.automatic).length >= MAX_NAMED_VERSIONS
      ) {
        failure = Error(
          "20 named versions are saved. Delete a version or export a ZIP before saving another.",
        );
        tx.abort();
        return;
      }
      const expired = automatic
        ? records
            .filter((r) => r.automatic)
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(MAX_RECOVERY_VERSIONS - 1)
        : [];
      expired.forEach((r) => store.delete(r.id));
      store.add(record);
      for (const file of files) {
        const get = tx.objectStore("blobs").getKey(file.key);
        get.onsuccess = () => {
          if (get.result === undefined)
            tx.objectStore("blobs").put(file.bytes, file.key);
        };
      }
      collectBlobs(tx, [
        ...records.filter((r) => !expired.some((e) => e.id === r.id)),
        record,
      ]);
    };
    tx.oncomplete = () =>
      resolve({
        id: record.id,
        name,
        automatic,
        createdAt: record.createdAt,
        objects: record.objects,
      });
    tx.onabort = () =>
      reject(failure ?? tx.error ?? Error("Version could not be saved"));
    tx.onerror = () =>
      reject(tx.error ?? Error("Version storage is unavailable"));
  });
}
export async function listVersions(): Promise<MapVersion[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const r = db.transaction("versions").objectStore("versions").getAll();
    r.onsuccess = () =>
      resolve(
        (r.result as StoredVersion[])
          .map(({ id, name, createdAt, automatic, objects }) => ({
            id,
            name,
            createdAt,
            automatic,
            objects,
          }))
          .sort((a, b) => b.createdAt - a.createdAt),
      );
    r.onerror = () => reject(r.error);
  });
}
export async function loadVersion(id: string) {
  const db = await database();
  return new Promise<{ doc: MapDocument; assets: Map<string, ArrayBuffer> }>(
    (resolve, reject) => {
      const tx = db.transaction(["versions", "blobs"]),
        get = tx.objectStore("versions").get(id),
        assets = new Map<string, ArrayBuffer>();
      let version: StoredVersion | undefined, failure: Error | undefined;
      get.onsuccess = () => {
        version = get.result;
        if (!version || !Array.isArray(version.files)) {
          failure = Error("Saved version is missing or invalid");
          return;
        }
        for (const [asset, key] of version.files) {
          const r = tx.objectStore("blobs").get(key);
          r.onsuccess = () => {
            if (!r.result) {
              failure = Error("Saved version is missing a model");
              return;
            }
            assets.set(asset, r.result);
          };
        }
      };
      tx.oncomplete = () => {
        if (failure || !version) reject(failure ?? Error("Version missing"));
        else resolve({ doc: version.doc, assets });
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? Error("Version read aborted"));
    },
  );
}
export async function deleteVersion(id: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["versions", "blobs"], "readwrite"),
      store = tx.objectStore("versions"),
      r = store.getAll();
    r.onsuccess = () => {
      store.delete(id);
      collectBlobs(
        tx,
        (r.result as StoredVersion[]).filter((v) => v.id !== id),
      );
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
/** Avoid overwriting custom bytes still referenced by undo history or another map. */
export function mergeImportedAssets(
  doc: MapDocument,
  incoming: Map<string, ArrayBuffer>,
  existing: Map<string, ArrayBuffer>,
) {
  const next = structuredClone(doc),
    merged = new Map(existing);
  for (const asset of next.assets) {
    const bytes = incoming.get(asset.id) ?? existing.get(asset.id);
    if (!bytes) throw Error("Missing imported model: " + asset.name);
    const old = existing.get(asset.id),
      incomingBytes = new Uint8Array(bytes);
    if (
      old &&
      (old.byteLength !== bytes.byteLength ||
        new Uint8Array(old).some((b, i) => b !== incomingBytes[i]))
    ) {
      const previous = asset.id;
      asset.id = "custom:" + crypto.randomUUID();
      for (const o of next.objects)
        if (o.asset === previous) o.asset = asset.id;
    }
    merged.set(asset.id, bytes);
  }
  return { doc: next, assets: merged };
}
