// The plates of the power lens's places (`flows.ts`).
import * as THREE from 'three';
import type { PowerDraw, PowerShape } from './net';
import { HIDDEN_PLATE, NODE_FRAG, NODE_VERT, STRENGTH, TONE } from './shaders';

/** The lens's meshes are never picked. */
const noPick = (): void => {
  // nothing to hit
};

/** The plates' material: with `depthTest` a part in front hides a plate, without it the plate shows through everything. */
function nodeMaterial(depthTest: boolean, strength: number, uClock: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: NODE_VERT,
    fragmentShader: NODE_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: { uClock, uStrength: { value: strength } },
  });
}

/**
 * The plates of the nodes that are places (`PowerNode`): one quad each, lying where the thing is, drawn with the depth test so a part in front of it hides it. The colour is
 * the role (a hub cyan, a source white), the brightness what passes through; a hub whose feeding cable is out pulses red.
 */
export class Nodes {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  /** Both materials' clock. */
  private readonly clock = { value: 0 };
  private readonly mat: THREE.ShaderMaterial;
  /** The same plates through everything, dim: a hub that stands behind a drive cage or a card is still where it is (as the runs behind the tray are drawn dim). */
  private readonly hiddenMat: THREE.ShaderMaterial;
  private readonly look: Float32Array;
  private readonly attr: THREE.InstancedBufferAttribute;
  private readonly n: number;

  constructor(shape: PowerShape) {
    const n = shape.nodes.length,
      at = new Float32Array(3 * n),
      ex = new Float32Array(3 * n),
      ey = new Float32Array(3 * n);
    this.n = n;
    this.look = new Float32Array(4 * Math.max(1, n));
    for (const [k, nd] of shape.nodes.entries()) {
      at.set(nd.at, 3 * k);
      ex.set(nd.ex, 3 * k);
      ey.set(nd.ey, 3 * k);
      this.look[4 * k] = TONE[nd.role];
      this.look[4 * k + 3] = nd.round;
    }
    this.geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, -1, 1, 1, 1], 2));
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geo.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 3));
    this.geo.setAttribute('iEx', new THREE.InstancedBufferAttribute(ex, 3));
    this.geo.setAttribute('iEy', new THREE.InstancedBufferAttribute(ey, 3));
    this.attr = new THREE.InstancedBufferAttribute(this.look, 4);
    this.geo.setAttribute('iLook', this.attr);
    this.geo.instanceCount = n;
    this.mat = nodeMaterial(true, STRENGTH, this.clock);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1001;
    this.mesh.raycast = noPick;
    this.mesh.visible = n > 0;
    this.hiddenMat = nodeMaterial(false, STRENGTH * HIDDEN_PLATE, this.clock);
    const hidden = new THREE.Mesh(this.geo, this.hiddenMat);
    hidden.frustumCulled = false;
    hidden.renderOrder = 1000;
    hidden.raycast = noPick;
    hidden.visible = n > 0;
    this.mesh.add(hidden);
  }

  set(draw: PowerDraw): void {
    for (let k = 0; k < this.n; k++) {
      this.look[4 * k + 1] = draw.nodeLevel[k] ?? 0;
      this.look[4 * k + 2] = draw.nodeState[k] ?? 0;
    }
    this.attr.needsUpdate = true;
  }

  frame(clock: number): void {
    this.clock.value = clock;
  }

  get count(): number {
    return this.n;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    this.hiddenMat.dispose();
  }
}
