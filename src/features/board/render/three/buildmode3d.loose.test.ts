// BuildStage fits any part that fits its socket (`GameOptions.looseFit`) and says what the machine will do (the alert list and the amber line; Undo puts the
// old part back). It plays a job from the Build session's script and makes no game edit of its own. The rules are the session's (sim/buildsession*.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import type { BuildStage } from './buildmode3d';
import { inside, newStage } from './buildmode3d.testkit';
import { setLayoutTier } from '../layout/layout';
import { Game } from '@/worker/game/game';
import { deviceSpec } from '@/features/board/sim/board';
import { BuildSession } from '@/features/board/sim/buildsession';
import { BUILD_PRESETS } from '@/features/board/sim/buildspecs';
import { devNode } from '@/features/board/sim/removal';

function createPost() {
  return {
    render: () => {
      /* no-op */
    },
    refine: () => false,
    meter: () => null,
    metered: () => null,
    setEye: () => {
      /* no-op */
    },
    setReach: () => {
      /* no-op */
    },
    setDark: () => {
      /* no-op */
    },
    setOutlined: () => {
      /* no-op */
    },
    apply: () => {
      /* no-op */
    },
    setSize: () => {
      /* no-op */
    },
    startPrograms: () => [],
  };
}

function createLens3D() {
  return {
    frame: () => {
      /* no-op */
    },
  };
}

const { Post, Lens3D } = vi.hoisted(() => ({ Post: createPost, Lens3D: createLens3D }));

function ResizeObserverStub() {
  return {
    observe: (): void => {
      /* no-op */
    },
    disconnect: (): void => {
      /* no-op */
    },
  };
}

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

vi.mock<Record<string, unknown>>(import('@/core/render/three/init'), async (orig) => {
  const actual = await orig();
  return {
    ...actual,
    createRenderContext: () => ({
      scene: new Scene(),
      camera: new PerspectiveCamera(30, 1, 10, 1e6),
      renderer: {
        domElement: {
          width: 400,
          height: 400,
          addEventListener: () => {
            /* no-op */
          },
          removeEventListener: () => {
            /* no-op */
          },
        },
        setOpaqueSort: () => {
          /* no-op */
        },
        getPixelRatio: () => 1,
        setSize: () => {
          /* no-op */
        },
        properties: { get: () => ({}) },
        compile: () => new Set(),
        getRenderTarget: () => null,
        setRenderTarget: () => {
          /* no-op */
        },
      },
    }),
  };
});
vi.mock<Record<string, unknown>>(import('@/core/render/three/post'), () => ({
  Post,
}));
vi.mock<Record<string, unknown>>(import('./lens3d'), () => ({
  Lens3D,
}));

/** The stage's rebuild without 3D: the real build sets the layout's tiers, which say what kind of case the stage shows. */
function rebuild(this: { snaps: { drop: () => void }; board: { tier: number; caseTier: number } }): void {
  this.snaps.drop();
  setLayoutTier(this.board.tier, Math.max(this.board.tier, this.board.caseTier));
}

/** A stage with the full rig and no 3D, as the stage opens its game (`looseFit`): the machine's drawing is stubbed, the game and the history are the real ones. */
function stage(): BuildStage {
  const s = newStage({
    clientWidth: 400,
    clientHeight: 800,
  });
  const machine = {
    moving: false,
    doorOpen: false,
    frame: () => {
      /* no-op */
    },
    setOpen: () => {
      /* no-op */
    },
    closeDoor: () => {
      /* no-op */
    },
    holdDetail: () => {
      /* no-op */
    },
    lod: () => {
      /* no-op */
    },
    root: new Group(),
    boardRoots: () => [],
    caseRoots: [],
    rig: () => null,
    holdBack: () => {
      /* no-op */
    },
    letRun: () => {
      /* no-op */
    },
    isHeldBack: () => false,
    panelIds: () => [],
    syncPanel: () => {
      /* no-op */
    },
  };
  Object.assign(s, {
    _machine: machine,
    _game: new Game({ seed: 1, sandbox: true, preassembled: true, maxed: true, looseFit: true }),
    rebuild,
    rebuildAll: rebuild,
    playAll: async () => {
      /* no-op */
    },
    door: async () => {
      /* no-op */
    },
  });
  return s;
}

