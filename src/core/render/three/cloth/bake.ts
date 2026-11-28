// A cloth bake (docs/render/cloth.md): a garment is meshed, sewn and dropped through its phases once, offline, and the cloth as it lies is
// written out as a glTF model the game loads (`tools/bake-cloth.mjs`). Sewn points are welded, the normals run smooth over the seams, the
// pieces keep their own flat uvs, and a rolled rim runs along every free edge (a hem, a cuff, a hood's opening) so the single sheet reads thick.
// Each vertex carries its baked occlusion (`_AO`: its normal's side, the other side) for the game's material (`bakedAo`). Pure: no DOM.
import { must } from '../../must';
import { writeGlb } from './glb';
import type * as glbTypes from './glb';
import { num } from './num';
import { occlusion } from './occlusion';
import { assemble } from './pattern';
import type * as patternTypes from './pattern';
import { addRim } from './rim';
import type * as rimTypes from './rim';
import { Cloth } from './solver';
import { surface } from './surface';
import * as recipe from './recipe';

export type { ClothBake } from './recipe';

/** Rays cast on each side of a point for its occlusion. */
const RAYS = 48;

/** A free edge: a loop of points (welded ids), with the material of the cloth along it. */
interface Edge {
  pts: number[];
  mat: number;
  closed: boolean;
}

/** One name for the edge between two welded points, whichever way round it runs. */
const edgeKey = (u: number, v: number): string => (u < v ? `${u},${v}` : `${v},${u}`);

/** The edges of the mesh only one triangle holds, each point to the next in the triangle's winding, with the triangle's material. */
function boundary({ weld: W, tris: T, triMat }: patternTypes.ClothMesh): Map<number, [number, number]> {
  const count = new Map<string, number>(),
    next = new Map<number, [number, number]>();
  /** The welded point of the triangles' corner `i`. */
  const corner = (i: number): number => num(W, num(T, i));
  for (let t = 0; t < T.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(corner(t + e), corner(t + ((e + 1) % 3)));
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  for (let t = 0; t < T.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const u = corner(t + e),
        v = corner(t + ((e + 1) % 3));
      if (count.get(edgeKey(u, v)) === 1) {
        next.set(u, [v, num(triMat, t / 3)]);
      }
    }
  }
  return next;
}

/** The free edges as loops of points (welded ids, in the triangles' winding), each with the material of the cloth along it. */
export function freeEdges(m: patternTypes.ClothMesh): Edge[] {
  const next = boundary(m);
  const loops: Edge[] = [],
    used = new Set<number>();
  // open chains first (a start nothing leads into), then the closed loops
  const into = new Set([...next.values()].map(([v]) => v));
  const starts = [...[...next.keys()].filter((u) => !into.has(u)), ...next.keys()];
  for (const s of starts) {
    if (used.has(s)) {
      continue;
    }
    const pts = [s],
      from = must(next.get(s), 'free edge'),
      [, mat] = from;
    used.add(s);
    let nx: [number, number] | undefined = from;
    while (nx && nx[0] !== s && !used.has(nx[0])) {
      used.add(nx[0]);
      pts.push(nx[0]);
      nx = next.get(nx[0]);
    }
    if (pts.length > 1) {
      loops.push({ pts, mat, closed: nx?.[0] === s });
    }
  }
  return loops;
}

/** Drops the cloth through the bake's phases, with a line per phase. */
function drape(b: recipe.ClothBake, m: patternTypes.ClothMesh, log: (line: string) => void): Cloth {
  const cloth = new Cloth(m, b.params);
  for (const ph of b.phases) {
    const t = Date.now();
    cloth.run(ph);
    const s = cloth.stats();
    log(
      `  ${ph.label}: seam gap ${s.seam.toFixed(1)} mm, stretch ${(100 * s.stretch).toFixed(1)}%, fastest ${s.speed.toFixed(0)} mm/s (${Date.now() - t} ms)`,
    );
  }
  return cloth;
}

