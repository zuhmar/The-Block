import {
  listVersions,
  saveVersion,
  loadVersion,
  deleteVersion,
  exportBundle,
  download,
} from "./storage";
import type { MapDocument } from "./document";
export function installVersions(
  current: () => { doc: MapDocument; assets: Map<string, ArrayBuffer> },
  restore: (data: {
    doc: MapDocument;
    assets: Map<string, ArrayBuffer>;
  }) => void,
  notify: (text: string) => void,
) {
  const dialog = document.createElement("dialog");
  dialog.id = "versions-dialog";
  dialog.innerHTML =
    '<h2>Map versions</h2><p>Keep up to 20 named versions. Imported models are included. Five recovery snapshots are kept separately.</p><form id="version-form"><label>Version name <input id="version-name" maxlength="80" required placeholder="Downtown block layout"></label><button class="primary" type="submit">Save named version</button></form><div id="version-list"></div><button id="versions-close" type="button">Close</button>';
  document.body.append(dialog);
  const list = dialog.querySelector<HTMLElement>("#version-list")!,
    form = dialog.querySelector<HTMLFormElement>("form")!,
    name = dialog.querySelector<HTMLInputElement>("#version-name")!;
  let busy = false;
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    dialog
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((b) => (b.disabled = true));
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      busy = false;
      dialog
        .querySelectorAll<HTMLButtonElement>("button")
        .forEach((b) => (b.disabled = false));
    }
  }
  async function render() {
    list.replaceChildren();
    const versions = await listVersions();
    if (!versions.length) {
      list.textContent =
        "No saved versions yet. Autosave keeps your current draft separately.";
      return;
    }
    for (const v of versions) {
      const row = document.createElement("article");
      row.className = "version-row";
      row.dataset.version = v.id;
      const title = document.createElement("strong");
      title.textContent = v.name;
      const details = document.createElement("small");
      details.textContent =
        (v.automatic ? "Recovery · " : "Named · ") +
        new Date(v.createdAt).toLocaleString() +
        " · " +
        v.objects +
        " objects";
      const controls = document.createElement("div");
      function button(label: string, fn: () => Promise<void>) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.onclick = () => void action(fn);
        controls.append(b);
      }
      button("Restore", async () => {
        const data = await loadVersion(v.id);
        if (
          !confirm(
            "Restore " +
              v.name +
              "? Your current layout will be kept in a recovery snapshot and undo history.",
          )
        )
          return;
        const now = current();
        await saveVersion(
          now.doc,
          now.assets,
          "Before restore · " + v.name.slice(0, 60),
          true,
        );
        restore(data);
        await render();
        dialog.close();
        notify("Version restored. Undo returns to the previous layout.");
      });
      button("Export ZIP", async () => {
        const data = await loadVersion(v.id);
        download(
          (v.name.replace(/[^a-z0-9_-]/gi, "-").slice(0, 60) || "map-version") +
            ".zip",
          exportBundle(data.doc, data.assets).slice().buffer as ArrayBuffer,
          "application/zip",
        );
      });
      button("Delete", async () => {
        if (
          !confirm(
            "Delete this saved version? The current draft is unaffected.",
          )
        )
          return;
        await deleteVersion(v.id);
        await render();
      });
      row.append(title, details, controls);
      list.append(row);
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    void action(async () => {
      const now = current();
      await saveVersion(now.doc, now.assets, name.value);
      name.value = "";
      await render();
      notify("Named map version saved on this device.");
    });
  };
  dialog.querySelector<HTMLButtonElement>("#versions-close")!.onclick = () =>
    dialog.close();
  return {
    open: () =>
      void action(async () => {
        await render();
        dialog.showModal();
        name.focus();
      }),
  };
}
