export const HUD_CONTROLS = [
  {
    id: "inventory-button",
    label: "BAG",
    action: "Open inventory",
    icon: "inventory",
    key: "I",
  },
  {
    id: "housing-button",
    label: "LAND",
    action: "Land, upkeep and hand crafting",
    icon: "housing",
    key: "H",
  },
  {
    id: "build-tool",
    label: "BUILD",
    action: "Toggle building",
    icon: "build",
    key: "B",
  },
  {
    id: "pause-button",
    label: "PAUSE",
    action: "Pause or resume game",
    icon: "pause",
    key: "Escape",
  },
  {
    id: "settings-button",
    label: "SETTINGS",
    action: "Open settings",
    icon: "settings",
    key: "O",
  },
] as const;
export function hudControlsMarkup() {
  return `<nav class="hud-actions" aria-label="Game controls">${HUD_CONTROLS.map((c) => `<button id="${c.id}" class="hud-action" type="button" aria-label="${c.action}" aria-keyshortcuts="${c.key}" title="${c.action} (${c.key === "Escape" ? "Esc" : c.key})"${c.icon === "settings" ? ' aria-haspopup="dialog" aria-controls="settings-overlay"' : ""}><img src="/assets/ui/hud/${c.icon}.webp" width="48" height="48" alt="" draggable="false"><kbd aria-hidden="true">${c.key === "Escape" ? "Esc" : c.key}</kbd><span>${c.label}</span></button>`).join("")}</nav>`;
}
export function allowsHudShortcut(
  e: { repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  editing: boolean,
) {
  return !editing && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;
}
