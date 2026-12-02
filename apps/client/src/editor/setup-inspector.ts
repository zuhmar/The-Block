import type { MapObject } from "./document";
import { NPC_WEAPONS, RESOURCES, defaultSetup } from "./setup";
export function setupInspector(
  parent: HTMLElement,
  o: MapObject,
  objects: MapObject[],
  patch: (fn: (o: MapObject) => void) => void,
) {
  const defaults = defaultSetup(o.behavior);
  if (!defaults) return;
  const heading = document.createElement("h3");
  heading.textContent = "WORLD SETUP";
  parent.append(heading);
  if (!o.setup) {
    const button = document.createElement("button");
    button.textContent = "Configure " + defaults.kind;
    button.onclick = () =>
      patch((p) => {
        p.setup = defaultSetup(p.behavior);
      });
    parent.append(button);
    return;
  }
  const s = o.setup;
  const set = (key: string, value: unknown) =>
    patch((p) => {
      if (p.setup) (p.setup as unknown as Record<string, unknown>)[key] = value;
    });
  function input(
    label: string,
    key: string,
    value: string | number,
    min?: number,
    max?: number,
    step = 1,
  ) {
    const row = document.createElement("label");
    row.className = "field";
    const caption = document.createElement("span");
    caption.textContent = label;
    const field = document.createElement("input");
    field.setAttribute("aria-label", label);
    field.type = typeof value === "number" ? "number" : "text";
    field.value = String(value);
    field.dataset.setup = key;
    if (typeof value === "number") {
      field.min = String(min ?? 0);
      field.max = String(max ?? 1e6);
      field.step = String(step);
    } else field.maxLength = 48;
    field.onchange = () =>
      set(
        key,
        typeof value === "number" ? Number(field.value) : field.value.trim(),
      );
    row.append(caption, field);
    parent.append(row);
  }
  function select(
    label: string,
    key: string,
    value: string,
    choices: readonly (string | { value: string; label: string })[],
  ) {
    const row = document.createElement("label");
    row.className = "field";
    row.textContent = label;
    const field = document.createElement("select");
    field.setAttribute("aria-label", label);
    field.dataset.setup = key;
    for (const c of choices)
      field.add(
        typeof c === "string" ? new Option(c, c) : new Option(c.label, c.value),
      );
    field.value = value;
    field.onchange = () => set(key, field.value);
    row.append(field);
    parent.append(row);
  }
  function check(label: string, key: string, value: boolean) {
    const row = document.createElement("label");
    row.className = "check";
    const field = document.createElement("input");
    field.type = "checkbox";
    field.checked = value;
    field.dataset.setup = key;
    field.onchange = () => set(key, field.checked);
    row.append(field, document.createTextNode(label));
    parent.append(row);
  }
  if (s.kind === "housing") {
    input("Purchase price", "price", s.price, 0, 1e8);
    input("Daily upkeep", "daily", s.daily, 0, 1e7);
    const note = document.createElement("p");
    note.className = "quiet";
    note.textContent =
      "Plot width and depth use the boundary dimensions above.";
    parent.append(note);
  }
  if (s.kind === "capture") {
    select("Controlled resource", "resource", s.resource, RESOURCES);
    input("Capture radius (m)", "radius", s.radius, 1, 160, 0.5);
    input("Capture time (seconds)", "seconds", s.seconds, 1, 3600);
    input("Resource reward", "reward", s.reward, 1, 1e6);
  }
  if (s.kind === "patrol") {
    input("Route name", "route", s.route);
    input("Waypoint order", "order", s.order, 0, 2000);
    input("Wait at waypoint (seconds)", "wait", s.wait, 0, 3600, 0.5);
    check("Loop route", "loop", s.loop);
  }
  if (s.kind === "npc") {
    input("NPC count", "count", s.count, 1, 20);
    input("Spawn spread (m)", "radius", s.radius, 0, 80, 0.5);
    select(
      "Weapon",
      "weapon",
      s.weapon,
      NPC_WEAPONS.map((w) => ({
        value: w,
        label: w === "rifle" ? "Assault rifle" : w.toUpperCase(),
      })),
    );
    const routes = [
      ...new Set(
        objects.flatMap((p) =>
          p.setup?.kind === "patrol" ? [p.setup.route] : [],
        ),
      ),
    ];
    if (s.route && !routes.includes(s.route)) routes.push(s.route);
    select("Assigned patrol", "route", s.route, [
      { value: "", label: "No route" },
      ...routes.map((r) => ({ value: r, label: r })),
    ]);
  }
  if (s.kind === "resource") {
    select("Resource type", "resource", s.resource, RESOURCES);
    input("Resource node count", "count", s.count, 1, 50);
    input("Spawn spread (m)", "radius", s.radius, 0, 160, 0.5);
    input("Yield per node", "amount", s.amount, 1, 1e6);
    check("Randomize respawn location", "randomize", s.randomize);
  }
  if (s.kind === "loot") {
    input("Loot point count", "count", s.count, 1, 50);
    input("Spawn spread (m)", "radius", s.radius, 0, 160, 0.5);
  }
  if (s.kind === "access") {
    select("Linked building", "target", s.target, [
      { value: "", label: "Independent passage" },
      ...objects
        .filter((p) => p.layer === "Buildings")
        .map((p) => ({ value: p.id, label: p.name })),
    ]);
    const note = document.createElement("p");
    note.className = "quiet";
    note.textContent =
      "Width, height and depth define the space to keep clear. Linked guides follow building moves.";
    parent.append(note);
  }
}
