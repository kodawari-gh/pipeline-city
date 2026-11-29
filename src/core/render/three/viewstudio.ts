// What the showcase viewer (`viewer.ts`) and a shop tile's still (`still.ts`) do with a part and their studio: ready it, light it, dispose it.
import { CanvasTexture, NoColorSpace } from 'three';
import type * as threeTypes from 'three';
import type * as frameTypes from './viewframe';

/**
 * What a node of the part may carry in its userData: work before each render (`H`: the view's height in device pixels), its own disposal,
 * and `open`: show the part as from up close (a CPU's die under its lid). A shop tile's still opens it, so each part's tile tells it apart.
 */
export interface PartHooks {
  frame?: (cam: threeTypes.PerspectiveCamera, H: number) => void;
  dispose?: () => void;
  open?: () => void;
}

function isHooked(data: object): data is PartHooks {
  return ('frame' in data && Boolean(data.frame)) || ('dispose' in data && Boolean(data.dispose));
}

/** Ready a part for the studio: every node casts a shadow. Returns the hooks its nodes carry. */
export function readyPart(o: threeTypes.Object3D): PartHooks[] {
  const hooks: PartHooks[] = [];
  o.traverse((n) => {
    n.castShadow = true;
    if (isHooked(n.userData)) {
      hooks.push(n.userData);
    }
  });
  return hooks;
}

/** A soft round fade for the floor's alpha: solid under the part, gone at the rim, so the floor has no edge to see. */
export function floorFade(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) {
    throw new Error('no 2D context for the floor fade');
  }
  const ramp = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  ramp.addColorStop(0, '#fff');
  ramp.addColorStop(0.5, '#fff');
  ramp.addColorStop(1, '#000');
  g.fillStyle = ramp;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = NoColorSpace;
  return t;
}

const isMesh = (n: threeTypes.Object3D): n is threeTypes.Mesh => 'isMesh' in n && n.isMesh === true;
const isTexture = (v: unknown): v is threeTypes.Texture => typeof v === 'object' && v !== null && 'isTexture' in v;

function disposeMaterial(m: threeTypes.Material): void {
  const values: unknown[] = Object.values(m);
  for (const v of values) {
    if (isTexture(v)) {
      v.dispose();
    }
  }
  m.dispose();
}

/** Dispose the geometry, materials and textures of every mesh under `o`. */
export function disposeTree(o: threeTypes.Object3D): void {
  o.traverse((n) => {
    if (!isMesh(n)) {
      return;
    }
    n.geometry.dispose();
    for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
      disposeMaterial(m);
    }
  });
}

/** Light a part. */
export function placeStudio(
  rig: { floor: threeTypes.Mesh; key: threeTypes.DirectionalLight; rim: threeTypes.DirectionalLight },
  { size, centre }: frameTypes.Part,
): void {
  const { floor, key, rim } = rig;
  const r = Math.max(size.x, size.y, size.z, 1);
  floor.scale.setScalar(r * 1.5);
  floor.position.set(centre.x, centre.y - size.y / 2 - r * 0.01, centre.z);
  key.position.set(centre.x + r * 1.5, centre.y + r * 2, centre.z + r * 1.2);
  key.target.position.copy(centre);
  const s = r * 1.6;
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: r * 8 });
  key.shadow.camera.updateProjectionMatrix();
  // flat panels shade themselves without a bias (stripes across a side panel)
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = r * 0.004;
  rim.position.set(centre.x - r * 2, centre.y + r, centre.z - r * 1.5);
  rim.target.position.copy(centre);
}
