// The slot hardware that stands up off the flat PCB (boardhw3d.ts): PCIe armour and latches, the CPU socket's load frame and lever.
import { CylinderGeometry, Group, Mesh, Path, Shape } from 'three';
import type * as threeTypes from 'three';
import { SEG, extrude, place, rectBox, rounded, softBox, tube } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO, PCIE_RAILS, PKG, SOCKET_E } from '../../layout/layout';
import { hexNum, skinOf, slotArmour } from '../../skins';
import { brushed, tiled } from '../casekit3d';
import { grow } from '../boardModel/common';

/** How far the CPU socket's load lever turns about its long side when it is lifted (radians; a bare socket, or a CPU on its way in or out). */
export const LEVER_OPEN = -1.3;

interface Looks {
  steel: threeTypes.Material;
  latchM: threeTypes.Material;
}

/** The armour: a thin steel wall round the slot's sides, a little proud of it, its top edge rolled; the latch stands at the east end. */
function slotParts(g: Group, r: geometryTypes.RectLike, { armour, steel, latchM }: Looks & { armour: boolean }): void {
  const t = 10,
    z0 = BOARD_Z + 10,
    z1 = BOARD_Z + 152;
  if (armour) {
    for (const s of [
      { x: r.x - t, y: r.y - t, w: r.w + 2 * t, h: t },
      { x: r.x - t, y: r.y + r.h, w: r.w + 2 * t, h: t },
      { x: r.x - t, y: r.y, w: t, h: r.h },
    ]) {
      g.add(softBox(s, z0, z1, steel, 4));
    }
  }
  g.add(softBox({ x: r.x + r.w, y: r.y - 16, w: 70, h: r.h + 32 }, BOARD_Z, BOARD_Z + 190, latchM, 10));
  g.add(rectBox({ x: r.x + r.w + 44, y: r.y - 16, w: 26, h: r.h + 32 }, BOARD_Z + 190, BOARD_Z + 240, latchM));
}

/** The load frame over the socket's border; `o`: its outline. */
function loadFrame(o: geometryTypes.RectLike, steel: threeTypes.Material): Mesh {
  const inner = grow(PKG, SOCKET_E - 26),
    frame = new Shape(),
    hole = new Path();
  frame
    .moveTo(o.x, -o.y)
    .lineTo(o.x + o.w, -o.y)
    .lineTo(o.x + o.w, -(o.y + o.h))
    .lineTo(o.x, -(o.y + o.h))
    .closePath();
  hole
    .moveTo(inner.x, -inner.y)
    .lineTo(inner.x, -(inner.y + inner.h))
    .lineTo(inner.x + inner.w, -(inner.y + inner.h))
    .lineTo(inner.x + inner.w, -inner.y)
    .closePath();
  frame.holes.push(hole);
  const plate = place(
    new Mesh(
      extrude(frame, { depth: 16, bevelEnabled: true, bevelSize: 4, bevelThickness: 4, bevelSegments: SEG.bevelFlat }),
      steel,
    ),
  );
  plate.position.z = BOARD_Z + 70;
  return plate;
}

/** The lever down the frame's east side, the handle turned out at the south end under its hook. */
function leverParts(g: Group, o: geometryTypes.RectLike, { steel, latchM, cpuIn }: Looks & { cpuIn: boolean }): void {
  const lx = o.x + o.w + 40,
    ys = o.y + o.h + 50,
    zl = BOARD_Z + 46;
  // (the lever turns on its own long side, the hinge at the north end: Build my PC lifts it for a CPU on its way out, `userData.leverOf`)
  const lever = new Group();
  lever.position.set(lx, 0, zl);
  lever.userData['leverOf'] = 'cpu0';
  if (!cpuIn) {
    lever.rotation.y = LEVER_OPEN;
  }
  const path = rounded(
      [
        [lx, -(o.y + 40), zl],
        [lx, -ys, zl],
        [lx + 170, -ys, zl],
      ],
      40,
      SEG.corner,
    ),
    arm = tube(path, { r: 13, sides: SEG.midRound }, steel);
  arm.position.set(-lx, 0, -zl);
  const cap = place(new Mesh(new CylinderGeometry(20, 20, 70, SEG.post).rotateZ(Math.PI / 2), latchM));
  cap.position.set(200, -ys, 0);
  lever.add(arm, cap);
  g.add(lever);
  g.add(
    rectBox({ x: lx - 30, y: ys - 70, w: 60, h: 40 }, BOARD_Z, BOARD_Z + 70, steel),
    rectBox({ x: lx - 26, y: o.y + 10, w: 52, h: 70 }, BOARD_Z, BOARD_Z + 64, steel),
  );
}

/**
 * The hardware round the sockets that the flat drawing cannot show: a steel armour round the PCIe slots the skin armours, the retention latch at each slot's far end,
 * and the CPU socket's load frame and lever. `cpuIn`: a CPU sits in the socket, so its lever is down (a bare socket has it lifted, as a bare memory socket has its latches open).
 */
export function slotHardware(cpuIn = true): Group {
  const g = new Group();
  const sk = skinOf(GEO.tier),
    latchM = mat(hexNum(sk.latch), { roughness: 0.5 }),
    steel = mat(0x95_9a_a3, { metalness: 0.75, roughness: 0.38, map: tiled(brushed(), 10, 1) });
  for (const [i, r] of PCIE_RAILS.entries()) {
    slotParts(g, r, { armour: slotArmour(GEO.tier, i), steel, latchM });
  }
  const o = grow(PKG, SOCKET_E + 20);
  g.add(loadFrame(o, steel));
  leverParts(g, o, { steel, latchM, cpuIn });
  return g;
}
