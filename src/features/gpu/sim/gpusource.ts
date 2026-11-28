// The picture shaders on the card: each kernel of gpupicture.ts as GPU assembly.

import * as picture from './gpupicture';

const P = picture.KERNEL_LAYOUT.param,
  OUT = picture.KERNEL_LAYOUT.out;
const { MANDEL } = picture;

/** |z - 32| of the low six bits of `z`, in place (`t` is scratch). */
const gTri = (z: string, t: string): string =>
  `        vandi ${z}, ${z}, 63\n        vaddi ${z}, ${z}, -32\n        vli ${t}, 0\n        vsub ${t}, ${t}, ${z}\n        vmax ${z}, ${z}, ${t}\n`;

/** The scene at element `I` into `S`; v7 holds the phase, v3..v5 are scratch. */
function gScene(I: string, S: string): string {
  const w1 = 'v3',
    w2 = 'v4',
    w3 = 'v5';
  return `        vsrli ${w1}, ${I}, 6
        vslli ${w1}, ${w1}, 1
        vsub ${w1}, ${w1}, v7
${gTri(w1, w2)}        vmv ${S}, ${w1}
        vandi ${w1}, ${I}, 63
        vslli ${w2}, ${w1}, 1
        vadd ${w2}, ${w2}, ${w1}
        vadd ${w2}, ${w2}, v7
${gTri(w2, w3)}        vadd ${S}, ${S}, ${w2}
        vsrli ${w2}, ${I}, 6
        vadd ${w2}, ${w2}, ${w1}
        vadd ${w2}, ${w2}, v7
        vadd ${w2}, ${w2}, v7
${gTri(w2, w3)}        vadd ${S}, ${S}, ${w2}
        vslli ${S}, ${S}, 1
`;
}

const gClamp = (r: string, t: string): string =>
  `        vli ${t}, 0\n        vmax ${r}, ${r}, ${t}\n        vli ${t}, 255\n        vmin ${r}, ${r}, ${t}\n`;

/** One launch: `n` lanes draw `len` elements. */
interface Launch {
  n: number;
  len: number;
}

const HEAD = `        lane v1\n        vli v6, 0\n        vld v7, ${P}(v6)\n        mpush\n      loop:\n`;
/** v6 = the job's own number for this frame. */
const LEVEL = `        vli v6, 0\n        vld v6, ${P + 4}(v6)\n`;
/** Stores `res` into the picture and goes on to the next chunk. */
const tail = ({ n, len }: Launch, res: string): string =>
  `        vslli v0, v1, 2\n        vst ${res}, ${OUT}(v0)\n        vaddi v1, v1, ${n}\n        vli v2, ${len}\n        msetlt v1, v2\n        bany loop\n        mpop\n        halt`;
/** The shared start of the image shaders: the scene at v1 into v2, the level into v6. */
const sceneAndLevel = (): string => HEAD + gScene('v1', 'v2') + LEVEL;

/** A box blur `level` wide: three scenes, the running sum parked in the picture's own word. */
function blur(l: Launch): string {
  const left = `${HEAD + LEVEL}        vsub v1, v1, v6\n${gScene('v1', 'v2')}`;
  const park = `        vadd v1, v1, v6\n        vslli v3, v1, 2\n        vst v2, ${OUT}(v3)\n`;
  const middle = `${gScene('v1', 'v2')}        vslli v3, v1, 2\n        vld v4, ${OUT}(v3)\n        vadd v2, v2, v4\n        vst v2, ${OUT}(v3)\n`;
  const right = `        vadd v1, v1, v6\n${gScene('v1', 'v2')}        vsub v1, v1, v6\n        vslli v3, v1, 2\n        vld v4, ${OUT}(v3)\n        vadd v2, v2, v4\n`;
  const third = `        vli v4, 21846\n        vmul v2, v2, v4\n        vsrli v2, v2, 16\n`;
  return left + park + middle + right + third + tail(l, 'v2');
}

/** sphere: the point's place on its ball, (x, y) in v2 and v3. */
const SPHERE_PLACE = `
        lane v1
        mpush
      loop:
        vandi v2, v1, 15
        vslli v2, v2, 1
        vaddi v2, v2, -15
        vsrli v3, v1, 6
        vli v7, 205
        vmul v4, v3, v7
        vsrli v4, v4, 12
        vli v7, 20
        vmul v5, v4, v7
        vsub v3, v3, v5
        vslli v3, v3, 1
        vaddi v3, v3, -19
        vli v7, 205
        vmul v3, v3, v7
        vsrai v3, v3, 8
`;
/** sphere: d2 into v4, the checker of the sliding texture into v5. */
const SPHERE_TEXTURE = `        vmul v4, v2, v2
        vmul v5, v3, v3
        vadd v4, v4, v5
        vmul v5, v2, v4
        vsrai v5, v5, 8
        vadd v5, v5, v2
        vsrli v6, v1, 6
        vli v7, 205
        vmul v6, v6, v7
        vsrli v6, v6, 12
        vslli v6, v6, 1
        vsrli v7, v1, 4
        vandi v7, v7, 3
        vadd v6, v6, v7
        vli v7, 21
        vmul v6, v6, v7
        vadd v5, v5, v6
        vli v6, 0
        vld v7, ${P}(v6)
        vadd v5, v5, v7
        vsrai v5, v5, 3
        vsrai v6, v3, 3
        vxor v5, v5, v6
        vandi v5, v5, 1
`;
/** sphere: the light, black off the ball. */
const SPHERE_LIGHT = `        vli v7, 36
        vmul v5, v5, v7
        vsub v5, v5, v2
        vsub v5, v5, v3
        vaddi v5, v5, 40
        vli v6, 225
        vsub v6, v6, v4
        vli v7, 0
        vmax v6, v6, v7
        vsrli v4, v6, 2
        vadd v5, v5, v4
        vli v7, 1
        vmin v6, v6, v7
        vmul v5, v5, v6
`;

