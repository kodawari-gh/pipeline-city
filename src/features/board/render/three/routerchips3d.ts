// The small hardware of the router's board (routerparts3d.ts): the tinned legs of its chips, the barrel jack, the edge router's mains and the
// label's print.
import { BoxGeometry } from 'three';
import type * as threeTypes from 'three';
import { drum, instanced, rectBox, SEG, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { routerMac } from '@/features/network/render/plan/netaddr';
import { routerInput } from '@/features/network/render/router/routerplan';
import { tex } from './casekit3d';
import { pkg } from './pcbkit3d';
import { mm } from './routerboardfit3d';

/** A tinned lead as an instance: its middle and its size. */
interface Lead {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/** The barcode: bars of random widths, the same for the same tier. */
function barcode(c: CanvasRenderingContext2D, tier: number, { w, h }: { w: number; h: number }): void {
  let s = tier * 7919 + 13;
  const rnd = (): number => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  c.fillStyle = '#16181c';
  for (let x = 24; x < w - 24;) {
    const bw = 2 + Math.floor(rnd() * 3) * 2;
    if (rnd() > 0.45) {
      c.fillRect(x, 12, bw, h * 0.26);
    }
    x += bw + 2 + Math.floor(rnd() * 3) * 2;
  }
}

/** The label: a white sticker with the barcode, the model and the two MACs (the ones the network layer shows: `routerMac`). */
export function sticker(tier: number): ReturnType<typeof tex> {
  const i = routerInput(tier),
    lan = routerMac(tier, true),
    wan = routerMac(tier, false);
  return tex(`router-label:${tier}`, 640, 200, (c, w, h) => {
    c.fillStyle = '#f2f2ee';
    c.fillRect(0, 0, w, h);
    barcode(c, tier, { w, h });
    c.font = '700 30px "Consolas", "DejaVu Sans Mono", monospace';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(`RELAY ${i.soc}  ${i.std}`, 24, h * 0.46, w - 48);
    c.font = '600 30px "Consolas", "DejaVu Sans Mono", monospace';
    c.fillText(`LAN ${lan}`, 24, h * 0.66, w - 48);
    c.fillText(`WAN ${wan}`, 24, h * 0.86, w - 48);
  });
}

/** The tinned leads of a QFN along its four sides (instanced: one draw). */
export function qfnLeads(
  g: threeTypes.Group,
  r: geometryTypes.RectLike,
  { pitch, tin }: { pitch: number; tin: ReturnType<typeof mat> },
): void {
  const n = Math.max(4, Math.floor(r.w / pitch) - 1),
    out: Lead[] = [];
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * pitch,
      cx = r.x + r.w / 2,
      cy = r.y + r.h / 2,
      e = mm(0.15);
    out.push(
      { x: cx + o, y: -(r.y - e), z: mm(0.1), sx: pitch * 0.5, sy: mm(0.3), sz: mm(0.2) },
      { x: cx + o, y: -(r.y + r.h + e), z: mm(0.1), sx: pitch * 0.5, sy: mm(0.3), sz: mm(0.2) },
      { x: r.x - e, y: -(cy + o), z: mm(0.1), sx: mm(0.3), sy: pitch * 0.5, sz: mm(0.2) },
      { x: r.x + r.w + e, y: -(cy + o), z: mm(0.1), sx: mm(0.3), sy: pitch * 0.5, sz: mm(0.2) },
    );
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), tin, out));
}

/** One gull wing `o` along the body `r` from its middle, on its near side (`s` -1) or far side. */
function wing(r: geometryTypes.RectLike, o: number, s: number): Lead {
  const z = mm(0.25),
    sz = mm(0.2);
  if (r.h >= r.w) {
    const x = s < 0 ? r.x - mm(0.35) : r.x + r.w + mm(0.35);
    return { x, y: -(r.y + r.h / 2 + o), z, sx: mm(0.7), sy: mm(0.4), sz };
  }
  const y = s < 0 ? r.y - mm(0.35) : r.y + r.h + mm(0.35);
  return { x: r.x + r.w / 2 + o, y: -y, z, sx: mm(0.4), sy: mm(0.7), sz };
}

/** A flash's gull-wing legs: `n` a side down the long sides of the body `r` (a SOIC-8's west and east, a TSOP's both long sides), each out of the body and onto its pad. */
export function legs(
  g: threeTypes.Group,
  r: geometryTypes.RectLike,
  { n, pitch, tin }: { n: number; pitch: number; tin: ReturnType<typeof mat> },
): void {
  const out: Lead[] = [];
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * pitch;
    out.push(wing(r, o, -1), wing(r, o, 1));
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), tin, out));
}

/** The DC barrel jack (the home and gigabit routers' and the 10G's): a black body with its socket let into the top. */
export function dcJack(g: threeTypes.Group, r: geometryTypes.RectLike, h: number): void {
  const body = mat(0x13_15_18, { roughness: 0.6 }),
    dark = mat(0x05_06_08, { roughness: 0.8 }),
    steel = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 });
  g.add(softBox(r, 0, h, body, 8));
  const c = { x: r.x + r.w / 2, y: r.y + r.h * 0.38 },
    ring = Math.min(r.w, r.h) * 0.3;
  g.add(
    drum({ x: c.x, y: c.y, z0: h, z1: h + mm(0.25), r: ring, sides: SEG.disc }, dark),
    drum({ x: c.x, y: c.y, z0: h, z1: h + mm(1.4), r: ring * 0.28, sides: SEG.post }, steel),
  );
}

/** The edge router's mains: an inlet (a black shroud with its three pins) over a supply module in a steel can. */
export function mains(g: threeTypes.Group, inlet: geometryTypes.RectLike, psu: geometryTypes.RectLike): void {
  const body = mat(0x13_15_18, { roughness: 0.6 }),
    dark = mat(0x05_06_08, { roughness: 0.8 }),
    pin = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 });
  const mouth = { x: inlet.x + inlet.w * 0.12, y: inlet.y + inlet.h * 0.12, w: inlet.w * 0.76, h: inlet.h * 0.76 };
  g.add(softBox(inlet, 0, mm(17), body, 12), rectBox(mouth, mm(17), mm(17.4), dark));
  for (const f of [0.28, 0.5, 0.72]) {
    const blade = { x: inlet.x + inlet.w * f - mm(0.8), y: inlet.y + inlet.h * 0.34, w: mm(1.6), h: inlet.h * 0.32 };
    g.add(rectBox(blade, mm(17.4), mm(19.5), pin));
  }
  pkg(g, psu, { z: 0, h: mm(11), lines: ['RL-PSU 60W', '100-240V', 'A0 2250'], mould: 0x2a_2d_32, bevel: 12 });
}
