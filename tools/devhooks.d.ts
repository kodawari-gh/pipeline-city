// The game's dev hooks as the tools under tools/ read them in the page (`page.evaluate`): the members they use, typed from the game's own
// classes. The hooks exist on the dev server only (`import.meta.env.DEV`); a tool waits for one before it reads it.
// No `import` or `export` here: the file stays a script, so its globals come before the `declare global` ones in src (which are `unknown`).

/** `window.__board` (`board3d.ts`): the 3D board's parts. */
interface BoardHook {
  parts: () => {
    room: import('@/features/room/render/three/room3d').Room3D | null;
    machine: import('@/features/board/render/three/machine3d').Machine3D | null;
  };
  flyToRoom?: () => void;
  flyToBoard: () => void;
  flyToCpu: () => void;
  /** Where a part shows on the screen, by its pick id. */
  screenOf: (id: string) => { x: number; y: number } | null;
  camera: { set: (v: { x: number; y: number; z: number }) => void };
  /** A close look: a layout point (x, y) at depth z, turned by `yaw`, from `pitch` above, `height` world units tall. */
  lookAt: (at: { x: number; y: number; z: number; yaw: number; pitch: number; height: number }) => void;
  renderer: { domElement: HTMLElement; getContext: () => WebGL2RenderingContext };
  /** True once the 3D world is up. */
  three: boolean;
  view: () => import('@/core/render/three/camera').OrbitView;
  /** Where the camera flies to. */
  goal: () => import('@/core/render/three/camera').OrbitView;
  /** Shows this view at once, with no room clamp. */
  jumpRaw: (v: import('@/core/render/three/camera').OrbitView) => void;
  /** Frames a device (its spec id, kind or slot). Null: no such device. */
  frameSpec: (key: string, framing?: Framing) => import('@/core/render/three/camera').OrbitView | null;
  /** Frames the object with this hover id. Null: no such object. */
  frameId: (id: string, framing?: Framing) => import('@/core/render/three/camera').OrbitView | null;
  /** Every hover id of the scene, sorted. */
  ids: () => string[];
}

/** How the hook frames an object: the camera's angles, and the part of the view's height its largest side fills. */
interface Framing {
  yaw?: number;
  pitch?: number;
  fill?: number;
}

/** `window.__build` (`buildstage.ts`): the open "Build my PC" stage. */
interface BuildHook {
  board: import('@/features/board/sim/board').Board;
  game: import('@/worker/game/game').Game;
  shown: { value: import('@/features/board/sim/buildspecs').Shown };
  status: import('@preact/signals').Signal<import('@/features/board/render/three/buildstage/types').BuildStatus>;
  speed: { value: number };
  /** The running step's animation; null between two steps. */
  anim: object | null;
  /** The drawn object of a part (`dev:<id>`). Null: not drawn. */
  objectOf: (node: string) => import('three').Object3D | null;
  /** Frames a part (`dev:<id>`). False: the case has no such part. */
  focus: (node: string, at?: Framing) => boolean;
  select: (id: string | null) => void;
  buildPreset: (p: import('@/features/board/sim/buildspecs').BuildPreset) => Promise<void>;
  reset: () => Promise<void>;
  capture: (w: number, h: number, as?: { type?: string; quality?: number }) => Promise<string | null>;
  cost: { builds: number; buildMs: number; skipped: number; patches: number; patchMs: number };
  ctx: import('@/core/render/three/init').RenderContext;
  snapshot: import('@/worker/game/types').Snapshot;
  remove: (node: string) => Promise<void>;
  fit: (item: string, drop?: string) => Promise<void>;
  /** The removal path of a part: the parts that come out, in order (`job.ts`). */
  plan: (node: string) => string[];
  /** The refusal or warning the stage showed last. */
  refusal: import('@/features/board/render/three/buildstage/notes').StageNotes['refusal'];
  /** The stage's cached snapshots: `drop` forgets them. */
  snaps: { drop: () => void };
  openInside: (open: boolean) => void;
  /** Takes every part out. */
  clear: () => Promise<void>;
  /** Runs a change on the stage's game, then redraws what it changed (`gamelink.ts`). */
  edit: <T>(change: (g: import('@/worker/game/game').Game) => T) => T;
  /** The drawn machine (`gamelink.ts`). */
  machine: import('@/features/board/render/three/machine3d').Machine3D;
  /** Draws the whole machine again from the game (`rebuild.ts`). */
  rebuildAll: () => void;
  /** Takes the last change of the build back (`history.ts`). */
  undo: () => Promise<void>;
  /** Forgets the stage's last refusal (`notes.ts`). */
  clearRefusal: () => void;
}

