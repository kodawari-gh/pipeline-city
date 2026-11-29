// The outline of the picked part (a pass of `post.ts`'s chain).
import { InstancedMesh, Mesh, Scene } from 'three';
import type * as threeTypes from 'three';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';

/** Is it drawn? Its own flag and all those above it. */
const shown = (o: threeTypes.Object3D): boolean => {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }
  return true;
};

const isMesh = (o: threeTypes.Object3D): o is Mesh => o instanceof Mesh;
const isInstanced = (m: Mesh): m is InstancedMesh => m instanceof InstancedMesh;

/** A stand-in for a picked mesh, in the outline's own small scene. It shares the mesh's matrix, so it follows without an update of its own. */
function standIn(m: Mesh): Mesh {
  const c = isInstanced(m) ? new InstancedMesh(m.geometry, m.material, 0) : new Mesh(m.geometry, m.material);
  c.matrixWorld = m.matrixWorld;
  c.matrixAutoUpdate = false;
  c.matrixWorldAutoUpdate = false;
  c.frustumCulled = false;
  return c;
}

/**
 * The outline without a scene draw. The stock pass draws all that is not picked into a depth buffer, then hides the whole scene to draw the picked
 * meshes. Here its scene holds only stand-ins for them, so the first draw is empty, and the mask compares them with the depth the scene already left.
 */
export class PickOutline extends OutlinePass {
  private readonly standIns = new WeakMap<Mesh, Mesh>();

  constructor(size: threeTypes.Vector2, camera: threeTypes.PerspectiveCamera, depth: threeTypes.DepthTexture) {
    super(size, new Scene(), camera);
    const mask = this.prepareMaskMaterial;
    mask.uniforms['sceneDepth'] = { value: depth };
    // the picked part is in this depth too: the small margin keeps its own surface from reading as hidden behind itself
    mask.fragmentShader = `#include <packing>
      varying vec4 vPosition;
      varying vec4 projTexCoord;
      uniform sampler2D sceneDepth;
      uniform vec2 cameraNearFar;
      void main() {
        float depth = texture2DProj(sceneDepth, projTexCoord).r;
        float viewZ = -perspectiveDepthToViewZ(depth, cameraNearFar.x, cameraNearFar.y);
        gl_FragColor = vec4(0.0, -vPosition.z > viewZ * 1.001 ? 1.0 : 0.0, 1.0, 1.0);
      }`;
    this.renderTargetDepthBuffer.setSize(1, 1);
    // the information colour (docs/art-style.md): a thin cyan edge, a dim one where the part is hidden, no glow and no pulse
    this.visibleEdgeColor.set(0x3b_e3_ff);
    this.hiddenEdgeColor.set(0x0d_44_52);
    this.edgeStrength = 1.5;
    this.edgeGlow = 0;
    this.pulsePeriod = 0;
    this.enabled = false; // (it runs only while something is picked)
  }

  override setSize(w: number, h: number): void {
    super.setSize(w, h);
    this.renderTargetDepthBuffer.setSize(1, 1);
  }

  /** Outline these (meshes, or groups of them), as they stand this frame. */
  pick(objects: threeTypes.Object3D[]): void {
    const meshes: Mesh[] = [];
    for (const o of objects) {
      if (shown(o)) {
        o.traverseVisible((m) => {
          if (isMesh(m)) {
            meshes.push(m);
          }
        });
      }
    }
    const stage = this.renderScene;
    stage.clear();
    this.selectedObjects = meshes.map((m) => {
      let c = this.standIns.get(m);
      if (!c) {
        this.standIns.set(m, (c = standIn(m)));
      }
      c.geometry = m.geometry;
      c.material = m.material;
      if (isInstanced(m) && isInstanced(c)) {
        c.instanceMatrix = m.instanceMatrix;
        c.count = m.count;
      }
      stage.add(c);
      return c;
    });
  }
}
