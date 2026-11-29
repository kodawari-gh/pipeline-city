/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import type { CoolerSpec, FanSpec } from '../sim/specs';
import { box, disc, mix, rgrad } from '@/core/render/ink';
import * as caseProps from '../../room/render/desk/props/case';
import * as devices from './devices';
import { metals, screw } from './coolerHardware';
import * as sinks from './coolerSinks';
import { radiatorArt } from './radiatorArt';
import * as frames from './radiatorFrame';
import type { Theme } from '@/core/render/theme';

// The CPU cooler (docs/render/board.md "Cooler"): three looks on the same mounting plate (`COOLER`), which is the hit area, the empty-slot
// outline and where the fan cable plugs in. The stock cooler is a round aluminium heatsink with radial vanes and a small fan; the tower is
// a fin stack (rails along east-west) with copper heat pipes and an edge-on fan on its east end, blowing west through the fins; the liquid loop (an AIO) is a pump head with a ring light, its two tubes
// running to the radiator the player bolted on a fan mount of the case (front or top, spanning every fan of that side; seen edge-on like the case fans, `radiatorArt`). The
// fan, or on the loop the pump's impeller, is the `fan` child the live layer spins; the radiator's fan is an `EdgeFan` it drives the same way.
// The bodies are in coolerSinks.ts, the radiator in radiatorFrame.ts and radiatorArt.ts, the tubes in tubes.ts.

export { radiatorArt } from './radiatorArt';
export {
  FIN_PITCH,
  frameOf,
  radiatorCore,
  radiatorFanUs,
  radiatorFit,
  radiatorGrade,
  radiatorPorts,
  radiatorRect,
  TANK,
} from './radiatorFrame';
export type { Frame, RadiatorFit } from './radiatorFrame';
export { STOCK_VANES_R, towerFanRect } from './coolerSinks';
export { tubeRoutes } from './tubes';

/** Where a round cooler's fan sits and how big it is (`visual` is the cooler spec's: `cooler-liquid` the pump, else the stock one; the tower's is `towerFanRect`). */
export function coolerFanAt(visual: string): { x: number; y: number; r: number; blades: number } {
  const [x, y] = sinks.plateCentre();
  return { x, y, ...(visual === 'cooler-liquid' ? sinks.COOLER_FANS.liquid : sinks.COOLER_FANS.stock) };
}

type CoolerKind = 'stock' | 'tower' | 'liquid';

function coolerKind(visual: string): CoolerKind {
  if (visual === 'cooler-liquid') {
    return 'liquid';
  }
  return visual === 'cooler-tower' ? 'tower' : 'stock';
}

const ACCENT = { tower: 'alu', liquid: 'mul', stock: 'mute' } as const;

/** The stock fan: its well on the plate, the blades on the spinning `fan` and the hub that stays still above them. */
function addStockFan({ T, g, accent }: sinks.CoolerSketch, root: Container): devices.Part {
  const { x, y, r, blades } = coolerFanAt('cooler-stock'),
    m = metals(T);
  const fan = new Container();
  fan.position.set(x, y);
  const fg = new Graphics();
  fan.addChild(fg);
  root.addChild(fan);
  disc(g, x, y, sinks.STOCK_BEZEL_R - 24, { fill: T.dot });
  disc(fg, 0, 0, r + 24, { fill: mix(T.dot, '#000000', 0.2) });
  devices.blades(fg, { n: blades, r0: 54, r1: r }, { fill: T.tile, edge: accent, edgeW: 4 });

  // the hub stays still above the spinning blades
  const hub = new Graphics();
  hub.position.set(x, y);
  hub
    .circle(0, 0, 74)
    .fill(rgrad(m.hi, m.lo, { centre: [0.4, 0.35], radius: 0.75 }))
    .stroke({ width: 7, color: accent });
  disc(hub, 0, 0, 22, { fill: accent });
  root.addChild(hub);
  return { root, fan };
}

/** The pump's `fan`: its impeller is inside its head, so there is nothing to draw and it turns unseen. */
function addPumpFan(root: Container): devices.Part {
  const fan = new Container();
  fan.position.set(...sinks.plateCentre());
  fan.addChild(new Graphics());
  root.addChild(fan);
  return { root, fan };
}

