import { render } from 'preact';
import { crash, loadAutosaveOffer, loadPreviousOffer, snapshot, speed, watchConnection } from './store';
import { booted, bootFail, bootMenu, bootStage } from './boot';
import { guardPage } from './touchguard';
import { Hud } from '../core/ui/Hud';
import { buildOpen, galleryOpen, holdTop, levelUp } from '../core/ui/state';
import { initAudio, sceneOf } from './audio';
import { must } from '../core/sim/must';

// A pinch is the camera's zoom, never the page's (`touchguard.ts`).
guardPage();

// The main menu (Continue when an autosave exists, New game, Load game, Settings) shows once the boot screen has gone. The sim only starts once the player chooses.
loadAutosaveOffer();
loadPreviousOffer();
// Sound (src/app/audio/AUDIO.md): silent until the first gesture, loads after the boot screen, and plays the log notes of each snapshot.
// The clock's hold: level-up outranks the tutorial popup, which outranks the in-game menu.
initAudio(
  undefined,
  () => ({
    speed: speed.value,
    hold: holdTop.value,
    crashed: crash.value !== null,
    levelUp: levelUp.value?.level ?? null,
  }),
  () =>
    sceneOf({
      booted: booted.value,
      build: buildOpen.value,
      gallery: galleryOpen.value,
      game: snapshot.value !== null,
    }),
);
// The page follows the connection: offline, the notice says how to go on (`store.ts`, `setOnline`).
watchConnection();
// The 3D renderer (docs/render/three.md) is the game's view. Its code loads here; the boot screen stays until the 3D mount ends it (docs/render/load.md).
// If the world cannot start (no WebGL), the screen stays and says why (`bootFail`): there is no game to play without it.
const host = must(document.querySelector<HTMLElement>('#board'), '#board in index.html');
bootStage('Loading the 3D world', 0.08);
const mountWorld = async (): Promise<void> => {
  try {
    const m = await import('../features/board/render/three/board3d');
    await m.mountBoard3d(host);
  } catch (error) {
    bootFail(error);
    throw error;
  }
};
// oxlint-disable-next-line unicorn/prefer-top-level-await -- the HUD must draw while the 3D world still loads
void mountWorld();
render(<Hud />, must(document.querySelector('#hud'), '#hud in index.html'));
bootMenu(); // (the menu shows at once, over the boot screen: the screen keeps its picture and a progress line)

// No browser right-click menu anywhere in the game. Text fields keep theirs (copy and paste), and the dev server keeps it for Inspect.
if (!import.meta.env.DEV) {
  globalThis.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (
      t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      (t instanceof HTMLElement && t.isContentEditable)
    ) {
      return;
    }
    e.preventDefault();
  });
}
