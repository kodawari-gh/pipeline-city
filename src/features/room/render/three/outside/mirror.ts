// The room's own picture in the window's glass at night (`view.ts`): the room drawn from the eye mirrored in the glass, cut off at the glass's
// plane (the camera's near plane tilted to lie on it, so what stands behind the glass does not get in the way), small and in the frame's light.
// Only what glows is in it (`glowOnly`): the lamps, the screen and the LEDs, not the surfaces they light. The window's quad lays it faintly
// over the city. What does not glow draws black, so a plain black material takes its place: a tenth of the shading, and its draws sort together.
import {
  BackSide,
  DoubleSide,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  Light,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NormalBlending,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  SkinnedMesh,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import type * as threeTypes from 'three';
import { startPrograms, startShadowPrograms } from '@/core/render/three/compile';
import type * as compileTypes from '@/core/render/three/compile';
import { isMesh } from './parts';

/** The picture's size, as a share of the frame's: it is blurred anyway. */
const SCALE = 0.5;

/** The brightest a glow is in the picture: the window's quad lifts what passes its threshold, and a lamp's own brightness would show as a white blot. */
const GLOW_CAP = 0.08;

/** Opaque and drawn the usual way: no see-through, cut-out or special depth. */
const solid = (s: threeTypes.MeshStandardMaterial): boolean =>
  !s.transparent &&
  s.alphaTest === 0 &&
  !s.alphaHash &&
  !s.alphaToCoverage &&
  s.blending === NormalBlending &&
  s.visible &&
  s.colorWrite &&
  s.depthWrite &&
  s.depthTest &&
  !(s instanceof MeshPhysicalMaterial && s.transmission !== 0);

/** Its shape and its depth are its geometry's: nothing moves, cuts or turns them. */
const plainShape = (o: Mesh, s: threeTypes.MeshStandardMaterial): boolean =>
  s.side !== BackSide &&
  s.shadowSide === null &&
  !s.polygonOffset &&
  !s.wireframe &&
  (s.clippingPlanes?.length ?? 0) === 0 &&
  !s.displacementMap &&
  !(o instanceof SkinnedMesh) &&
  !o.geometry.morphAttributes.position;

/** The kinds of mesh a black must suit, each with a program of its own: plain, instanced, instanced with its colours. */
const KINDS = 3;
const kindOf = (o: Mesh): number => {
  if (!(o instanceof InstancedMesh)) {
    return 0;
  }
  return o.instanceColor ? 2 : 1;
};

/** The black that stands in for mesh `o` and its material `m`. */
function blackFor(blacks: readonly threeTypes.Material[], o: Mesh, m: threeTypes.Material): threeTypes.Material {
  const black = blacks[(m.side === DoubleSide ? KINDS : 0) + kindOf(o)];
  if (!black) {
    throw new Error('no black for this kind of mesh');
  }
  return black;
}

/** Any object that draws with materials (a mesh, a line, points, a sprite). */
const isDrawn = (o: threeTypes.Object3D): o is threeTypes.Object3D & Pick<Mesh, 'material'> =>
  'material' in o && Boolean(o.material);

/** Lit by the room's environment: a standard material (or a physical one). */
const isStandard = (m: threeTypes.Material): m is threeTypes.MeshStandardMaterial =>
  'envMapIntensity' in m && m.envMapIntensity !== undefined;

/**
 * Turns off all that lights the room (its lights, its light maps, its environment), holds each glow to `GLOW_CAP`, and gives back what turns
 * it all on again. The glass, far darker than the room it mirrors, shows only what glows, faintly: the lamps, the screen, the LEDs. Lit, the
 * room's surfaces would come through the window's lift as flat pale shapes (a chrome hook, the hoodie, a lamp's pool on the wall). Only
 * uniforms change, so no shader compiles again. A mesh that only hides what is behind it (`hidesOnly`) takes its black (`blacks`) meanwhile.
 */
export function glowOnly(scene: threeTypes.Scene, blacks: readonly threeTypes.Material[]): () => void {
  const lights: [threeTypes.Light, number][] = [],
    mats: [threeTypes.MeshStandardMaterial, number, number, number][] = [],
    seen = new Set<threeTypes.Material>(),
    hid: [Mesh, threeTypes.Material][] = [];
  scene.traverse((o) => {
    if (o instanceof Light) {
      lights.push([o, o.intensity]);
      o.intensity = 0;
      return;
    }
    if (!isDrawn(o)) {
      return;
    }
    const m = o.material;
    if (!Array.isArray(m) && isMesh(o) && isStandard(m) && hidesOnly(o, m)) {
      hid.push([o, m]);
      o.material = blackFor(blacks, o, m);
      return;
    }
    for (const s of Array.isArray(m) ? m : [m]) {
      if (seen.has(s) || !isStandard(s)) {
        continue;
      }
      seen.add(s);
      mats.push([s, s.envMapIntensity, s.lightMapIntensity, s.emissiveIntensity]);
      s.envMapIntensity = 0;
      s.lightMapIntensity = 0;
      s.emissiveIntensity = glowIn(s.emissive, s.emissiveIntensity);
    }
  });
  const env = scene.environmentIntensity;
  scene.environmentIntensity = 0;
  return () => {
    for (const [l, i] of lights) {
      l.intensity = i;
    }
    for (const [s, e, lm, g] of mats) {
      s.envMapIntensity = e;
      s.lightMapIntensity = lm;
      s.emissiveIntensity = g;
    }
    for (const [o, x] of hid) {
      o.material = x;
    }
    scene.environmentIntensity = env;
  };
}

/**
 * Lit by nothing, does this mesh draw just what a plain opaque black does: no glow, no see-through or cut-out shape, no change to its shape or
 * its depth? A shadow due is drawn inside the picture's render, so the black must also cast the same depth (`shadowSide`).
 */
function hidesOnly(o: Mesh, s: threeTypes.MeshStandardMaterial): boolean {
  return (
    (s.emissiveIntensity === 0 || (s.emissive.r === 0 && s.emissive.g === 0 && s.emissive.b === 0)) &&
    solid(s) &&
    plainShape(o, s)
  );
}

/** A glow's strength in the picture: its own, or less, so that its brightest channel is `GLOW_CAP`. */
function glowIn({ r, g, b }: threeTypes.Color, k: number): number {
  const top = Math.max(r, g, b) * k;
  return top > GLOW_CAP ? (k * GLOW_CAP) / top : k;
}

/** The glass's plane: a point on it, and its normal toward the room. */
interface Glass {
  at: Vector3;
  n: Vector3;
}

/** The eye, the glass it looks into, and the frame's size. */
interface GlassView extends Glass {
  camera: PerspectiveCamera;
  fw: number;
  fh: number;
}

export class GlassMirror {
  /** From a world point to its uv in the picture (divide by w). */
  readonly uvOf = new Matrix4();
  target: WebGLRenderTarget | null = null;
  private readonly cam = new PerspectiveCamera();
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly q = new Vector4();
  private readonly eye = new Vector3();
  private readonly dir = new Vector3();
  private readonly up = new Vector3();
  private readonly look = new Vector3();
  /** A black for each kind of mesh, front sided and then double sided: one program each, so a mesh's turn does not look its program up again. */
  private readonly blacks = [FrontSide, DoubleSide].flatMap((side) =>
    Array.from({ length: KINDS }, () => new MeshBasicMaterial({ color: 0, side })),
  );

  /**
   * Starts linking the blacks' programs (`compile.ts`), and their depth programs (the room's shadow due is drawn in the picture's render, with the
   * blacks as the casters), for the room's `scene`, whose lights are in their keys.
   */
  startPrograms(r: threeTypes.WebGLRenderer, scene: threeTypes.Scene): compileTypes.Program[] {
    const root = new Group(),
      g = new PlaneGeometry(1, 1);
    for (const [i, m] of this.blacks.entries()) {
      const kind = i % KINDS,
        o = kind ? new InstancedMesh(g, m, 1) : new Mesh(g, m);
      if (kind === 2 && o instanceof InstancedMesh) {
        o.instanceColor = new InstancedBufferAttribute(new Float32Array(3), 3);
      }
      o.castShadow = true;
      root.add(o);
    }
    const out = [
      ...startPrograms(r, root, { cam: this.cam, scene }),
      ...startShadowPrograms(r, scene, { cam: this.cam, root }),
    ];
    g.dispose();
    return out;
  }

  /** Draw the room as the glass (a plane through `at`, its normal `n` toward the room) shows it to `camera`. False when the eye is behind the glass. */
  draw(renderer: threeTypes.WebGLRenderer, scene: threeTypes.Scene, { camera, at, n, fw, fh }: GlassView): boolean {
    const { cam, eye } = this;
    camera.getWorldPosition(eye);
    const side = eye.clone().sub(at).dot(n);
    if (side <= 0) {
      return false;
    }
    this.mirrorCamera(camera, { at, n }, side);
    this.clipTo({ at, n });
    const w = Math.max(1, Math.round(fw * SCALE)),
      h = Math.max(1, Math.round(fh * SCALE));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(w, h, { type: HalfFloatType });
    }
    renderer.setRenderTarget(this.target);
    renderer.clear();
    const lit = glowOnly(scene, this.blacks);
    renderer.render(scene, cam);
    lit();
    return true;
  }

  /** Place the camera where the eye is mirrored in the glass, `side` in front of it, and set the picture's uv matrix. */
  private mirrorCamera(camera: PerspectiveCamera, { at, n }: Glass, side: number): void {
    const { cam, eye, dir, up, look } = this;
    camera.getWorldDirection(dir);
    up.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(cam.quaternion));
    // the eye, where it looks and which way is up, each mirrored in the glass
    cam.position.copy(eye).addScaledVector(n, -2 * side);
    look.copy(eye).add(dir);
    look.addScaledVector(n, -2 * look.clone().sub(at).dot(n));
    cam.up.copy(up).addScaledVector(n, -2 * up.dot(n));
    cam.lookAt(look);
    cam.near = camera.near;
    cam.far = camera.far;
    cam.layers.mask = camera.layers.mask;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    this.uvOf
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse);
  }

  /** The near plane tilted onto the glass (Lengyel's oblique projection). */
  private clipTo({ at, n }: Glass): void {
    const { cam, plane, clip, q } = this;
    plane.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = cam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1;
    p[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  dispose(): void {
    this.target?.dispose();
    for (const m of this.blacks) {
      m.dispose();
    }
  }
}