/** Adds the mesh's triangles to their material's part, one vertex for each cloth point a part uses. */
function addCloth(parts: recipe.Part[], { m, pos, nrm, ao, tile }: rimTypes.Lie): void {
  for (let t = 0; t < m.tris.length; t += 3) {
    const part = must(parts[num(m.triMat, t / 3)], 'cloth part');
    for (let e = 0; e < 3; e++) {
      const i = num(m.tris, t + e);
      let j = part.map.get(i);
      if (j === undefined) {
        j = part.position.length / 3;
        part.map.set(i, j);
        part.position.push(num(pos, 3 * i), num(pos, 3 * i + 1), num(pos, 3 * i + 2));
        part.normal.push(num(nrm, 3 * i), num(nrm, 3 * i + 1), num(nrm, 3 * i + 2));
        part.uv.push(num(m.flat, 2 * i) / tile, num(m.flat, 2 * i + 1) / tile);
        if (ao) {
          part.ao.push(num(ao, 2 * i), num(ao, 2 * i + 1));
        }
      }
      part.index.push(j);
    }
  }
}

/** The model's primitives: each part that holds triangles, with its material. */
function primitives(parts: readonly recipe.Part[], b: recipe.ClothBake, ao: boolean): glbTypes.GlbPrimitive[] {
  return parts.flatMap((p, i) =>
    p.index.length > 0
      ? [
          {
            material: must(b.garment.materials[i], 'cloth material'),
            position: Float32Array.from(p.position),
            normal: Float32Array.from(p.normal),
            uv: Float32Array.from(p.uv),
            index: Uint32Array.from(p.index),
            ...(ao ? { extra: [{ name: '_AO', size: 2, data: Float32Array.from(p.ao) }] } : {}),
          },
        ]
      : [],
  );
}

/** The phase the cloth ends in: its solid is what the cloth lies on. */
const lastPhase = (b: recipe.ClothBake) => must(b.phases.at(-1), 'bake phase');

/** A log that says nothing. */
const quiet = (): void => {
  // (nothing to say)
};

/** The cloth's baked occlusion, or null when the bake asks for none. */
function bakeAo(b: recipe.ClothBake, lie: Omit<rimTypes.Lie, 'ao'>, log: (line: string) => void): Float32Array | null {
  if (b.ao <= 0) {
    return null;
  }
  const t = Date.now(),
    { m, pos, nrm } = lie,
    ao = occlusion(
      { pos, nrm, tris: m.tris, weld: m.weld },
      { solid: lastPhase(b).solid, rays: RAYS, reach: b.ao, skin: b.params.self / 2 },
    );
  log(`  occlusion: ${RAYS} rays a side out to ${b.ao} mm (${Date.now() - t} ms)`);
  return ao;
}

/** Run a bake: the model's bytes, and a line per phase on how it settled. */
export function bakeCloth(b: recipe.ClothBake, log: (line: string) => void = quiet): Uint8Array {
  const t0 = Date.now(),
    m = assemble(b.garment, b.h);
  log(
    `${b.name}: ${m.n} points, ${m.tris.length / 3} triangles, ${m.sewn.length / 2} sewn pairs (${Date.now() - t0} ms)`,
  );
  const cloth = drape(b, m, log),
    { solid } = lastPhase(b),
    as = { m, ...surface(m, cloth.p, { passes: b.smooth, solid, gap: b.params.thickness }), tile: b.tile };
  const lie: rimTypes.Lie = { ...as, ao: bakeAo(b, as, log) };
  const parts = b.garment.materials.map(() => recipe.emptyPart());
  addCloth(parts, lie);
  // the rims: a tube round each free edge, on the cloth's own normal and the edge's run
  if (b.rim > 0) {
    for (const loop of freeEdges(m)) {
      addRim(must(parts[loop.mat], 'cloth part'), lie, { ...loop, radius: b.rim });
    }
  }
  const prims = primitives(parts, b, lie.ao !== null);
  log(`  done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return writeGlb(b.name, prims);
}
