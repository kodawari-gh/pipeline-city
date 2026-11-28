/* oxlint-disable import/max-dependencies -- one thumbnail per kind of part: it imports every part's art */
/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import * as pixi from 'pixi.js';
import * as specs from '../sim/specs';
import { getIspSpec, getRouterSpec } from '../../network/sim/specs';
import { buildBoard } from './boardArt';
import { cpuArt, ramArt, sinkFanRect } from './devices';
import { monitorArt } from './monitorArt';
import { psuBoxArt } from './psuBoxArt';
import { vrmSinkArt } from './sinkArt';
import { coolerKitArt, FAN_ART_MAX, fanKitArt, radiatorKitArt } from './cooler';
import { driveKindOf } from '../../storage/render/drives';
import { driveArt } from '../../storage/render/drivecasing';
import { drawDriveLive } from '../../storage/render/drivelive';
import { exteriorArt, exteriorFrame } from '../../room/render/shell/exterior';
import { LAYOUT_CASE, LAYOUT_TIER, setLayoutTier, BD, RAM_SINK, VRM_SINK } from './layout/layout';
import { nicArt, routerArt, wallArt } from '../../network/render/net';
import { cardArt, tpmHeader } from '@/core/render/accelart';
import { tpmArt } from '../../tpm/render/moduleArt';
import type { Theme } from '@/core/render/theme';
import { must } from '@/core/render/must';

// The drawing behind `thumbs.ts`: one part's art, framed on a studio backdrop and rendered to a small canvas. It runs in the thumbnail
// worker (`thumbs.worker.ts`), and on the main thread only when that worker cannot start. It reads no DOM: the theme comes in.

/** The aspect every picture is fitted to (the UI's art box is 120 x 84). */
const ASPECT = 120 / 84;
/** Longest side of the rendered image, in pixels (a tile shows it at about 100 to 160 CSS px on a 2x screen). */
const PX = 360;

/** The ids a picture is made for job by job: the key the result is cached under, and the theme it is drawn in. */
export interface ThumbJob {
  key: string;
  id: string;
  theme: Theme;
  epoch: number;
}
/** A worker's answer: the PNG of a job (null: no picture for it), or `dead` when the worker has no renderer. */
export type ThumbReply = { key: string; epoch: number; png: Blob | null } | { dead: true };

