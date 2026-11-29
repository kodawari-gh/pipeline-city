// The machines Build my PC starts from, as games: Empty (nothing on the stage), the ready-made machines (`BUILD_PRESETS`), the full rig and a saved layout.
// The stage plays them at once (`BuildStage.clear`, `buildPreset`, `reset`, `loadLayout`). The same builds give the baked pictures of the Start list
// (`tools/buildstills.mjs`) and the test that says when one is stale (`buildstills.test.ts`: `recipeOf` hashes what a build holds).
import type { Game } from '@/worker/game/game';
import { deviceSpec, freeSlots, pcieLeadsNeeded } from './board';
import { cableNeeded, cablesOf, cableBlocked } from './cables';
import type * as cableListTypes from './cableList';
import { requireDefined } from './requireDefined';
import { heatAlerts } from './buildalerts';
import { fullDrawW, vrmRatioOf } from './compat';
import { BOARD_TIERS, CASE_TIERS, getSpec, specsOfKind } from './specs';
import type * as specsTypes from './specs';
import { VRM_OVERLOAD } from './vrm';
import { BUILD_PRESETS } from './buildspecs';
import type * as buildspecsTypes from './buildspecs';

/** The cables that run outside the case (a player does not plug these by hand: the stage counts them plugged). */
const OUTSIDE_CABLES: readonly cableListTypes.CableId[] = ['video', 'lan', 'pcmains', 'monmains'];
export const OUTSIDE: ReadonlySet<string> = new Set(OUTSIDE_CABLES);

/** The key of a ready-made machine in the Start list and in the baked pictures: its name in lower case. */
export const presetKey = (p: buildspecsTypes.BuildPreset): string => p.name.toLowerCase();

/** The keys of every start, in the Start list's order: Empty, the ready-made machines, the full rig. */
export const START_KEYS: readonly string[] = ['empty', ...BUILD_PRESETS.map((p) => presetKey(p)), 'full'];

/** The starts that have a baked picture: all but Empty (it puts nothing on the stage, so there is nothing to take a picture of). */
export const PICTURE_KEYS: readonly string[] = START_KEYS.filter((k) => k !== 'empty');

/** A new sandbox game with its case empty (a new game's case holds two starter fans: no start wants them). Every Build my PC game fits by shape alone (`looseFit`). */
async function fresh(): Promise<Game> {
  const { Game } = await import('@/worker/game/game');
  const g = new Game({ seed: 1, sandbox: true, preassembled: false, looseFit: true });
  for (const d of g.snapshot().devices) {
    if (d.kind === 'fan') {
      g.uninstall(d.id);
    }
  }
  return g;
}

/** Buy a part and fit it (in `slot` when given): did it go in? */
const put = (g: Game, id: string | null, slot?: string): boolean => {
  if (id === null) {
    return false;
  }
  const b = g.purchase(id);
  return b.ok && g.install(b.invId, slot).ok;
};

/** The OS on the first drive, a router and an ISP plan with the LAN cable (what the benchmark's jobs need). Each is skipped when its tier is 0 or it does not fit. */
function addSoftware(g: Game, s: { os: number; router: number; isp: number }): void {
  if (s.os && g.board.devices.some((d) => deviceSpec(d).kind === 'storage')) {
    put(g, `os${s.os}`);
  }
  if (s.router) {
    put(g, `router${s.router}`);
  }
  if (s.isp) {
    g.purchase(`isp${s.isp}`);
  }
  if (s.router && s.isp) {
    g.connectLan();
  }
}

/** Plug every cable the machine needs (the ones outside the case too): a finished machine, as a player leaves it. */
export function plugCables(g: Game): void {
  for (const c of cablesOf(g.board)) {
    if (!OUTSIDE.has(c.id) && cableNeeded(g.board, c.id) && cableBlocked(g.board, c.id) === null) {
      g.connectCable(c.id);
    }
  }
  for (const c of OUTSIDE_CABLES) {
    if (cableNeeded(g.board, c)) {
      g.connectCable(c);
    }
  }
}

/**
 * A game with the case of this tier and nothing in it. The game always holds a case and a board: the stage holds them aside while it shows a bare case or
 * nothing (`BuildStage.shown`).
 */
export async function bareGame(caseTier = 0): Promise<Game> {
  const g = await fresh();
  if (caseTier !== g.board.caseTier) {
    const b = g.purchase(`case${caseTier}`);
    if (b.ok) {
      g.install(b.invId);
    }
  }
  return g;
}

/** The biggest rig, as a new sandbox starts: every part the case holds. */
export async function fullGame(): Promise<Game> {
  const { Game } = await import('@/worker/game/game');
  return new Game({ seed: 1, sandbox: true, preassembled: true, maxed: true, looseFit: true });
}