const of = (s: BuildStage, kind: string) => s.board.devices.filter((d) => deviceSpec(d).kind === kind);
const ids = (s: BuildStage): string[] => s.alerts.map((a) => a.id);

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {
    /* no-op */
  });
});

describe('the stage takes a part that fits, and says what the machine will do', () => {
  it('a sound machine has nothing to say', () => {
    expect(ids(stage())).toStrictEqual([]);
  });

  it('a supply too small goes in: the list and the amber line say it trips, and Undo puts the old one back', async () => {
    const s = stage(),
      was = must(of(s, 'psu')[0]).spec;
    await s.fit('psu0');
    expect(must(of(s, 'psu')[0]).spec).toBe('psu0');
    expect(s.alerts[0]).toMatchObject({ id: 'psu-trip', level: 'bad', title: 'Supply trips' });
    expect(s.refusal.peek()?.text).toMatch(
      /^Supply trips: The parts draw \d+ W at full load\. The power supply gives 40 W\./u,
    );
    await s.undo(); // (a swap is two steps: the new supply out, then the old one back)
    await s.undo();
    expect(must(of(s, 'psu')[0]).spec).toBe(was);
    expect(ids(s)).toStrictEqual([]);
  });
});

type Snapshot = BuildStage['snapshot'];

/** What a snapshot shows of the machine: each part as `spec@slot` and each plugged cable. */
const view = (snap: Snapshot): { parts: string[]; cables: string[] } => ({
  parts: snap.devices.map((d) => `${d.spec}@${d.slot}`).toSorted(),
  cables: snap.cables
    .filter((c) => c.connected)
    .map((c): string => c.id)
    .toSorted(),
});

/** What the hand reads of its host: the snapshot its start check sees, and where it reports each plug. */
interface HandHost {
  snapshot: () => Snapshot | null;
  connect?: (id: string, port?: string) => void;
  disconnect?: (id: string) => void;
}
/** The stage's hand: the host it reports each plug to, and the two job moves the test stands in for. */
interface Hand {
  host: HandHost;
  pullOut: (kind: string, speed?: number) => Promise<boolean>;
  plugIn: (kind: string, speed?: number) => Promise<boolean>;
}
interface Seen {
  dir: 'out' | 'in';
  id: string;
  plugged: boolean | undefined;
}
type Calls<R> = Record<string, ((...a: unknown[]) => R) | undefined>;

/** Log every game edit (`edit`) and every move of the job (`move`): the door, an animation, the hand. */
function logEdits(s: BuildStage, log: string[]): void {
  const g = inside<Calls<unknown>>(s.game);
  for (const m of ['install', 'uninstall', 'connectCable', 'disconnectCable', 'purchase', 'connectLan']) {
    const real = g[m];
    if (real !== undefined) {
      g[m] = (...a: unknown[]): unknown => {
        log.push(`edit ${m}`);
        return real.apply(s.game, a);
      };
    }
  }
  const st = inside<Calls<Promise<unknown>>>(s);
  for (const m of ['door', 'playAll']) {
    const real = st[m];
    if (real !== undefined) {
      st[m] = async (...a: unknown[]): Promise<unknown> => {
        log.push(`move ${m}`);
        return real.apply(s, a);
      };
    }
  }
}

/**
 * The hand finishes each plug as a real one does: it calls its host's connect or disconnect. What its start check sees before it moves is kept.
 */
