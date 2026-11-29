// The power lens's lines as meshes (docs/render/power.md "The lines"). One instanced mesh of strips turned to face the camera, a strip for each straight stretch of each
// line of the net (`powerShape`). Nothing is moved per frame on the CPU: the shader finds the pulses. A pulse is a comet that runs along the line toward the part (the
// arc length of the line is in the strip's ends), brighter, closer and faster the more watts the line carries (its place on the power scale, `levelOf`); between the pulses
// the line keeps a steady glow, so it reads at a glance. A line with no draw is a dim thread, a cable that is out pulses red and does not move. The lines are drawn with
// the depth test, lifted a little toward the eye (a cable is seen where it runs, and goes behind the parts that stand in front of it); the runs the machine does not
// show (behind the tray) are drawn through everything, thin and dim. Rings on the open sockets are drawn through everything too.
/* oxlint-disable max-classes-per-file -- one pass's mesh and the lens's set of them share the strips' layout */
import * as THREE from 'three';
import { must } from '@/core/render/must';
import type { PowerDraw, PowerLine, PowerShape } from './net';
import { Nodes } from './plates';
import { Rings } from './rings';
import { FRAG, HELD, STRENGTH, TONE, VERT } from './shaders';

/** A number in [0, 1) from a name: where in its gap each line's pulses start, so the strands of a cable do not pulse as one. */
export function seedOf(id: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.codePointAt(i) ?? 0;
    h = Math.imul(h, 16_777_619);
  }
  return ((h >>> 0) % 10_007) / 10_007;
}

/** The straight stretches of some lines, as the buffers of a mesh: each strip's two ends (the fourth number: the arc length along its line), its width, its seed and its lift. */
export interface Strips {
  a: Float32Array;
  b: Float32Array;
  look: Float32Array;
  n: number;
  first: Int32Array;
  count: Int32Array;
}
export function strips(lines: readonly PowerLine[]): Strips {
  let cap = 0;
  for (const l of lines) {
    cap += Math.max(0, l.pts.length - 1);
  }
  const a = new Float32Array(4 * cap),
    b = new Float32Array(4 * cap),
    look = new Float32Array(4 * cap),
    first = new Int32Array(lines.length),
    count = new Int32Array(lines.length);
  let k = 0;
  for (const [i, l] of lines.entries()) {
    first[i] = k;
    const seed = seedOf(l.id),
      { lift } = l;
    let s = 0;
    for (let j = 1; j < l.pts.length; j++) {
      const p = must(l.pts[j - 1], 'line point'),
        q = must(l.pts[j], 'line point'),
        len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      if (!(len > 1e-3)) {
        continue;
      }
      a.set([p[0], p[1], p[2], s], 4 * k);
      b.set([q[0], q[1], q[2], s + len], 4 * k);
      look.set([l.width, seed, lift, l.fade], 4 * k);
      s += len;
      k++;
    }
    count[i] = k - (first[i] ?? 0);
  }
  return { a, b, look, n: k, first, count };
}

/** One mesh of strips: the lines of one kind of pass (depth-tested, or through everything). `index`: each line's place in the shape's. */
class Layer {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly state: Float32Array;
  private readonly attr: THREE.InstancedBufferAttribute;
  private readonly s: Strips;