/** Fit a frame to the picture's aspect with a margin, around the bounds of what was drawn. */
function frameOf(b: { x: number; y: number; width: number; height: number }) {
  const m = 0.07;
  let w = b.width * (1 + 2 * m),
    h = b.height * (1 + 2 * m);
  if (w / h < ASPECT) {
    w = h * ASPECT;
  } else {
    h = w / ASPECT;
  }
  const cx = b.x + b.width / 2,
    cy = b.y + b.height / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

function render(
  r: pixi.Renderer,
  art: pixi.Container,
  frame?: { x: number; y: number; w: number; h: number },
): pixi.ICanvas {
  // wrapped first: the art may carry its own position, scale and pivot, which only a parent's local bounds include
  const stage = new pixi.Container();
  stage.addChild(art);
  const f = frame ?? frameOf(stage.getLocalBounds());
  // a soft studio backdrop, so a dark part on a dark tile still reads
  const back = new pixi.Graphics();
  back.roundRect(f.x, f.y, f.w, f.h, f.h * 0.07).fill({ color: '#1d2650', alpha: 0.55 });
  back.roundRect(f.x, f.y + f.h * 0.62, f.w, f.h * 0.38, f.h * 0.07).fill({ color: '#000000', alpha: 0.12 });
  stage.addChildAt(back, 0);
  const scale = PX / Math.max(f.w, f.h * ASPECT);
  const canvas = r.extract.canvas({
    target: stage,
    frame: new pixi.Rectangle(f.x, f.y, f.w, f.h),
    resolution: scale,
    antialias: true,
    clearColor: [0, 0, 0, 0],
  });
  stage.destroy({ children: true });
  return canvas;
}

type Spec = NonNullable<ReturnType<typeof specs.getSpec>>;

type BoardPartKind = 'vrm-sink' | 'ram-sink' | 'nic' | 'gpu' | 'npu' | 'tpm' | 'storage';

/** The art of a part that has one picture of its own, or of a part that sits on the board. */
function partArt(T: Theme, spec: Spec): pixi.Container[] {
  switch (spec.kind) {
    case 'cpu': {
      return [cpuArt(T, spec).root];
    }
    case 'ram': {
      // a stick lies on its side: that is how it is pictured, and it fits the tile (its width drawn 3.3 times over, so the picture has a real
      // stick's proportion, 133 by 31 mm, and not the board's narrow footprint)
      const p = ramArt(T, spec);
      p.root.scale.set(3.3, 1);
      p.root.rotation = -Math.PI / 2;
      return [p.root];
    }
    case 'cooler': {
      return [coolerKitArt(T, spec)];
    }
    case 'radiator': {
      return [radiatorKitArt(T, spec.visual)];
    }
    case 'fan': {
      return [fanKitArt(T, spec)];
    }
    case 'psu': {
      return [psuBoxArt(T, spec)];
    }
    case 'display': {
      return [monitorArt(T, true, spec.visual === 'monitor-gfx').root];
    }
    case 'vrm-sink':
    case 'ram-sink':
    case 'nic':
    case 'gpu':
    case 'npu':
    case 'tpm':
    case 'storage': {
      return boardPartArt(T, spec);
    }
    default: {
      return [];
    }
  }
}

function boardPartArt(T: Theme, spec: Extract<Spec, { kind: BoardPartKind }>): pixi.Container[] {
  switch (spec.kind) {
    case 'vrm-sink':
    case 'ram-sink': {
      // the sink as the board has it, bare as the gallery shows it (a fan is a part of its own): the fins, the heat pipe, the fan's housing
      const r = spec.kind === 'ram-sink' ? RAM_SINK : VRM_SINK;
      return [vrmSinkArt(T, spec.visual, { rect: r, fanRect: sinkFanRect(spec.kind) }).root];
    }
    case 'nic': {
      return [nicArt(T, spec.visual, 0)];
    }
    case 'gpu':
    case 'npu': {
      return [cardArt(T, spec.visual, { slot: 0 })];
    }
    case 'tpm': {
      const h = tpmHeader(3);
      return h ? [tpmArt(T, spec.visual, h)] : [];
    }
    case 'storage': {
      const kind = driveKindOf(spec.visual),
        slot = kind === 'ssd-nvme' ? 'm20' : 'sata0';
      const drive = driveArt(T, { kind, slot, capLabel: `${Math.round(spec.capacityBytes / 1024)}K` });
      const live = new pixi.Graphics();
      drawDriveLive(live, T, { kind, slot, state: { spin: 0.4, head: 0.35, led: 0, burnt: false } });
      return [drive, live];
    }
    default: {
      return [];
    }
  }
}

function boardThumb(r: pixi.Renderer, tier: number, T: Theme): pixi.ICanvas | null {
  if (!specs.BOARD_TIERS[tier]) {
    return null;
  }
  setLayoutTier(tier, tier);
  const a = buildBoard(T, tier, { far: true });
  a.labels.visible = false;
  return render(r, a.root, frameOf({ x: BD.x, y: BD.y, width: BD.w, height: BD.h }));
}

function caseThumb(r: pixi.Renderer, tier: number, T: Theme): pixi.ICanvas | null {
  if (!specs.CASE_TIERS[tier]) {
    return null;
  }
  setLayoutTier(tier, tier);
  const art = exteriorArt(T, { nSata: 2, drives: [], features: must(specs.BOARD_TIERS[tier], 'board tier').features });
  const f = exteriorFrame();
  return render(r, art, frameOf({ x: f.x, y: f.y, width: f.w, height: f.h }));
}

function partThumb(r: pixi.Renderer, id: string, T: Theme): pixi.ICanvas | null {
  const spec = specs.getSpec(id);
  if (!spec) {
    return null;
  }
  setLayoutTier(3, 3);
  const holder = new pixi.Container();
  for (const a of partArt(T, spec)) {
    holder.addChild(a);
  }
  // one frame for every size, so a 40 mm fan reads small next to a 140 mm one
  const fanFrame =
    spec.kind === 'fan'
      ? frameOf({ x: -FAN_ART_MAX / 2, y: -FAN_ART_MAX / 2, width: FAN_ART_MAX, height: FAN_ART_MAX })
      : undefined;
  return render(r, holder, fanFrame);
}

function idThumb(r: pixi.Renderer, id: string, T: Theme): pixi.ICanvas | null {
  const bm = /^board(?<tier>\d+)$/u.exec(id),
    cm = /^case(?<tier>\d+)$/u.exec(id);
  if (bm) {
    return boardThumb(r, Number(bm[1]), T);
  }
  if (cm) {
    return caseThumb(r, Number(cm[1]), T);
  }
  const router = getRouterSpec(id);
  if (router) {
    return render(r, routerArt(T, router.visual, router.name));
  }
  const isp = getIspSpec(id);
  if (isp) {
    setLayoutTier(2, 2);
    return render(r, wallArt(T, { id: isp.id, name: isp.name, downMbps: isp.downMbps }));
  }
  return partThumb(r, id, T);
}

/** Draw the picture of one id, or null when it has none. The art reads the live layout, so the layout is pointed at a tier that has the
 *  part, then put back. */
export function drawThumb(r: pixi.Renderer, id: string, T: Theme): pixi.ICanvas | null {
  const prev = [LAYOUT_TIER, LAYOUT_CASE] as const;
  try {
    return idThumb(r, id, T);
  } finally {
    setLayoutTier(prev[0], prev[1]);
  }
}