function fakeHand(s: BuildStage, log: string[], seen: Seen[]): void {
  const { hand } = inside<{ hand: Hand }>(s);
  const plugged = (id: string): boolean | undefined => hand.host.snapshot()?.cables.find((c) => c.id === id)?.connected;
  hand.pullOut = async (id) => {
    const was = plugged(id);
    log.push(`move pullOut ${id}`);
    await Promise.resolve();
    seen.push({ dir: 'out', id, plugged: was });
    hand.host.disconnect?.(id);
    return true;
  };
  hand.plugIn = async (id) => {
    const was = plugged(id);
    log.push(`move plugIn ${id}`);
    await Promise.resolve();
    seen.push({ dir: 'in', id, plugged: was });
    hand.host.connect?.(id);
    return true;
  };
}

/** The cooler of the full rig: the loop's hoses, two fan cables, the VRM heat sink and its fan are in its way. */
const coolerNode = (s: BuildStage): string => devNode(of(s, 'cooler')[0]?.id ?? 'none');

/** The edits made after the first move of the job. */
const lateEdits = (log: readonly string[], first: (l: string) => boolean): string[] =>
  log
    .slice(
      Math.max(
        0,
        log.findIndex((l) => first(l)),
      ),
    )
    .filter((l) => l.startsWith('edit'));

describe('the stage plays a removal from the Build session script (ticket #109)', () => {
  it('ends on the machine the session ends on, and is not busy after', async () => {
    const s = stage(),
      node = coolerNode(s);
    await s.remove(node);
    const ref = new BuildSession(new Game({ seed: 1, sandbox: true, preassembled: true, maxed: true, looseFit: true }));
    ref.remove(node);
    expect(view(s.snapshot)).toStrictEqual(view(ref.snapshot()));
    expect(s.status.peek().busy).toBe(false);
  });

  it('every game edit comes before the first move: nothing moves and then gets refused', async () => {
    const s = stage(),
      log: string[] = [];
    logEdits(s, log);
    fakeHand(s, log, []);
    await s.remove(coolerNode(s));
    expect(log.some((l) => l.startsWith('move'))).toBe(true);
    expect(lateEdits(log, (l) => l.startsWith('move'))).toStrictEqual([]);
  });

  it('the hand pulls and pushes the plugs of the job and makes no game edit', async () => {
    const s = stage(),
      log: string[] = [],
      seen: Seen[] = [];
    logEdits(s, log);
    fakeHand(s, log, seen);
    await s.remove(coolerNode(s));
    expect(seen.some((x) => x.dir === 'out')).toBe(true);
    expect(lateEdits(log, (l) => /^move (?:pullOut|plugIn)/u.test(l))).toStrictEqual([]);
  });

  it.each([
    ['case', 'caseTier'],
    ['board', 'tier'],
  ] as const)(
    'a new %s on a built machine: every game edit comes before the first move (ticket #113)',
    async (kind, field) => {
      const s = stage(),
        log: string[] = [];
      await s.buildPreset(must(BUILD_PRESETS[0]));
      const tier = s.board[field] + 1;
      logEdits(s, log);
      fakeHand(s, log, []);
      await s.fit(`${kind}${tier}`);
      expect(s.refusal.peek()).toBeNull();
      expect(log.some((l) => l.startsWith('edit'))).toBe(true);
      expect(log.some((l) => l.startsWith('move'))).toBe(true);
      expect(lateEdits(log, (l) => l.startsWith('move'))).toStrictEqual([]);
    },
  );

  it("the hand's start check reads the step's snapshot before the step, not the live game", async () => {
    const s = stage(),
      seen: Seen[] = [];
    fakeHand(s, [], seen);
    await s.remove(coolerNode(s));
    expect(seen.length).toBeGreaterThan(0);
    // a plug the hand pulls was in before its step, one it pushes was out (the live game already holds the end of the job)
    expect(seen.map((x) => `${x.dir} ${x.id} ${String(x.plugged)}`)).toStrictEqual(
      seen.map((x) => `${x.dir} ${x.id} ${String(x.dir === 'out')}`),
    );
  });
});