/**
 * `animcheck-page.mjs` and `animcheck-poses.mjs` set these in the page: the stage and its waits, a watch of a job's steps, a look at
 * every part, and the words for what differs between two looks.
 */
declare var __anim: import('./animcheck-page.mjs').Waits;
declare var __animWatch: () => import('./animcheck-page.mjs').Watch;
declare var __animPoses: () => import('./animcheck-poses.mjs').Poses;
declare var __animDiff: (
  a: import('./animcheck-poses.mjs').Poses,
  b: import('./animcheck-poses.mjs').Poses,
) => string[];

/** `bench-costs-page.mjs` sets these before the page's code runs: a draw into a canvas on the page since the last frame, and the frame record. */
declare var __costHit: boolean | undefined;
declare var __cost: { start: () => void; stop: () => { all: number[]; drawn: number[] } } | undefined;
/** A bench tool's timer in the page: it moves the pointer, so the game does not go idle. */
declare var __bmPoke: ReturnType<typeof setInterval> | undefined;

/** `window.__air` (`air/view.ts`): the airflow lens, once the page has made it. */
declare var __air: import('@/features/board/render/three/air/view').AirView3D | undefined;

/** `window.__power` (`power/view.ts`): the power lens, once the page has made it. */
declare var __power: import('@/features/board/render/three/power/view').PowerView3D | undefined;

/** Chrome's own JS heap numbers (not in the DOM types). */
interface Performance {
  memory?: { usedJSHeapSize: number };
}

// (`var`: a global's own declaration form, so `globalThis.__board` has the type)
declare var __board: BoardHook | undefined;
declare var __build: BuildHook | undefined;
/** `npm run jobsheet` exposes this to the page: reports a step's name and time. */
declare var __step: ((step: string, at: number) => Promise<void>) | undefined;
/** `buildstills.mjs` sets this in the page: plays one start on the stage and takes its picture. */
declare var __start: (key: string) => Promise<{ data: string | null; recipe: string }>;
/** `stills.mjs` sets this in the page: draws one part's still (a WebP data URL). */
declare var __still: (shot: { id: string; w: number; h: number; quality: number }) => Promise<string | null>;
/** `npm run bench:swap` sets these in the page: its swaps, the longest gap between two frames of a step, and the RAM stick it took out. */
declare var __swaps: Map<string, () => Promise<void>>;
declare var __gap: { max: number; last: number; on: boolean };
declare var __ram: import('@/worker/game/types').DeviceSnap;
/** `leak3d.mjs` sets this before the page's code runs: the live WebGL2 objects of each kind. */
declare var __live: Record<string, Set<unknown>>;

/** What `tools/audio-check.mjs` records in the page, from before the game's scripts run. */
interface AudioRecord {
  contexts: AudioContext[];
  starts: { at: number; buffer: number }[];
  decodes: { url: string; length: number; rate: number }[];
  /** The highest sample the output tap saw, and the render blocks it saw. */
  peak: number;
  blocks: number;
}
declare var __audio: AudioRecord;
/** `tools/audio-check.mjs` makes it empty before the game runs; `engine.ts` fills it with its voice and stem counts. */
declare var __audioProbe: { voices?: () => number; stemKeys?: () => number };

/** What the probe of `bench-boot-probe.mjs` saw of one boot. */
interface BootProbe {
  marks: NonNullable<import('./bench-boot-visit.mjs').Capture['marks']>;
  stages: [number, string][];
  long: [number, number][];
  slow: [number, number][];
  /** Each `linkProgram`: its time and the source of its fragment shader. */
  sources: [number, string][];
  collect?: () => import('./bench-boot-visit.mjs').Capture;
}
/** `bench-boot-probe.mjs` sets this before the page's code runs. */
declare var __boot: BootProbe | undefined;
/** `npm run bench:boot` holds this context on a profile's first page. */
declare var __gl: WebGL2RenderingContext | null;
