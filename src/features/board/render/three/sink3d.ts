/* oxlint-disable import/max-dependencies -- one model: the casting, the fins, the fan's seat */
// The heatsinks over the board's VRMs (specs `vrm-sink`, `ram-sink`), built into a group in board space: the live board and the showcase share it.
import type * as threeTypes from 'three';
import type { Theme } from '@/core/render/theme';
import { SEG, drum, rectBox, rod, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mergeStatic } from '@/core/render/three/merge';
import { NYLON, mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { GEO, RAM_SINK, VRM_SINK } from '../layout/layout';
import { SINK_FAN_RIM } from '../layout/boardlayout';
import { sinkFanRect } from '../devices';
import { vrmSinkArt } from '../sinkArt';
import { hexNum, skinOf } from '../skins';
import { brushed, outlinePts, shapeOf, slab, tiled } from './casekit3d';
import { fanDepth } from './fans3d';
import { HEAD, sinkHead } from './sinkhead3d';

/**
 * What the caller needs to fit the sink's fan: its square in the housing (null where the sink has none), the fan's underside and the sink's top, as z. `skin`: the
 * casting's material, which the airflow lens's thermal view makes glow.
 */
export interface SinkFit {
  spot: geometryTypes.RectLike | null;
  foot: number;
  top: number;
  skin: threeTypes.MeshStandardMaterial[];
}

/**
 * The heights over the board: the thermal pad on the power stages (40 tall), the foot that stands on it, the block over the chokes (150 tall: it
 * clears them), the fins' root. The fins' tops: passive, big.
 */
const Z = { pad: BOARD_Z + 40, foot: BOARD_Z + 70, block: BOARD_Z + 200, root: BOARD_Z + 300 } as const;
const TOP = { fins: BOARD_Z + 560, big: BOARD_Z + 720 } as const;
/** The depth of a sink fan's middle (its cable leaves its frame there). */
export const SINK_FAN_MID = HEAD.fan + fanDepth(40) / 2;
/** Across each sink, from its north edge: the strip of power stages its foot stands on. */
const FOOT = { 'vrm-sink': [12, 162], 'ram-sink': [4, 110] } as const;

/** The two screws through the board: in each sink's end phases, where the phase art leaves room (`vrmPhaseArt`, `dramPhaseArt`), under its foot. */
function screwSpots(kind: 'vrm-sink' | 'ram-sink'): [number, number][] {
  const ps = kind === 'vrm-sink' ? GEO.vrmPhases : GEO.dPhases,
    [a] = ps,
    b = ps.at(-1);
  if (!a || !b) {
    return [];
  }
  return kind === 'vrm-sink'
    ? [
        [a.x + 295, a.y + 105],
        [b.x + 295, b.y + 105],
      ]
    : [
        [a.x + 192, a.y + 75],
        [b.x + 192, b.y + 75],
      ];
}

/** The casting under its fins: the thermal pad, the foot on it, the block over the chokes, and the plate in the board's finish `insert`. */
function casting(
  g: threeTypes.Group,
  kind: 'vrm-sink' | 'ram-sink',
  look: { anod: threeTypes.MeshStandardMaterial; insert: string | null | undefined },
): void {
  const r = kind === 'vrm-sink' ? VRM_SINK : RAM_SINK,
    { anod, insert } = look;
  const [f0, f1] = FOOT[kind],
    foot = { x: r.x + 10, y: r.y + f0, w: r.w - 20, h: f1 - f0 };
  const pad = { x: foot.x + 14, y: foot.y + 8, w: foot.w - 28, h: foot.h - 16 };
  g.add(rectBox(pad, Z.pad, Z.foot, mat(0x95_9a_a3, { roughness: 0.85 })));
  const footShape = shapeOf(outlinePts(foot, 0, [24, 24, 24, 24]));
  g.add(slab(footShape, Z.foot, Z.block + 2, anod, 6));
  const blockShape = shapeOf(outlinePts(r, 0, [44, 44, 44, 44]));
  g.add(slab(blockShape, Z.block, Z.root, anod, 8));
  if (insert !== null && insert !== undefined && insert !== '') {
    const plate = { x: r.x + 60, y: r.y + r.h - 2, w: r.w - 120, h: 6 },
      m = mat(hexNum(insert), { metalness: 0.6, roughness: 0.38, map: tiled(brushed(), 8, 1) });
    g.add(rectBox(plate, Z.block + 20, Z.root - 20, m));
  }
}

/** The fin rails up to `top`, stopping at the underside of the fan's housing `H`. */
function rails(
  g: threeTypes.Group,
  fins: readonly geometryTypes.RectLike[],
  look: { H: geometryTypes.RectLike | null; top: number; anod: threeTypes.MeshStandardMaterial },
): void {
  const { H, top, anod } = look;
  for (const f of fins) {
    // (under the fan's housing the rails stop at its underside)
    const t = Math.max(12, f.h * 0.5),
      y = f.y + (f.h - t) / 2,
      a = f.x + 4,
      b = f.x + f.w - 4;
    const runs: [number, number, number][] = H
      ? [
          [a, Math.min(b, H.x), top],
          [Math.max(a, H.x + H.w), b, top],
          [Math.max(a, H.x), Math.min(b, H.x + H.w), HEAD.base + 2],
        ]
      : [[a, b, top]];
    for (const [x0, x1, z1] of runs) {
      if (x1 - x0 > 20) {
        g.add(softBox({ x: x0, y, w: x1 - x0, h: t }, Z.root - 10, z1, anod, 6));
      }
    }
  }
}

/** The big sink's heat pipe, arched over the fins' tops `top`. */
function heatPipe(g: threeTypes.Group, pipe: geometryTypes.RectLike, top: number): void {
  const px = pipe.x + pipe.w / 2,
    cu = mat(0xc0_79_3a, { metalness: 0.8, roughness: 0.36 }),
    ya = -(pipe.y + 20),
    yb = -(pipe.y + pipe.h - 20);
  g.add(
    rod({ a: [px, ya, Z.root - 20], b: [px, ya, top + 30], r: 15, sides: SEG.part }, cu),
    rod({ a: [px, ya, top + 30], b: [px, yb, top + 30], r: 15, sides: SEG.part }, cu),
    rod({ a: [px, yb, top + 30], b: [px, yb, Z.root - 20], r: 15, sides: SEG.part }, cu),
  );
}

/** The screws: a boss of the casting on a nylon washer on the board, the shaft through it, a washer and the head behind. */
function screwsOf(g: threeTypes.Group, kind: 'vrm-sink' | 'ram-sink', anod: threeTypes.MeshStandardMaterial): void {
  const steel = mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.32 }),
    nylon = mat(NYLON, { roughness: 0.7 });
  for (const [x, y] of screwSpots(kind)) {
    g.add(
      drum({ x, y, z0: BOARD_Z, z1: BOARD_Z + 8, r: 46, sides: SEG.disc }, nylon),
      drum({ x, y, z0: BOARD_Z + 8, z1: Z.foot + 2, r: 38, sides: SEG.disc }, anod),
    );
    g.add(
      drum({ x, y, z0: BOARD_Z - 72, z1: BOARD_Z + 8, r: 20, sides: SEG.part }, steel),
      drum({ x, y, z0: BOARD_Z - 72, z1: BOARD_Z - 64, r: 50, sides: SEG.disc }, nylon),
      drum({ x, y, z0: BOARD_Z - 102, z1: BOARD_Z - 72, r: 44, sides: SEG.disc }, steel),
    );
  }
}

