import * as pixi from 'pixi.js';
import type { Theme } from '@/core/render/theme';
import { EdgeFan } from '../../../room/render/desk/props/case';
import { FanMotor, fanBank } from '@/core/render/fanmotor';
import { gpuCover } from '@/core/render/accelart';
import * as gpulayout from '../gpulayout';
import * as gpuplayer from '../plan/gpuplayer';
import { GpuLensView } from '../gpulensview';
import { buildDie, buildTexts, memPartsOf } from './die';
import type { CardView, GpuCardScene } from './state';

/** What a card holds of the replay before the first snapshot. */
const freshState = () => ({
  cellTexts: new Map(),
  packets: [],
  trails: new Map(),
  flights: [],
  glow: new Map(),
  sent: new Map(),
  born: new Map(),
  animating: false,
  player: new gpuplayer.GpuPlayer(),
  tick: { step: null, index: -1, length: 0, progress: 0, round: 0, playing: false, cycle: 0, sms: [], warps: [] },
  snap: undefined,
  fan: 0,
  spin: false,
  sig: '',
});

/** The display tree and state of one card. `bare`: only what moves is drawn (see `GpuView`). */
export function buildCard(T: Theme, c: GpuCardScene, bare: boolean): CardView {
  const plan = gpulayout.gpuPlan(c.visual),
    root = new pixi.Container();
  root.position.set(c.origin.x, c.origin.y);
  const { art, ...layers } = buildDie(T, plan);
  const texts = buildTexts(T, plan);
  layers.inner.addChild(texts.linkText, texts.ctrText, texts.memText);

  const cover = gpuCover(new pixi.Graphics(), T, plan);
  const fans = plan.fans.map((f) => ({ fan: new EdgeFan(f, T), motor: new FanMotor(fanBank.get(`gpu:${c.slot}`)) })); // the case fans' edge-on look, blades sliding along the module
  const lens = new GpuLensView();
  root.addChild(layers.inner, cover, ...fans.map((f) => f.fan), lens.root);
  if (bare) {
    for (const n of [art, layers.names, layers.subs, cover, ...fans.map((f) => f.fan)]) {
      n.renderable = false;
    }
  }
  return {
    ...freshState(),
    ...layers,
    ...texts,
    slot: c.slot,
    plan,
    root,
    cover,
    fans,
    lens,
    memParts: memPartsOf(plan),
  };
}
