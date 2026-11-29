// The parts with dies in the showcase (showcase.ts): memory, the cards, the CPU and the TPM. Their covers fade as the camera comes in.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { must } from '@/core/render/must';
import type { Theme } from '@/core/render/theme';
import type * as specsTypes from '@/features/board/sim/specs';
import { GEO } from '../../layout/layout';
import { cardModel } from '../cardmodel3d';
import { cpuModel } from '../cpu3d';
import { dieShown, ramStick, stickFade } from '../ram3d';
import { tpmDieFace, tpmDieFade, tpmModel } from '../tpm3d';
import { marker, markerOn, upright, withArt, withLayout } from './stand';

export function ramShowcase(spec: specsTypes.RamSpec, T: Theme): threeTypes.Object3D {
  // (the spreaders go and the chips' dies come in as the camera comes to a chip: each chip's face reads its own zoom, the cover goes with the nearest)
  return upright(
    withLayout(() =>
      withArt((art) => {
        const slot = must(GEO.dimm[0], 'memory slot').rect,
          options = { ecc: Boolean(spec.ecc), label: spec.name, dies: { art, T, spec } },
          st = ramStick(spec.visual, slot, options),
          seen = st.dies.map(() => 0);
        for (const [i, at] of st.dies.entries()) {
          art.reveal(at, (zoom) => {
            seen[i] = dieShown(zoom);
            stickFade(st, Math.max(...seen));
          });
        }
        return st.root;
      }),
    ),
    true,
  );
}

export function cardShowcase(spec: specsTypes.CardSpec | specsTypes.NicSpec, T: Theme): threeTypes.Object3D {
  // (standing, as in the case, and it stays so: its cooler fades and its face shows as the camera comes in)
  const stood = upright(
    withLayout(() =>
      withArt((art) => {
        const card = cardModel({ art, T }, { kind: spec.kind, visual: spec.visual, slot: 0 });
        card.pose(0);
        art.reveal(markerOn(card.root, card.face), card.pose);
        // (a NIC's controller: its lid fades over the die's own band, as in the case)
        if (card.die) {
          art.reveal(markerOn(card.root, card.die.stand), card.lod);
        }
        // (a graphics or an AI card's two dies: each lid fades over its own die's band)
        for (const d of card.dies) {
          art.reveal(markerOn(card.root, d.stand), d.lod);
        }
        return card.root;
      }),
    ),
  );
  // (a graphics or an AI card shows its backplate, over its parts; a NIC's parts stand on its north face, away from the viewer: half a turn shows them first)
  if (spec.kind === 'nic') {
    stood.rotation.y = Math.PI;
  }
  return stood;
}

export function cpuShowcase(spec: specsTypes.CpuSpec, T: Theme): threeTypes.Object3D {
  return upright(
    withLayout(() =>
      withArt((art) => {
        const c = cpuModel(art, T, spec);
        art.reveal(c.centre, c.lod);
        return c.root;
      }),
    ),
  );
}

/** The die's still fades in as the camera comes in, as the game's live die does. */
export function tpmShowcase(visual: string, T: Theme): threeTypes.Object3D {
  return upright(
    withLayout(() =>
      withArt((art) => {
        const g = new Group();
        tpmModel(g, visual, (top, r, z) => {
          if (r.part !== 'die') {
            return;
          }
          const face = tpmDieFace({ art, T, visual }, top, { r, z: z + 2 });
          art.reveal(marker(top, r, z + 2), (zoom) => {
            tpmDieFade(face, zoom, r.w);
          });
        });
        return g;
      }),
    ),
  );
}