/** The drawing's fin rails and heat pipe (`vrmSinkArt`); the art itself is thrown away. */
function sinkPlan(
  T: Theme,
  visual: string,
  at: { rect: geometryTypes.RectLike; spot: geometryTypes.RectLike | null },
): ReturnType<typeof vrmSinkArt> {
  const p = vrmSinkArt(T, visual, { rect: at.rect, fanRect: at.spot ?? undefined });
  p.root.destroy({ children: true });
  p.fan?.destroy({ children: true });
  p.over?.destroy({ children: true });
  return p;
}

/** The rails' tops (the fan sink's stand as tall as its housing, flush under the cover's plate). */
function railTop(visual: string): number {
  if (visual === 'vrm-sink-big') {
    return TOP.big;
  }
  return visual === 'vrm-sink-fan' ? HEAD.cover : TOP.fins;
}

/**
 * The sink as a real regulator sink: an anodised casting screwed on from behind the board (a nylon washer under each screw's head, a boss round
 * it). Its foot stands on a thermal pad on the power stages; the block over it clears the chokes; the drawing's fin rails (`vrmSinkArt`) are
 * machined out of its top (taller and fewer on the big sink, its heat pipe arched over them), a brushed plate on its face toward the socket.
 * The fan sink carries a housing of the same casting over its fan's square (`spot`), as boards with an active regulator sink have it: a block
 * of finer fins between two side walls, the 40 mm fan sunk on them blowing down, a cover over it with a round grille; the air leaves along
 * the fin channels, open at both ends.
 */
export function sinkBody(
  g: threeTypes.Group,
  T: Theme,
  spec: { kind: 'vrm-sink' | 'ram-sink'; visual: string },
): SinkFit {
  const { kind, visual } = spec,
    spot = visual === 'vrm-sink-fan' ? sinkFanRect(kind) : null,
    p = sinkPlan(T, visual, { rect: kind === 'vrm-sink' ? VRM_SINK : RAM_SINK, spot });
  // (in the board's finish, as the maker would match it: skins.ts)
  const sk = skinOf(GEO.tier),
    top = railTop(visual);
  const H = spot && {
    x: spot.x - SINK_FAN_RIM,
    y: spot.y - SINK_FAN_RIM,
    w: spot.w + 2 * SINK_FAN_RIM,
    h: spot.h + 2 * SINK_FAN_RIM,
  };
  const anod = mat(hexNum(sk.sink), { metalness: 0.5, roughness: 0.46, map: tiled(brushed(), 6, 1) });
  casting(g, kind, { anod, insert: sk.insert });
  rails(g, p.fins ?? [], { H, top, anod });
  if (p.pipe) {
    heatPipe(g, p.pipe, top);
  }
  screwsOf(g, kind, anod);
  if (spot && H) {
    sinkHead(g, { box: H, spot, anod });
  }
  // (the casting's material is a skin's, so the palette merge leaves it: its meshes merge here, by that material, into one draw)
  mergeStatic(g, { own: true, ok: (m) => m.material === anod });
  return spot ? { spot, foot: HEAD.fan, top: HEAD.top, skin: [anod] } : { spot, foot: Z.root, top, skin: [anod] };
}