function presetLadder(kind: specsTypes.DeviceKind): specsTypes.DeviceSpec[] {
  // (a RAID module holds data only: no OS boots from it, so the benchmark's jobs could not run)
  return specsOfKind(kind)
    .filter((s) => s.kind !== 'storage' || s.mirror !== true)
    .toSorted((a, b) => a.tier - b.tier || a.price - b.price);
}

function presetLevelAt(p: buildspecsTypes.BuildPreset, kind: specsTypes.DeviceKind, n: number): number {
  // (a drive rounds up: the slowest drives make every job wait on the disk)
  const at = p.level * (n - 1);
  return Math.min(n - 1, kind === 'storage' ? Math.ceil(at) : Math.round(at));
}

function presetPick(p: buildspecsTypes.BuildPreset, kind: specsTypes.DeviceKind): string | null {
  const all = presetLadder(kind);
  return all.length > 0 ? requireDefined(all[presetLevelAt(p, kind, all.length)], `preset ${kind}`).id : null;
}

function fillKind(input: { g: Game; p: buildspecsTypes.BuildPreset; kind: specsTypes.DeviceKind; n: number }): void {
  const id = presetPick(input.p, input.kind),
    spec = id === null ? undefined : getSpec(id);
  if (spec === undefined) {
    return;
  }
  for (let i = 0; i < input.n; i++) {
    const [free] = freeSlots(input.g.board, spec.slot, spec);
    if (!free || !put(input.g, id, free.id)) {
      break;
    }
  }
}

function cpuOptions(g: Game, p: buildspecsTypes.BuildPreset): specsTypes.DeviceSpec[] {
  // the processors the level allows, the best first: the level's pick and each one below it that the board's regulator can feed (one it overloads crashes the machine, or burns the board)
  const cpus = presetLadder('cpu')
    .slice(0, presetLevelAt(p, 'cpu', presetLadder('cpu').length) + 1)
    .toReversed();
  const options = cpus.filter((s) => s.kind === 'cpu' && vrmRatioOf(g.board.tier, s) <= VRM_OVERLOAD);
  const last = cpus.at(-1);
  if (options.length === 0 && last !== undefined) {
    options.push(last);
  }
  return options;
}

function fitRadiator(g: Game, p: buildspecsTypes.BuildPreset): void {
  // (a loop's pump alone gives it little cooling: its radiator goes in with it, on the top, where it blows the heat out of the case)
  const hasPump = g.board.devices.some((d) => {
    const s = deviceSpec(d);
    return s.kind === 'cooler' && s.loop !== undefined;
  });
  if (!hasPump) {
    return;
  }
  const rad = presetPick(p, 'radiator'),
    spec = rad === null ? undefined : getSpec(rad),
    spots = spec ? freeSlots(g.board, spec.slot, spec) : [];
  put(g, rad, (spots.find((s) => s.id === 'rad-top') ?? spots[0])?.id);
}

function fitFans(g: Game, p: buildspecsTypes.BuildPreset): void {
  // fans come in sizes (a heatsink takes 40 mm, a case mount its own): from the chosen tier down, each spec goes in every spot that takes it
  const fans = specsOfKind('fan').toSorted((a, b) => a.tier - b.tier || a.price - b.price);
  for (const f of fans.slice(0, 1 + Math.round(p.level * (fans.length - 1))).toReversed()) {
    for (let i = 0; i < 40; i++) {
      const [free] = freeSlots(g.board, f.slot, f);
      if (!free || !put(g, f.id, free.id)) {
        break;
      }
    }
  }
}

function fitSupply(g: Game, p: buildspecsTypes.BuildPreset): void {
  // the supply: the level's pick, or when that is too small the smallest that carries the machine with a fifth to spare and has the leads its cards need
  const old = g.board.devices.find((d) => deviceSpec(d).kind === 'psu');
  if (old) {
    g.uninstall(old.id); // (the sockets of a bigger supply are not the sockets of a small one)
  }
  const all = specsOfKind('psu'),
    need = fullDrawW(g.board) * 1.2,
    leads = pcieLeadsNeeded(g.board),
    asked = all.find((s) => s.id === presetPick(p, 'psu'));
  const fitting = all.filter((s) => freeSlots(g.board, s.slot, s).length > 0),
    strong = fitting.filter((s) => s.pcieLeads >= leads);
  const psu = strong.find((s) => s.watts >= Math.max(need, asked?.watts ?? 0)) ?? strong.at(-1) ?? fitting.at(-1);
  put(g, psu?.id ?? old?.spec ?? null, psu ? freeSlots(g.board, psu.slot, psu)[0]?.id : old?.slot);
}

