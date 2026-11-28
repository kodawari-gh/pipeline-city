// The lights a change reaches, for the shadow cache (shadows.ts): each light's range and layers (shadowbounds.ts), whether a caster in
// both changed since its map's last draw, and each caster's bounds at its last change.
import { Sphere } from 'three';
import type * as threeTypes from 'three';
import { inAScene, layersOf, rangeOf } from './shadowbounds';
import type * as boundsTypes from './shadowbounds';

/** A light the cache has drawn for: its range, its map's layers, and whether a caster in both changed since its map's last draw. */
export interface Lit {
  l: boundsTypes.Light;
  range: Sphere;
  layers: number;
  dirty: boolean;
  /** When the budget deferred its map's draw (the older, the smaller); Infinity: not deferred. */
  since: number;
}

export class LightReach {
  /** The lights drawn for. A change in a light's range makes it dirty: a catch-up then redraws its map. */
  private lights: Lit[] = [];
  private lit = new WeakMap<boundsTypes.Light, Lit>();
  /** Are the lights' ranges those of this scan? */
  private ranged = false;
  /** Each caster's (and spinning part's) world bounds at its last change. */
  private readonly bounds = new WeakMap<threeTypes.Object3D, Sphere>();

  /** `l`'s record, made on its first render. A new light is dirty: its map is not drawn yet. */
  of(l: boundsTypes.Light): Lit {
    let r = this.lit.get(l);
    if (!r) {
      r = { l, range: new Sphere(), layers: -1, dirty: true, since: Infinity };
      this.lit.set(l, r);
      this.lights.push(r);
    }
    return r;
  }

  /** `l`'s record, if it has one. */
  get(l: boundsTypes.Light): Lit | undefined {
    return this.lit.get(l);
  }

  /** A light's map is owed and was deferred by the budget: a frame must draw it. A light at 0 is not owed (it waits, unlit). */
  get pending(): boolean {
    for (const r of this.lights) {
      if (r.since !== Infinity && r.l.shadow?.needsUpdate === true && r.l.intensity > 0) {
        return true;
      }
    }
    return false;
  }

  /** A new scan: its first change measures the lights' ranges again. */
  newScan(): void {
    this.ranged = false;
  }

  /** `o` (its casters on the layers `layers`) changed, to the bounds `to`: the lights that reach its old place or its new one are dirty. */
  touch(o: threeTypes.Object3D, to: Sphere, layers: number): void {
    const was = this.bounds.get(o);
    this.mark(was, layers);
    this.mark(to, layers);
    if (was) {
      was.copy(to);
    } else {
      this.bounds.set(o, to.clone());
    }
  }

  /** The still caster `o` is gone from view: the lights that reached it are dirty. */
  gone(o: threeTypes.Object3D): void {
    this.mark(this.bounds.get(o), o.layers.mask);
  }

  /**
   * Drops the lights in no scene (removed, or under a group removed): their owed maps will not be drawn, so they must not keep `pending`,
   * nor their still pictures (`pictures.drop`).
   */
  prune(pictures: { drop: (l: boundsTypes.Light) => void }): void {
    if (this.lights.every((r) => inAScene(r.l))) {
      return;
    }
    for (const r of this.lights) {
      if (!inAScene(r.l)) {
        pictures.drop(r.l);
        this.lit.delete(r.l);
      }
    }
    this.lights = this.lights.filter((r) => inAScene(r.l));
  }

  /** Forgets every light. */
  clear(): void {
    this.lights = [];
    this.lit = new WeakMap();
  }

  /** The lights whose range meets `s` (every range, with no `s`) and whose maps draw one of `layers` are dirty. */
  private mark(s: Sphere | undefined, layers: number): void {
    if (!this.ranged) {
      this.ranged = true;
      for (const r of this.lights) {
        rangeOf(r.l, r.range);
        r.layers = layersOf(r.l);
      }
    }
    for (const r of this.lights) {
      if (!r.dirty && (r.layers & layers) !== 0 && (!s || r.range.intersectsSphere(s))) {
        r.dirty = true;
      }
    }
  }
}
