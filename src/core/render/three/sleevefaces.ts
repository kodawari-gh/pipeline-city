// The triangles of a sleeve's skin (sleeve.ts): each strand's tube between its rings, and a cap on each of its ends. They depend only on the
// mesh's counts, so a sleeve writes them once.

/** A sleeve's mesh: its strands, the segments along each and round it. */
export interface SleeveShape {
  strands: number;
  samples: number;
  radial: number;
}

/** The faces of the tubes into `idx`, counter-clockwise seen from outside (they point out of the tube); returns how much of it they take. */
function tubeFaces(idx: Uint16Array | Uint32Array, { strands, samples, radial }: SleeveShape): number {
  const ring = radial + 1,
    per = (samples + 1) * ring;
  let k = 0;
  for (let s = 0; s < strands; s++) {
    for (let i = 0; i < samples; i++) {
      for (let j = 0; j < radial; j++) {
        const a = s * per + i * ring + j,
          b = a + ring;
        idx[k++] = a;
        idx[k++] = a + 1;
        idx[k++] = b;
        idx[k++] = b;
        idx[k++] = a + 1;
        idx[k++] = b + 1;
      }
    }
  }
  return k;
}

/** The faces of the caps into `idx` from `from` on. */
function capFaces(idx: Uint16Array | Uint32Array, from: number, { strands, samples, radial }: SleeveShape): void {
  const ring = radial + 1,
    tubes = strands * (samples + 1) * ring;
  let k = from;
  for (let s = 0; s < strands; s++) {
    for (let e = 0; e < 2; e++) {
      const c = tubes + (s * 2 + e) * (ring + 1);
      for (let j = 0; j < radial; j++) {
        // the first end's cap faces back along the strand, the last end's on along it
        idx[k++] = c;
        idx[k++] = c + 1 + (e === 0 ? j + 1 : j);
        idx[k++] = c + 1 + (e === 0 ? j : j + 1);
      }
    }
  }
}

/** Every face of the sleeve into `idx`: the tubes, then the caps. */
export function sleeveFaces(idx: Uint16Array | Uint32Array, shape: SleeveShape): void {
  capFaces(idx, tubeFaces(idx, shape), shape);
}
