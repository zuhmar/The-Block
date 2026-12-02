import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  HUD_CONTROLS,
  hudControlsMarkup,
  allowsHudShortcut,
} from "../apps/client/src/fps/hud-controls";

test("five HUD controls expose unique shortcut hints and real transparent sprites", async () => {
  assert.equal(new Set(HUD_CONTROLS.map((c) => c.key)).size, 5);
  const markup = hudControlsMarkup();
  for (const c of HUD_CONTROLS) {
    assert(markup.includes(`id="${c.id}"`));
    assert(markup.includes(`aria-keyshortcuts="${c.key}"`));
    const meta = await sharp(
      `apps/client/static/assets/ui/hud/${c.icon}.webp`,
    ).metadata();
    assert.equal(meta.width, 128);
    assert.equal(meta.height, 128);
    assert.equal(meta.hasAlpha, true);
  }
});
test("HUD shortcut guard rejects held keys, typing and browser shortcut modifiers", () => {
  const e = { repeat: false, ctrlKey: false, metaKey: false, altKey: false };
  assert(allowsHudShortcut(e, false));
  assert(!allowsHudShortcut(e, true));
  for (const flag of ["repeat", "ctrlKey", "metaKey", "altKey"] as const)
    assert(!allowsHudShortcut({ ...e, [flag]: true }, false));
});