/** The cooler on the CPU. `rad` is the radiator the loop's tubes run to (only a liquid cooler uses it; with none the pump's ports are bare). */
export function coolerArt(T: Theme, spec: CoolerSpec, rad: frames.RadiatorFit | null = null): devices.Part {
  const root = new Container(),
    g = new Graphics();
  root.addChild(g);
  const kind = coolerKind(spec.visual),
    sketch: sinks.CoolerSketch = { T, g, accent: T[ACCENT[kind]] };
  sinks.drawPlate(sketch);
  if (kind === 'tower') {
    const edge = new caseProps.EdgeFan(sinks.drawTowerSink(sketch), T);
    root.addChild(edge);
    return { root, fan: edge };
  }
  if (kind === 'liquid') {
    sinks.drawPumpHead(sketch, rad);
    return addPumpFan(root);
  }
  sinks.drawStockSink(sketch);
  return addStockFan(sketch, root);
}

/** A picture of the part for a shop tile: the cooler alone, or for the loop the pump with its tubes and a radiator above it. */
export function coolerKitArt(T: Theme, spec: CoolerSpec): Container {
  const holder = new Container();
  const kit = spec.visual === 'cooler-liquid' ? kitFit() : null;
  if (!kit) {
    holder.addChild(coolerArt(T, spec).root);
    return holder;
  }
  const ra = radiatorArt(T, kit.fit, { grade: 2, count: kit.ids.length });
  holder.addChild(ra.root, ...ra.fans, coolerArt(T, spec, kit.fit).root);
  return holder;
}

/** The side of a fan's picture at its biggest. */
export const FAN_ART_MAX = 1400;

/** A picture of a fan for a shop tile, around the origin: the square frame, its corner screws, the blades and the hub. A bigger fan draws bigger; high-airflow has more blades. */
export function fanKitArt(T: Theme, spec: FanSpec): Container {
  const holder = new Container(),
    g = new Graphics(),
    m = metals(T);
  const side = 500 + (spec.size - 40) * 9,
    h = side / 2,
    r = side * 0.45,
    accent = spec.tier > 0 ? T.st : T.alu;
  box(g, -h, -h, side, side, side * 0.09, { fill: T.sub, stroke: mix(T.line, m.metal, 0.5), lw: 8 });
  disc(g, 0, 0, r, { fill: T.dot, stroke: m.lo, lw: 10 });
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      screw(g, T, { x: sx * h * 0.82, y: sy * h * 0.82, r: side * 0.035 });
    }
  }
  const ring = { n: spec.tier > 0 ? 9 : 7, r0: r * 0.26, r1: r * 0.95 };
  devices.blades(g, ring, { fill: T.tile, edge: accent, edgeW: 4 });
  g.circle(0, 0, r * 0.3)
    .fill(rgrad(m.hi, m.lo, { centre: [0.4, 0.35], radius: 0.75 }))
    .stroke({ width: 6, color: accent });
  holder.addChild(g);
  return holder;
}

/**
 * The radiator the shop and the gallery show: the one the game fits in the current case (on its top, else its front), of this grade, with as
 * many fans as that side holds. Null for a case with no mount for one.
 */
export function kitFit(grade: 1 | 2 | 3 = 2): { fit: frames.RadiatorFit; ids: string[] } | null {
  const span = caseProps.radiatorSpan('top') ?? caseProps.radiatorSpan('front');
  return span ? { fit: frames.radiatorFit(span, sinks.plateCentre()[0], grade), ids: span.ids } : null;
}

/** A picture of a radiator for a shop tile: the slab alone, its fans switched off. */
export function radiatorKitArt(T: Theme, visual: string): Container {
  const holder = new Container(),
    grade = frames.radiatorGrade(visual),
    kit = kitFit(grade);
  if (!kit) {
    return holder;
  }
  const ra = radiatorArt(T, kit.fit, { grade, count: kit.ids.length });
  holder.addChild(ra.root, ...ra.fans);
  return holder;
}
