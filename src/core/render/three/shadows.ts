import { Group } from 'three';
import type * as threeTypes from 'three';
import { isPoint } from './shadowbounds';
import type * as boundsTypes from './shadowbounds';
import { CasterScan, within } from './shadowcasters';
import { LightReach } from './shadowreach';
import { StillPictures } from './shadowstill';

// Shadow maps that redraw only what moves. A side panel that swings, or a flight that opens it, moves some 45 of the 900 casters, but
// a shadow map is one depth picture: three draws every caster into every map again. Here the casters that move (the movers) are kept
// out of a still depth picture per light, drawn once; while they move, each map is that picture copied in, with only the movers drawn
// over it. Depth is a minimum over what is drawn, so the map is the same one a full redraw makes. When nothing has moved for a while the
// movers are forgotten and the next redraw is a plain one again.
// A still scene draws no map: a catch-up request (`catchUp`) redraws only if a caster changed since the light's last draw. A light at
// intensity 0 is not seen, so its map is not drawn: its request waits, and the map is drawn on the first frame the light is lit.
// A change marks only the lights it can reach: a caster outside a light's range (`rangeOf`) is not in its map, before or after. Nor is a
// caster on none of the layers the light's map draws (`layersOf`).
// Parts: shadowcasters.ts (the casters' scan), shadowreach.ts (the lights a change reaches), shadowstill.ts, shadowbounds.ts (measures).

/** Nothing moved for this long (ms): the movers join the still casters again. */
const SETTLE_MS = 1000;

/**
 * Whole-scene map draws per frame (a light's map drawn from scratch: the no-movers path, a point light, a light whose still picture is out
 * of date). A `scan` (one per drawn frame) refills the budget. A deferred light waits: its request stays, oldest first.
 */
const MAX_FULL = 1;
/** `userData` key of a light's catch-up request (`catchUp`). */
const CATCH_UP = 'shadowCatchUp';

type Light = boundsTypes.Light;
type ShadowDraw = (lights: Light[], scene: threeTypes.Object3D, camera: threeTypes.Camera) => void;

/**
 * Ask for `l`'s shadow map to redraw if a caster in its range changed since its last draw (a move the scan saw, a fan's rotor that turns).
 * A still scene makes it a no-op. A change the caller knows of (the light moved, its map was resized) sets `shadow.needsUpdate` instead.
 */
export function catchUp(l: threeTypes.Light): void {
  l.userData[CATCH_UP] = true;
}
/** What the frame's shadow maps are drawn for. */
interface View {
  scene: threeTypes.Object3D;
  camera: threeTypes.Camera;
}

/** Is `o` shown in `scene`: it and every parent up to the scene visible, and the scene reached? */
function shownIn(o: threeTypes.Object3D, scene: threeTypes.Object3D): boolean {
  let p: threeTypes.Object3D | null = o;
  for (; p && p !== scene; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }
  return p === scene;
}

export class ShadowCache {
  /** The roots of what moved: kept out of the still pictures, drawn over them. */
  private movers: threeTypes.Object3D[] = [];
  private moverSet = new Set<threeTypes.Object3D>();
  /** Bumped when the still casters change: a light's still picture of an older one is drawn again. */
  private epoch = 0;
  private readonly still: StillPictures;
  /** Did the last scan see a caster move (a redraw now is a move's, not a catch-up's)? */
  private moved = false;
  private movedAt = 0;
  private readonly reach = new LightReach();
  private readonly casters = new CasterScan(this.reach);
  /** The lights whose maps this render draws. */
  private readonly due: Light[] = [];
  /** Full map draws left in this frame (`MAX_FULL`, refilled by `scan`). */
  private budget = MAX_FULL;
  /** Orders deferred lights: a light deferred earlier has a smaller `since`, so it is served first. */
  private deferSeq = 0;
  private readonly top = new Group();
  private readonly draw: ShadowDraw;

  constructor(private readonly r: threeTypes.WebGLRenderer) {
    this.still = new StillPictures(r);
    const sm = r.shadowMap;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- three's types ask for a Scene; the shadow pass walks any root (`drawMovers`)
    this.draw = sm.render.bind(sm) as ShadowDraw;
    sm.render = (lights, scene, camera) => {
      this.render(lights, scene, camera);
    };
  }

  /**
   * After a frame is drawn (every world matrix set): which casters moved, showed or hid (`CasterScan`). Each change makes the lights it
   * reaches dirty. Returns whether any caster moved: the caller then asks every light to catch up (`catchUp`) for the next frame.
   */
  scan(root: threeTypes.Object3D, now: number): boolean {
    this.budget = MAX_FULL;
    this.reach.prune(this.still);
    const { fresh, stale } = this.casters.changes(root, this.moverSet);
    this.moved = fresh.length > 0 || stale;
    if (!this.moved) {
      this.settle(now);
      return false;
    }
    this.movedAt = now;
    this.join(fresh, stale);
    return true;
  }

  /** A light's map is owed and was deferred by the budget (`render`): a frame must draw it. A light at 0 is not owed (it waits, unlit). */
  get pending(): boolean {
    return this.reach.pending;
  }

  /** Drop the still pictures (the maps were resized, or the lights are new). */
  reset(): void {
    this.still.clear();
    this.epoch++;
    this.reach.clear();
  }

  /** Nothing has moved for a while: the movers are forgotten. */
  private settle(now: number): void {
    if (this.movers.length > 0 && now - this.movedAt > SETTLE_MS) {
      this.movers = [];
      this.moverSet.clear();
      this.epoch++;
    }
  }

