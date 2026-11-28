// The top edge of a graphics card's cooler (gpucooler3d.ts): the light bar and the maker's name, which face the glass when the card stands.
import { Group, Mesh, PlaneGeometry } from 'three';
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import { BRANDS } from '@/core/render/brands';
import { badgeTex } from './casekit3d';
import { glowMat } from './fans3d';
import type * as fans3dTypes from './fans3d';
import type * as gpushroud3dTypes from './gpushroud3d';
import { MM } from './pcbkit3d';
import { decalMat } from './pcbmask3d';

/** The light bar either side of the maker's name on the top edge. Returns the light bar's material. */
export function topEdge(
  g: Group,
  spins: fans3dTypes.Spin[],
  c: gpushroud3dTypes.Cooler,
): threeTypes.MeshStandardMaterial {
  const { face, plugX0, wallLo, wallHi } = c,
    xa = face.x,
    xb = xa + face.w,
    yb = face.y + face.h;
  const accent = glowMat(0x3b_e3_ff, 0x1d_6f_80),
    zl = (wallLo + wallHi) / 2,
    nameH = (wallHi - wallLo) * 0.7,
    nameW = (nameH * 1024) / 112,
    nameX = (xa + Math.min(xb, plugX0)) / 2;
  for (const [b0, b1] of [
    [xa + 8 * MM, nameX - nameW / 2 - 4 * MM],
    [nameX + nameW / 2 + 4 * MM, Math.min(xb - 14 * MM, plugX0 - 2 * MM)],
  ] as const) {
    if (b1 - b0 > 200) {
      g.add(rectBox({ x: b0, y: yb, w: b1 - b0, h: 6 }, zl - 0.6 * MM, zl + 0.6 * MM, accent));
    }
  }
  spins.push({ rotor: new Group(), ring: accent, needs: null, fixed: 0x3b_e3_ff });
  const name = badgeTex('gpu-edge', 1024, 112, 'ocula', '#c8ced8', BRANDS.ocula.colors.accent, null, { h: 0.86 });
  if (name) {
    const d = new Mesh(
      new PlaneGeometry(nameW, nameH).rotateX(Math.PI / 2),
      decalMat(name, { rough: 0.4, metal: 0.6, cut: true }),
    );
    d.position.set(nameX, -(yb + 0.6), zl);
    g.add(d);
  }
  return accent;
}