  constructor(
    private readonly lines: readonly PowerLine[],
    private readonly index: readonly number[],
    pass: { depth: boolean; order: number },
  ) {
    this.s = strips(lines);
    const { s } = this;
    // one strip: two ends, two sides
    this.geo.setAttribute('corner', new THREE.Float32BufferAttribute([0, -1, 0, 1, 1, -1, 1, 1], 2));
    // (`position` is needed for the draw count; the shader does not read it)
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geo.setAttribute('iA', new THREE.InstancedBufferAttribute(s.a, 4));
    this.geo.setAttribute('iB', new THREE.InstancedBufferAttribute(s.b, 4));
    this.geo.setAttribute('iLook', new THREE.InstancedBufferAttribute(s.look, 4));
    this.state = new Float32Array(3 * Math.max(1, s.n));
    this.attr = new THREE.InstancedBufferAttribute(this.state, 3);
    this.geo.setAttribute('iState', this.attr);
    this.geo.instanceCount = s.n;
    this.mat = new THREE.ShaderMaterial({
      // (added to the picture: two strips that overlap at a bend, or the strands of a cable at its plug, add up; both faces, a strip's winding turns with its run's way)
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: pass.depth,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
      uniforms: {
        uPixel: { value: 0.002 },
        uT: { value: 0 },
        uClock: { value: 0 },
        uStrength: { value: STRENGTH },
        uDim: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = pass.order;
    this.mesh.raycast = () => {
      // never picked: the lines are only a picture
    };
    this.mesh.visible = s.n > 0;
  }

  /** The new draw: each strip's place on the scale and its state. */
  set(draw: PowerDraw, held: ReadonlySet<string>, dim: number): void {
    const { state: st, s } = this;
    for (const [i, l] of this.lines.entries()) {
      const ix = must(this.index[i], 'line index'),
        lv = must(draw.level[ix], 'line level'),
        state = held.has(l.cable) ? HELD : must(draw.state[ix], 'line state'),
        tone = TONE[l.tone];
      for (let k = s.first[i] ?? 0, e = k + (s.count[i] ?? 0); k < e; k++) {
        st[3 * k] = lv;
        st[3 * k + 1] = state;
        st[3 * k + 2] = tone;
      }
    }
    this.attr.needsUpdate = true;
    must(this.mat.uniforms['uDim'], 'uDim').value = dim;
  }

  frame(pixel: number, t: number, clock: number): void {
    const u = this.mat.uniforms;
    must(u['uPixel'], 'uPixel').value = pixel;
    must(u['uT'], 'uT').value = t;
    must(u['uClock'], 'uClock').value = clock;
  }

  get strips(): number {
    return this.s.n;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** The lines, rings and plates of one shape. */
export class PowerFlows {
  readonly mesh = new THREE.Group();
  private readonly solid: Layer;
  private readonly ghost: Layer;
  private readonly rings: Rings;
  private readonly nodes: Nodes;
  private t = 0;

  constructor(shape: PowerShape) {
    const idx = shape.lines.map((_, i) => i),
      line = (i: number): PowerLine => must(shape.lines[i], 'power line'),
      pick = (ghost: boolean): number[] => idx.filter((i) => (line(i).kind === 'ghost') === ghost);
    const a = pick(false),
      b = pick(true);
    this.solid = new Layer(
      a.map((i) => line(i)),
      a,
      { depth: true, order: 1002 },
    );
    this.ghost = new Layer(
      b.map((i) => line(i)),
      b,
      { depth: false, order: 1003 },
    );
    this.rings = new Rings(shape);
    this.nodes = new Nodes(shape);
    this.mesh.add(this.nodes.mesh, this.solid.mesh, this.ghost.mesh, this.rings.mesh);
  }

  /** A new snapshot on the shape (`held`: the cables a hand holds). */
  set(draw: PowerDraw, held: ReadonlySet<string>): void {
    this.solid.set(draw, held, 1);
    // (the runs behind the tray are a hint: dimmer than the rest)
    this.ghost.set(draw, held, 0.55);
    this.rings.set(draw.open);
    this.nodes.set(draw);
  }

  /** Per frame: `dt` game seconds (0 holds the pulses), `clock` real seconds (the red pulse of what is wrong goes on while the game is paused). */
  frame(cam: THREE.PerspectiveCamera, pxHeight: number, time: { dt: number; clock: number }): void {
    this.t = (this.t + time.dt) % 10_000;
    const pixel = 2 / (cam.projectionMatrix.elements[5] * Math.max(1, pxHeight));
    this.solid.frame(pixel, this.t, time.clock);
    this.ghost.frame(pixel, this.t, time.clock);
    this.rings.frame(pixel, time.clock % 1000);
    this.nodes.frame(time.clock % 1000);
  }

  /** How many strips are drawn, for the check tool. */
  get strips(): number {
    return this.solid.strips + this.ghost.strips;
  }
  /** How many plates are drawn. */
  get plates(): number {
    return this.nodes.count;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.solid.dispose();
    this.ghost.dispose();
    this.rings.dispose();
    this.nodes.dispose();
  }
}
