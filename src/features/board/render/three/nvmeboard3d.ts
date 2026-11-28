// The NVMe stick's board (see the header of nvme3d.ts): its outline, its edge fingers, its mask on both sides, its sticker and its screw.
import type { Group } from 'three';
import { mat } from '@/core/render/three/materials';
import { decal, screws } from './casekit3d';
import { MM } from './pcbkit3d';
import { decalMat, maskTop } from './pcbmask3d';
import type * as pcbmask3dTypes from './pcbmask3d';
import { arc, fingers, padRing, pcbSlab } from './pcbshape3d';
import { KEY, NVME_Z, stickRect } from './nvmeframe3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { stickerTex } from './nvmesticker3d';

/** The mask's colours: a black board, the copper under it a shade lighter. */
const MASK = 0x12_15_19,
  MASK_ART = { mask: '#121519', trace: '#1b2027' } as const;

/** The board: chamfered at the fingers, the M key cut into that edge, the notch at its east end. */
function slabOf({ X0, X1, Y0, Y1 }: nvmeframe3dTypes.Stick): ReturnType<typeof pcbSlab> {
  const cy = (Y0 + Y1) / 2,
    ky = Y0 + KEY.y,
    { w: kw, d: kd } = KEY;
  const outline: [number, number][] = [
    [X0, Y0 + 12],
    [X0 + 12, Y0],
    ...arc({ x: X1 - 10, y: Y0 + 10, r: 10 }, [-Math.PI / 2, 0], 4),
    ...arc({ x: X1, y: cy, r: 40 }, [-Math.PI / 2, -Math.PI * 1.5], 14),
    ...arc({ x: X1 - 10, y: Y1 - 10, r: 10 }, [0, Math.PI / 2], 4),
    [X0 + 12, Y1],
    [X0, Y1 - 12],
    [X0, ky + kw],
    ...arc({ x: X0 + kd - kw, y: ky, r: kw }, [Math.PI / 2, -Math.PI / 2], 8),
    [X0, ky - kw],
  ];
  return pcbSlab(outline, { z0: NVME_Z.pcb, z1: NVME_Z.top }, { mask: MASK });
}

/** The board and its fingers: 38 pads on top (four left out at the key), 37 under, offset by half the pitch. */
export function nvmePcb(g: Group, s: nvmeframe3dTypes.Stick): void {
  const pcb = slabOf(s);
  pcb.name = 'nvme-pcb';
  g.add(pcb);
  const ky = s.Y0 + KEY.y,
    top = Array.from({ length: 38 }, (_, i) => i)
      .filter((i) => i < 29 || i > 32)
      .map((i) => s.Y0 + 38.25 + i * 11.5),
    under = Array.from({ length: 37 }, (_, i) => s.Y0 + 44 + i * 11.5).filter((y) => Math.abs(y - ky) > 24);
  const tab = { x: s.X0 + 3, len: 63, width: 7.5, z0: NVME_Z.pcb, z1: NVME_Z.top };
  fingers(g, tab, { top, bottom: under });
}

/** What the mask leaves out: the notch, the key, the two chamfers. */
function maskCuts({ X0, X1, Y0, Y1 }: nvmeframe3dTypes.Stick): NonNullable<pcbmask3dTypes.MaskArt['cuts']> {
  const cy = (Y0 + Y1) / 2,
    ky = Y0 + KEY.y,
    { w: kw, d: kd } = KEY;
  return [
    { circle: [X1, cy, 40] },
    { rect: { x: X0, y: ky - kw, w: kd - kw, h: 2 * kw } },
    { circle: [X0 + kd - kw, ky, kw] },
    {
      poly: [
        [X0, Y0],
        [X0 + 12, Y0],
        [X0, Y0 + 12],
      ],
    },
    {
      poly: [
        [X0, Y1],
        [X0, Y1 - 12],
        [X0 + 12, Y1],
      ],
    },
  ];
}

/** The silkscreen round the parts. */
function maskParts(p: nvmeframe3dTypes.StickParts): NonNullable<pcbmask3dTypes.MaskArt['parts']> {
  return [
    { r: p.pmic, ref: 'U5' },
    { r: p.ctrl, ref: 'U1' },
    { r: p.xtal, ref: 'Y1' },
    { r: p.dram, ref: 'U2' },
    { r: p.nand[0], ref: 'U3' },
    { r: p.nand[1], ref: 'U4' },
    ...p.ind.map((r, i) => ({ r, ref: `L${i + 1}` })),
  ];
}

/** The mask, top and under: the traces, the silkscreen round the parts, the bare laminate under the fingers, the notch and the key cut out. */
export function nvmeMasks(g: Group, s: nvmeframe3dTypes.Stick, p: nvmeframe3dTypes.StickParts): void {
  const { X0, X1, Y0, Y1 } = s,
    h = Y1 - Y0;
  const face = { x: X0, y: Y0, w: X1 - X0, h };
  const cuts = maskCuts(s);
  const bare = [{ x: X0, y: Y0, w: 70, h }];
  const rev = { x: X0 + 77.6 * MM, y: Y0 + 15.5 * MM, s: 'REV 1.0', mm: 0.9, rot: true };
  const topArt: pcbmask3dTypes.MaskArt = {
    ...MASK_ART,
    seed: 7,
    bare,
    cuts,
    parts: maskParts(p),
    text: [rev],
  };
  g.add(maskTop('nvme-top', { r: face, z: NVME_Z.top }, topArt));
  const tp = Array.from({ length: 12 }, (_, i) => ({
    x: X0 + (8 + (i % 6) * 1.6) * MM,
    y: Y0 + (i < 6 ? 6.5 : 14.5) * MM,
    w: 0.9 * MM,
    h: 0.9 * MM,
  }));
  const text = [
    { x: X0 + 70.5 * MM, y: Y0 + 3 * MM, s: 'M.2 2280-S2-M', mm: 1 },
    { x: X0 + 70.5 * MM, y: Y0 + 19.2 * MM, s: 'PCIe 4.0 x4', mm: 1 },
  ];
  const underArt: pcbmask3dTypes.MaskArt = { ...MASK_ART, seed: 11, bare, cuts, pads: tp, text };
  g.add(maskTop('nvme-under', { r: face, z: NVME_Z.pcb, under: true }, underArt));
}

/** The serial sticker underneath, the notch's gold ring on both faces, and the screw through it into the standoff: an M2 pan head, 4 mm across. */
export function nvmeFittings(g: Group, s: nvmeframe3dTypes.Stick, look: nvmeframe3dTypes.NvmeLook): void {
  const { X1 } = s,
    cy = (s.Y0 + s.Y1) / 2,
    { pcb: z0, top: z1 } = NVME_Z;
  const face = decalMat(stickerTex(look), { rough: 0.55, metal: 0.25 });
  const sticker = decal(stickRect(s, [24, 2.4], [44, 17.2]), z0 - 0.6, face);
  sticker.rotation.x = Math.PI;
  g.add(sticker);
  const ring = { r0: 40, r1: 64, half: true };
  g.add(padRing({ x: X1, y: cy, z: z1 }, ring), padRing({ x: X1, y: cy, z: z0 }, { ...ring, under: true }));
  const steel = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.3 });
  g.add(screws([{ x: X1, y: -cy, z: z1 }], 'z+', 46, steel));
}