/** Eight lit, checkered balls; every lane runs the same straight-line code. */
const sphere = ({ n, len }: Launch): string => `${SPHERE_PLACE}${SPHERE_TEXTURE}${SPHERE_LIGHT}        vslli v2, v1, 2
        vst v5, ${OUT}(v2)
        vaddi v1, v1, ${n}
        vli v5, ${len}
        msetlt v1, v5
        bany loop
        mpop
        halt`;

/** mandel: one chunk's c and the escape loop. v0 packs the element (high bits) and the count (low byte). */
const MANDEL_LOOP = `
        lane v0
        vslli v0, v0, 8
        vli v7, 0
        mpush
      outer:
        vsrli v1, v0, 8
        vandi v1, v1, 63
        vli v6, ${MANDEL.dx}
        vmul v1, v1, v6
        vaddi v1, v1, ${MANDEL.xMin}
        vli v2, 0
        vli v3, 0
        mpush
      inner:
        vmul v4, v2, v2
        vsrai v4, v4, 12
        vmul v5, v3, v3
        vsrai v5, v5, 12
        vadd v6, v4, v5
        vsrli v6, v6, 14
        mseteq v6, v7
        vmul v3, v2, v3
        vsrai v3, v3, 11
        vsrli v6, v0, 14
        vslli v6, v6, 6
        vadd v3, v3, v6
        vslli v6, v6, 1
        vadd v3, v3, v6
        vaddi v3, v3, ${MANDEL.yMin}
        vsub v2, v4, v5
        vadd v2, v2, v1
        vaddi v0, v0, 1
        vandi v6, v0, 255
        vli v4, 0
        vld v4, ${P + 4}(v4)
        msetlt v6, v4
        bany inner
        mpop
`;

/** Escape iterations of c = (xMin + col * dx, yMin + row * dy), at most `level`: lanes leave the inner loop at different times. */
const mandel = ({ n, len }: Launch): string => `${MANDEL_LOOP}        vsrli v6, v0, 8
        vslli v5, v6, 2
        vandi v4, v0, 255
        vslli v4, v4, 4
        vst v4, ${OUT}(v5)
        vaddi v6, v6, ${n}
        vslli v0, v6, 8
        vli v4, ${len}
        msetlt v6, v4
        bany outer
        mpop
        halt`;

const SOURCES: Record<picture.GpuKernelName, (l: Launch) => string> = {
  // brightness: scene + level, clamped
  vadd: (l) => `${sceneAndLevel()}        vadd v2, v2, v6\n${gClamp('v2', 'v3')}${tail(l, 'v2')}`,
  // contrast: (scene - 96) * level / 8 + 96, clamped
  saxpy: (l) =>
    `${sceneAndLevel()}        vaddi v2, v2, -96\n        vmul v2, v2, v6\n        vsrai v2, v2, 3\n        vaddi v2, v2, 96\n${gClamp(
      'v2',
      'v3',
    )}${tail(l, 'v2')}`,
  // a mask: an if and an else under the execution mask, so lanes diverge
  thresh: (l) =>
    `${sceneAndLevel()}        mpush\n        msetge v2, v6\n        vli v4, 255\n        melse\n        vli v4, 0\n        mpop\n${tail(
      l,
      'v4',
    )}`,
  // a tone curve: blend of the scene and its square, level/256 toward the square
  poly: (l) =>
    `${sceneAndLevel()}        vmul v3, v2, v2\n        vsrai v3, v3, 8\n        vmul v3, v3, v6\n        vli v4, 256\n        vsub v4, v4, v6\n        vmul v4, v4, v2\n        vadd v3, v3, v4\n        vsrai v3, v3, 8\n${tail(
      l,
      'v3',
    )}`,
  blur3: blur,
  sphere,
  mandel,
};

/** The kernel's assembly (GPU ISA) for one frame. */
export function gpuKernelSource(name: picture.GpuKernelName, p: picture.GpuKernelParams): string {
  picture.checkParams(p);
  return SOURCES[name]({ n: p.lanes, len: p.len });
}
