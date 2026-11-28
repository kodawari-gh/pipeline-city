// The rings on the open sockets of the power lens (`flows.ts`).
import * as THREE from 'three';
import type { PowerShape } from './net';
import { RING_FRAG, RING_VERT } from './shaders';

/** The lens's meshes are never picked. */
const noPick = (): void => {
  // nothing to hit
};

/** The rings on the sockets of cables that are out: one billboard each, drawn while open. */
export class Rings {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly uniforms = { uPixel: { value: 0.002 }, uClock: { value: 0 } };
  private readonly open: Float32Array;
  private readonly attr: THREE.InstancedBufferAttribute;

  constructor(shape: PowerShape) {
    const n = shape.rings.length,
      ring = new Float32Array(4 * n);
    for (const [i, r] of shape.rings.entries()) {
      ring.set([r.at[0], r.at[1], r.at[2], r.r], 4 * i);
    }
    this.geo.setAttribute('corner', new THREE.Float32BufferAttribute([-1, -1, 1, -1, -1, 1, 1, 1], 2));
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geo.setAttribute('iRing', new THREE.InstancedBufferAttribute(ring, 4));
    this.open = new Float32Array(Math.max(1, n));
    this.attr = new THREE.InstancedBufferAttribute(this.open, 1);
    this.geo.setAttribute('iOpen', this.attr);
    this.geo.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1004;
    this.mesh.raycast = noPick;
    this.mesh.visible = n > 0;
  }

  set(open: Uint8Array): void {
    this.open.set(open);
    this.attr.needsUpdate = true;
  }

  frame(pixel: number, clock: number): void {
    this.uniforms.uPixel.value = pixel;
    this.uniforms.uClock.value = clock;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
