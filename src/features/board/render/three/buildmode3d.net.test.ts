// The stage takes the network from the shelf (`BuildStage.fit` of an OS, a router or an internet plan): the shelf, the drop, the snapshot, the build log and
// the hint line. The rules are the session's (sim/buildsession.edits.test.ts, sim/buildnet.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Scene } from 'three';
import { binParts } from './buildmode3d';
import { inside, newStage } from './buildmode3d.testkit';
import { setLayoutTier } from '../layout/layout';
import { Game } from '@/worker/game/game';

/** The stage these tests drive (its type, without a second import of the module). */
type BuildStage = ReturnType<typeof newStage>;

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

/** Returns `value` when it is present, otherwise `fallback`. */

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

/** The camera's preset views and goal, which the stage keeps to itself. */
interface Camera {
  preset: (name: string) => void;
  resetView: () => void;
  goal: { x: number; y: number; height: number; yaw: number };
}

/** A stage with the full rig and no 3D (the best OS, router and plan are in): the machine's drawing is stubbed, the game and the history are the real ones. */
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

/** What stands: the OS, the router and the plan, by id. */
const net = (s: BuildStage) => ({
  os: s.snapshot.os?.spec ?? null,
  router: s.snapshot.net.router?.id ?? null,
  isp: s.snapshot.net.isp?.id ?? null,
});

describe('the shelf lists the network', () => {
  it('has every OS for sale, every router and every internet plan, each with its kind and tier', () => {
    const bin = binParts();
    const ids = (k: string): string[] => bin.filter((p) => p.kind === k).map((p) => p.id);
    expect(ids('router')).toStrictEqual(['router1', 'router2', 'router3', 'router4']);
    expect(ids('isp')).toStrictEqual(['isp1', 'isp2', 'isp3', 'isp4', 'isp5']);
    expect(ids('os').length).toBeGreaterThanOrEqual(3);
    expect(ids('os')[0]).toBe('os1');
    expect(bin.find((p) => p.id === 'router2')).toMatchObject({ name: 'Gigabit router', tier: 2 });
  });
});

describe('the stage fits the network', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {
      /* no-op */
    });
  });

  it('takes any of them anywhere on the stage: a drop answers with the item itself', () => {
    const s = stage();
    for (const id of ['os1', 'router3', 'isp2']) {
      expect(s.dropTarget(id)).toBe(id);
    }
  });

  it('shows the router that came in, and says so in the build log', async () => {
    const s = stage();
    expect(net(s).router).toBe('router4');
    await s.fit('router1');
    expect(net(s).router).toBe('router1');
    expect(s.refusal.peek()).toBeNull();
    expect(s.snapshot.net.router).toMatchObject({ name: 'Home router', mbps: 100 });
    // (the build log says what went in, as words)
    expect(s.status.peek().log.at(-1)).toBe('Fit Home router');
  });

  it('says on the hint line that an item is already in place', async () => {
    const s = stage();
    await s.fit('router4');
    expect(s.refusal.peek()?.text).toMatch(/already in place/u);
    expect(s.canUndo).toBe(false);
  });
});

describe('the Wall camera preset', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {
      /* no-op */
    });
  });

  it("frames the wall's plates and router, not the whole machine: nearer, higher, to the west, nearly head on", () => {
    const s = inside<Camera>(stage());
    s.resetView();
    const whole = { ...s.goal };
    s.preset('wall');
    expect(s.goal.height).toBeLessThan(whole.height);
    expect(s.goal.y).toBeGreaterThan(whole.y);
    expect(s.goal.x).toBeLessThan(whole.x);
    expect(Math.abs(s.goal.yaw)).toBeLessThan(0.3);
    // (the other presets take the whole machine in as they did)
    s.preset('side');
    expect(s.goal.height).toBeCloseTo(whole.height, 3);
  });
});
