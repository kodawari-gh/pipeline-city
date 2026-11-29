// The airflow lens's lanes of the case: one per fan that turns (or should). A dead fan keeps its lane, in red.
import { roundedPath } from '@/features/board/render/wiring/routes';
import type * as layout from '@/features/board/render/layout/layout';
import { mid } from './airMath';
import type { AirIn, AirLane, AirMount, AirMountState, AirState, Pt } from './airTypes';

/** What the lanes share: the glass, the rear wall and whether the machine runs. */
export interface LaneCtx {
  glass: layout.Rect;
  rearX: number;
  rearY: number;
  exit: Pt;
  running: boolean;
}

export function laneCtx(i: AirIn, running: boolean): LaneCtx {
  const [, rearY] = mid(i.rear);
  return {
    glass: i.glass,
    rearX: i.rear.x + i.rear.w,
    rearY,
    exit: [i.rear.x - 700, rearY],
    running,
  };
}

const inX = (gl: layout.Rect): number => gl.x + gl.w * 0.12;

const PATHS: Record<AirMount['side'], (c: LaneCtx, rect: layout.Rect) => Pt[]> = {
  front: (c, rect) => {
    const [, cy] = mid(rect),
      gl = c.glass;
    return roundedPath(
      [
        [rect.x + rect.w + 800, cy],
        [rect.x - 100, cy],
        [gl.x + gl.w * 0.45, cy],
        [gl.x + gl.w * 0.2, cy * 0.5 + c.rearY * 0.5],
        [inX(gl) + 500, c.rearY],
        [c.rearX + 80, c.rearY],
        c.exit,
      ],
      450,
      60,
    );
  },
  top: (c, rect) => {
    const [cx] = mid(rect),
      gl = c.glass,
      boardY = gl.y + gl.h * 0.5;
    return roundedPath(
      [
        [Math.max(gl.x + 400, Math.min(cx, gl.x + gl.w - 400)), boardY + gl.h * 0.18],
        [cx, boardY - gl.h * 0.1],
        [cx, rect.y + rect.h + 100],
        [cx, rect.y - 800],
      ],
      500,
      60,
    );
  },
  rear: (c) => roundedPath([[inX(c.glass) + 1400, c.rearY], [c.rearX + 80, c.rearY], c.exit], 400, 60),
};

function stateOf(on: boolean, running: boolean): AirState {
  if (!on) {
    return 'dead';
  }
  return running ? 'on' : 'idle';
}

interface Fan extends AirMount {
  on: boolean;
  strength: number;
  fanIds: string[];
}

function laneFor(c: LaneCtx, f: Fan): AirLane {
  const intake = f.side === 'front';
  const [cx, cy] = mid(f.rect);
  // an intake's air enters just inside its fan; an exhaust draws from the fan's middle
  return {
    id: f.id,
    pts: PATHS[f.side](c, f.rect),
    intake,
    kind: intake ? 'in' : 'out',
    port: intake ? [f.rect.x, cy] : [cx, cy],
    span: f.rect,
    state: stateOf(f.on, c.running),
    strength: f.on ? f.strength : 0,
    fanIds: f.fanIds,
    picks: [],
  };
}

/** The case's fans, its rear grille and its radiator: their lanes, and the mounts the lens draws. */
export function caseLanes(i: AirIn, c: LaneCtx): { lanes: AirLane[]; mounts: AirMountState[] } {
  const lanes: AirLane[] = [],
    mounts: AirMountState[] = [];
  const cable = (id: string): boolean => i.s.cables.find((x) => x.id === id)?.connected ?? true;
  const hub = cable('sysfan');
  /** Is a fan fitted on this mount? A case only offers the mounts. */
  const fitted = (id: string): boolean => i.s.devices.some((d) => d.kind === 'fan' && d.slot === id);
  const radIds = new Set(i.radiator?.ids);
  for (const m of i.mounts) {
    if (radIds.has(m.id) || !fitted(m.id)) {
      continue;
    }
    const on = hub && cable(`fan:${m.id}`),
      fanIds = [`case:${m.id}`];
    lanes.push(laneFor(c, { ...m, on, strength: 1, fanIds }));
    mounts.push({ id: m.id, rect: m.rect, state: stateOf(on, c.running), fanIds: [`case:${m.id}`] });
  }
  if (!i.rearFitted || !fitted('rear')) {
    // a grille only: air leaves it by pressure, weakly
    lanes.push(laneFor(c, { id: 'rear', side: 'rear', rect: i.rear, on: true, strength: 0.3, fanIds: [] }));
  }
  const r = i.radiator;
  if (r && r.ids.length > 0) {
    const share = hub ? r.ids.filter((id) => fitted(id) && cable(`fan:${id}`)).length / r.ids.length : 0,
      fanIds = r.ids.map((id) => `radiator:${id}`),
      id = `rad-${r.side}`;
    const on = share > 0;
    lanes.push(laneFor(c, { id, side: r.side, rect: r.rect, on, strength: 0.4 + 0.6 * share, fanIds }));
    mounts.push({ id, rect: r.rect, state: stateOf(on, c.running), fanIds });
  }
  return { lanes, mounts };
}
