import { assert, describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import type { StorageCmd } from '../sim/storage';
import type { Theme } from '@/core/render/theme';
import { DiskPlay } from './diskplay';
import { diskPlan } from './diskfloor';

const T: Theme = {
  bg: '#04060f',
  board: '#081628',
  trace: '#1e4270',
  sub: '#0d1636',
  die: '#111b46',
  pin: '#d4af5f',
  tile: '#18245c',
  ink: '#e2eaff',
  mute: '#8a97c2',
  line: '#2a366a',
  dot: '#18214a',
  on: '#08102a',
  alu: '#3be3ff',
  mul: '#a68bff',
  ld: '#ffc247',
  st: '#6dffa6',
  br: '#ff55dc',
  bad: '#ff5a78',
};
const cmd = (o: Partial<StorageCmd> = {}): StorageCmd => ({
  seq: 1,
  op: 'r',
  lba: 100,
  seek: 0,
  xfer: 4,
  queued: 0,
  ...o,
});

type Kind = Parameters<typeof diskPlan>[0];
interface Layers {
  g: Graphics;
  t: Graphics;
  k: Graphics;
}

/** Plays 300 frames of 20 ms: the labels the drive said, and whether the platter and the arm layers were both drawn at once. */
function playFrames(
  { p, kind, plan }: { p: DiskPlay; kind: Kind; plan: ReturnType<typeof diskPlan> },
  { g, t, k }: Layers,
) {
  const labels = new Set<string>();
  let drew = false;
  for (let i = 0; i < 300; i++) {
    p.frame(20, { T, kind, plan }, { liveG: g, trailG: t, packetG: k });
    if (p.label()) {
      labels.add(p.label());
    }
    if (g.context.instructions.length > 0 && k.context.instructions.length > 0) {
      drew = true;
    }
  }
  return { labels, drew };
}

// A hard disk seeks to the track; the SSDs do not.
const KINDS: { kind: Kind; seek: number }[] = [
  { kind: 'hdd', seek: 200 },
  { kind: 'ssd-sata', seek: 0 },
  { kind: 'ssd-nvme', seek: 0 },
];

describe('the drive at work', () => {
  it.each(KINDS)(
    '$kind: nothing is drawn while idle, a command draws and says what it does, then it is idle again',
    ({ kind, seek }) => {
      const plan = diskPlan(kind, { w: 600, h: 340 }, 48),
        p = new DiskPlay(),
        g = new Graphics(),
        t = new Graphics(),
        k = new Graphics();
      p.ingest({ kind, plan }, { cmds: [], totalBlocks: 512, headLba: 0 });
      p.frame(16, { T, kind, plan }, { liveG: g, trailG: t, packetG: k });
      expect(g.context.instructions.length + k.context.instructions.length).toBe(0);
      expect(p.label()).toBe('');
      p.ingest({ kind, plan }, { cmds: [cmd({ seq: 1, seek, lba: 300 })], totalBlocks: 512, headLba: 0 });
      const { labels, drew } = playFrames({ p, kind, plan }, { g, t, k });
      expect(drew).toBe(true);
      expect(labels.size).toBeGreaterThanOrEqual(5);
      expect([...labels][0]).toContain('READ #300');
      expect(p.label()).toBe('');
      expect(p.busy).toBe(false);
    },
  );

  it('the arm of a hard disk is on the new track after a long seek', () => {
    const plan = diskPlan('hdd', { w: 600, h: 340 }, 48),
      drive = { kind: 'hdd' as const, plan },
      p = new DiskPlay(),
      g = new Graphics();
    p.ingest(drive, { cmds: [], totalBlocks: 512, headLba: 0 });
    p.ingest(drive, { cmds: [cmd({ lba: 500, seek: 250, xfer: 70 })], totalBlocks: 512, headLba: 0 });
    expect(p.track).toBe(0);
    for (let i = 0; i < 300; i++) {
      p.frame(20, { T, ...drive }, { liveG: g, trailG: new Graphics(), packetG: new Graphics() });
    }
    assert.exists(plan.platter);
    expect(p.track).toBeGreaterThan(plan.platter.tracks - 2);
  });
});