/** Hold the job at its next opening of the side panel: `reached` resolves when it gets there, `release` lets it go on. */
function holdAtDoor(s: BuildStage): { reached: Promise<void>; release: () => void } {
  const arrived = Promise.withResolvers<boolean>(),
    gate = Promise.withResolvers<boolean>();
  const st = inside<{ door: () => Promise<void> }>(s);
  st.door = async (): Promise<void> => {
    arrived.resolve(true);
    await gate.promise;
  };
  const reach = async (): Promise<void> => {
      await arrived.promise;
    },
    release = (): void => {
      gate.resolve(true);
    };
  return { reached: reach(), release };
}

// (`Array.from`: the list can be a `structuredClone` of the state, from another realm)
const partsOf = (list: readonly { spec: string; slot: string }[]): string[] =>
  Array.from(list, (d) => `${d.spec}@${d.slot}`).toSorted();
const shownParts = (s: BuildStage): string[] => partsOf(s.board.devices);
const gameParts = (s: BuildStage): string[] => partsOf(s.game.board.devices);

const ramNode = (s: BuildStage): string => devNode(of(s, 'ram')[0]?.id ?? 'none');

describe('the stage plays Undo and Redo from the Build session script (ticket #111)', () => {
  it('Undo of a removal: the stage shows the machine before the step while the game already holds its end', async () => {
    const s = stage(),
      full = shownParts(s);
    await s.remove(ramNode(s));
    const without = shownParts(s);
    const hold = holdAtDoor(s),
      job = s.undo();
    await hold.reached;
    expect(s.status.peek().busy).toBe(true);
    expect(gameParts(s)).toStrictEqual(full);
    expect(shownParts(s)).toStrictEqual(without);
    hold.release();
    await job;
    expect(shownParts(s)).toStrictEqual(full);
    expect(s.status.peek().busy).toBe(false);
  });

  it('Redo of a removal: the same', async () => {
    const s = stage(),
      full = shownParts(s);
    await s.remove(ramNode(s));
    const without = shownParts(s);
    await s.undo();
    const hold = holdAtDoor(s),
      job = s.redo();
    await hold.reached;
    expect(gameParts(s)).toStrictEqual(without);
    expect(shownParts(s)).toStrictEqual(full);
    hold.release();
    await job;
    expect(shownParts(s)).toStrictEqual(without);
    expect([s.canUndo, s.canRedo]).toStrictEqual([true, false]);
  });

  it('Undo of a swap puts the machine before on the stage, and Redo the new one', async () => {
    const s = stage(),
      { game: first } = s;
    await s.clear();
    const { game: second } = s;
    await s.undo();
    expect(s.game).toBe(first);
    expect(s.shown.peek()).toBe('machine');
    expect(s.status.peek().log).toStrictEqual(['Went back to the machine before']);
    await s.redo();
    expect(s.game).toBe(second);
    expect(s.shown.peek()).toBe('nothing');
    expect(s.status.peek().log).toStrictEqual(['Went forward again']);
  });

  it('while a job plays, Undo and Redo are ignored: the game and the history stay, and work again after it', async () => {
    const s = stage(),
      full = shownParts(s);
    await s.reset();
    await s.clear();
    await s.undo(); // (one step to undo, one to redo)
    const { game, swaps } = s,
      hold = holdAtDoor(s),
      job = s.remove(ramNode(s));
    await hold.reached;
    const during = gameParts(s),
      could = [s.canUndo, s.canRedo];
    await s.undo();
    await s.redo();
    expect(s.game).toBe(game);
    expect(gameParts(s)).toStrictEqual(during);
    expect([s.canUndo, s.canRedo]).toStrictEqual(could);
    expect(s.swaps).toBe(swaps);
    hold.release();
    await job;
    await s.undo();
    expect(shownParts(s)).toStrictEqual(full);
  });

  it('a second Undo while an Undo plays is ignored', async () => {
    const s = stage(),
      { game: first } = s;
    await s.reset();
    const { game: second } = s;
    await s.remove(ramNode(s));
    const hold = holdAtDoor(s),
      job = s.undo();
    await hold.reached;
    await s.undo();
    expect(s.game).toBe(second);
    hold.release();
    await job;
    expect(s.game).toBe(second);
    await s.undo();
    expect(s.game).toBe(first);
  });
});