function coolTheCpu(g: Game, p: buildspecsTypes.BuildPreset, options: readonly specsTypes.DeviceSpec[]): void {
  // a ready-made machine does not run hot: while the processor (or the board's regulator) throttles at full load, the next processor down goes in, and the supply follows it
  for (
    let k = 1;
    k < options.length &&
    heatAlerts(g.board, g.fanPower()).some(
      (a) => a.part === null || a.part === g.board.devices.find((d) => deviceSpec(d).kind === 'cpu')?.id,
    );
    k++
  ) {
    put(
      g,
      requireDefined(options[k], 'processor option').id,
      g.board.devices.find((d) => deviceSpec(d).kind === 'cpu')?.slot,
    );
    fitSupply(g, p);
    plugCables(g);
  }
}

/**
 * A ready-made machine: `level` 0..1 picks how high a tier of each part; `ram`, `storage`, `gpus` and `npus` how many of each to fit. Parts that fit
 * nowhere are skipped. Its cables are plugged. A ready-made machine is a sound one (a shop sells no other): the processor is the highest the level picks
 * that the board's regulator can feed, a liquid loop has its radiator, and the supply is the one the level picks or, when that is too small, the smallest
 * that carries the whole with a fifth to spare and has the leads its cards need (`buildalerts.test.ts` holds every start to it: nothing to warn about).
 */
export async function presetGame(p: buildspecsTypes.BuildPreset): Promise<Game> {
  const g = await fresh();
  const shell = (list: readonly { tier: number }[]) => Math.round(p.level * (list.length - 1));
  put(g, `case${shell(CASE_TIERS)}`);
  put(g, `board${shell(BOARD_TIERS)}`);
  const options = cpuOptions(g, p);
  const cpuSlot = freeSlots(g.board, 'cpu')[0]?.id;
  if (options[0] && cpuSlot !== undefined) {
    put(g, options[0].id, cpuSlot);
  }
  fillKind({ g, p, kind: 'cooler', n: 1 });
  fitRadiator(g, p);
  fillKind({ g, p, kind: 'ram', n: p.ram });
  fillKind({ g, p, kind: 'storage', n: p.storage });
  fillKind({ g, p, kind: 'gpu', n: p.gpus });
  fillKind({ g, p, kind: 'npu', n: p.npus });
  fillKind({ g, p, kind: 'nic', n: 1 });
  fillKind({ g, p, kind: 'display', n: 1 });
  fitFans(g, p);
  fitSupply(g, p);
  const tierOf = (n: number) => Math.min(n, 1 + Math.round(p.level * (n - 1)));
  addSoftware(g, { os: tierOf(3), router: tierOf(4), isp: tierOf(5) });
  plugCables(g);
  coolTheCpu(g, p, options);
  return g;
}

/** A saved layout built again. Parts that no longer fit are skipped. Its cables are plugged. */
export async function layoutGame(l: buildspecsTypes.BuildLayout): Promise<Game> {
  const g = await fresh();
  put(g, `case${l.caseTier}`);
  put(g, `board${l.boardTier}`);
  for (const p of l.parts) {
    put(g, p.spec, p.slot);
  }
  addSoftware(g, { os: l.os ?? 0, router: l.router ?? 0, isp: l.isp ?? 0 });
  plugCables(g);
  return g;
}

/** The game of a start by its key (`START_KEYS`), and what stands on the stage for it: Empty is nothing, every other start is a whole machine. */
export async function startGame(key: string): Promise<{ game: Game; shown: buildspecsTypes.Shown }> {
  if (key === 'empty') {
    return { game: await bareGame(), shown: 'nothing' };
  }
  if (key === 'full') {
    return { game: await fullGame(), shown: 'machine' };
  }
  const p = BUILD_PRESETS.find((x) => presetKey(x) === key);
  if (!p) {
    throw new Error(`There is no start named "${key}"`);
  }
  return { game: await presetGame(p), shown: 'machine' };
}

/**
 * What a machine holds, as eight hex digits: what stands on the stage, the case and board tier, each part with its socket, the OS, router and ISP plan.
 * A baked picture records the recipe it was taken from; one that no longer matches is stale (`buildstills.test.ts`).
 */
export function recipeOf(g: Game, shown: buildspecsTypes.Shown = 'machine'): string {
  const parts = g.board.devices
    .map((d) => `${d.spec}@${d.slot}`)
    .toSorted()
    .join(',');
  const key = [shown, g.board.caseTier, g.board.tier, parts, g.snapshot().os?.tier ?? 0, g.routerTier, g.ispTier].join(
    '|',
  );
  let h = 0x81_1c_9d_c5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.codePointAt(i) ?? 0;
    h = Math.imul(h, 0x01_00_01_93);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