  /** The changed casters that are no movers yet join them. The still pictures are then out of date, as when a still caster is gone. */
  private join(fresh: threeTypes.Object3D[], stale: boolean): void {
    const joined = fresh.filter((o) => !within(o, this.moverSet));
    if (joined.length === 0 && !stale) {
      return;
    }
    for (const o of joined) {
      this.moverSet.add(o);
    }
    // only the topmost: a mover's subtree is kept out and drawn with it
    this.movers = [...this.moverSet].filter((o) => !o.parent || !within(o.parent, this.moverSet));
    this.moverSet = new Set(this.movers);
    this.epoch++;
  }

  private render(lights: Light[], scene: threeTypes.Object3D, camera: threeTypes.Camera): void {
    const due = this.pick(lights);
    if (due.length === 0) {
      return;
    }
    if (this.movers.length === 0) {
      this.draw(due, scene, camera);
      due.length = 0;
      return;
    }
    const view = { scene, camera };
    for (const l of due) {
      const sh = l.shadow;
      // (a point light's map is a cube of six depth faces: the still picture is one face's copy, so it redraws whole)
      if (!sh || sh.autoUpdate || isPoint(l)) {
        this.draw([l], scene, camera);
      } else {
        this.redraw(l, sh, view);
      }
    }
    due.length = 0;
  }

  /** The lights whose maps this render draws: those that are due, the whole-scene draws within the frame's budget. */
  private pick(lights: Light[]): Light[] {
    const { due } = this;
    due.length = 0;
    const full: Light[] = [];
    for (const l of lights) {
      if (this.isDue(l)) {
        (this.isFull(l) ? full : due).push(l);
      }
    }
    due.push(...this.serve(full));
    for (const l of due) {
      const r = this.reach.get(l);
      if (r) {
        r.dirty = false;
        r.since = Infinity;
      }
    }
    return due;
  }

  /** The budget goes to the oldest deferred lights first; the rest wait, their requests and dirty flags kept. Returns the ones served. */
  private serve(full: Light[]): Light[] {
    full.sort((a, b) => this.reach.of(a).since - this.reach.of(b).since);
    const served = full.splice(0, this.budget);
    this.budget -= served.length;
    for (const l of full) {
      const r = this.reach.of(l);
      if (r.since === Infinity) {
        r.since = ++this.deferSeq;
      }
    }
    return served;
  }

  /**
   * Is `l`'s map a whole-scene draw this render (budgeted)? Not so for an autoUpdate light, nor a cheap redraw: a still picture valid, copied in
   * with the movers drawn over it.
   */
  private isFull(l: Light): boolean {
    const sh = l.shadow;
    if (!sh || sh.autoUpdate) {
      return false;
    }
    return this.movers.length === 0 || isPoint(l) || !this.cheap(l);
  }

  /** `l`'s still picture, if its map can be a copy of it now: one of this epoch and the map's size, and a caster moved (a move's redraw). */
  private cheap(l: Light): threeTypes.RenderTarget | undefined {
    const map = l.shadow?.map;
    return this.moved && map ? this.still.current(l, map, this.epoch) : undefined;
  }

  /**
   * Is `l`'s map drawn in this render? A catch-up becomes a redraw only if a caster in the light's range changed since its last draw. A light at 0 draws
   * nothing: its request waits (`needsUpdate` stays set), so the map is drawn on the first frame it is lit. A light its owner redraws by
   * `autoUpdate` (the window's sun outside) is drawn as asked.
   */
  private isDue(l: Light): boolean {
    const sh = l.shadow;
    if (!sh) {
      return true;
    }
    const r = this.reach.of(l);
    if (l.userData[CATCH_UP] === true) {
      l.userData[CATCH_UP] = false;
      if (r.dirty) {
        sh.needsUpdate = true;
      }
    }
    if (sh.autoUpdate) {
      return true;
    }
    if (!sh.needsUpdate) {
      return false;
    }
    if (l.intensity <= 0) {
      this.still.expire(l);
      return false;
    }
    return true;
  }

  /** One light's map: its still picture (drawn again if out of date), then the movers over it. */
  private redraw(l: Light, sh: threeTypes.LightShadow, view: View): void {
    const kept = this.cheap(l);
    if (kept && sh.map) {
      this.still.copy(kept, sh.map);
    } else if (!this.drawStill(l, sh, view)) {
      return;
    }
    this.drawMovers(l, sh, view);
  }

  /** Draws `l`'s map without the movers and keeps it as the light's still picture. False: the draw made no map. */
  private drawStill(l: Light, sh: threeTypes.LightShadow, { scene, camera }: View): boolean {
    const was = this.movers.map((o) => ({ o, visible: o.visible }));
    for (const o of this.movers) {
      o.visible = false;
    }
    try {
      this.draw([l], scene, camera);
    } finally {
      for (const { o, visible } of was) {
        o.visible = visible;
      }
    }
    if (!sh.map) {
      return false;
    }
    this.still.copy(sh.map, this.still.at(l, sh.map, this.epoch));
    return true;
  }

  /** Draws the movers shown in the scene over `l`'s map, with no clear. */
  private drawMovers(l: Light, sh: threeTypes.LightShadow, { scene, camera }: View): void {
    const shown = this.movers.filter((o) => shownIn(o, scene));
    if (shown.length === 0) {
      return;
    }
    this.top.children = shown;
    sh.needsUpdate = true;
    // oxlint-disable-next-line typescript/unbound-method -- three makes `clear` per renderer, with no `this`; it is only put back
    const { clear } = this.r;
    this.r.clear = () => {
      // the movers draw over the still picture
    };
    try {
      this.draw([l], this.top, camera);
    } finally {
      this.r.clear = clear;
      this.top.children = [];
    }
  }
}
