// The mouse on the desk's mat (`props3d.ts`).
import { Box3, CylinderGeometry, DoubleSide, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { SEG, place, tornDown, tube } from '@/core/render/three/geometry';
import { joinModel, loadModel } from '@/core/render/three/gltf';
import { mat } from '@/core/render/three/materials';
import type { V3 } from '@/core/render/three/rope';
import type { DeskSpot } from './propUnits';

/** The owner's gaming mouse (`res/computer-mouse.zip`, converted to `public/models/mouse.glb`): its buttons at +x, its palm at -x. */
const MOUSE_MODEL = `${import.meta.env.BASE_URL}models/mouse.glb`,
  MOUSE_LEN = 1800;
/** The primitive shell's half sizes. */
const SX = 360,
  SY = 230,
  SZ = 600;

/** The shell's height: flat underneath, higher at the palm (+z, toward the room) than at the nose. */
function lift(y: number, zz: number): number {
  return (y < -0.1 ? -0.1 + (y + 0.1) * 0.15 : y) * (1 + 0.18 * zz);
}

function shellGeo(): SphereGeometry {
  const geo = new SphereGeometry(1, SEG.drum, 16),
    p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = lift(p.getY(i), p.getZ(i));
    p.setXYZ(i, p.getX(i) * (1 + 0.08 * p.getZ(i)), y, p.getZ(i));
  }
  geo.computeVertexNormals();
  return geo;
}

/** The primitive shell with its middle at `at`: a palm-high shell on a flat base, a scroll wheel between its two buttons. */
function primitive([x, y0, z]: V3, shell: threeTypes.Material): Group {
  const prim = new Group(),
    dark = mat(0x2a_2d_32, { roughness: 0.5 });
  const body = place(new Mesh(shellGeo(), shell));
  body.scale.set(SX, SY, SZ);
  body.position.set(x, y0, z);
  prim.add(body);
  const top = (zz: number): number => y0 + lift(Math.sqrt(1 - zz * zz), zz) * SY;
  const wheel = place(new Mesh(new CylinderGeometry(72, 72, 64, SEG.post), dark));
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(x, top(-0.43) - 32, z - 0.43 * SZ);
  prim.add(wheel);
  // the seam between the buttons, before and behind the wheel
  for (const [a, b] of [
    [-0.08, -0.3],
    [-0.56, -0.9],
  ] as const) {
    const pts: V3[] = [];
    for (let k = 0; k <= 4; k++) {
      const zz = a + ((b - a) * k) / 4;
      pts.push([x, top(zz) + 2, z + zz * SZ]);
    }
    prim.add(tube(pts, { r: 9, sides: SEG.thinTube }, dark));
  }
  return prim;
}

/**
 * The model, fitted where the shell is: turned so its buttons face the far side (-z) and its palm the room; its length is the 2D mouse's
 * (`MOUSE.l`, 1800), uniformly scaled, its flat base on the mat. One colour: the shell's, in place of the model's own materials.
 */
function fitted(m: threeTypes.Object3D, [x, y0, z]: V3, shell: threeTypes.Material): threeTypes.Object3D {
  const model = m.clone(true);
  model.rotation.y = Math.PI / 2;
  const box = new Box3().setFromObject(model),
    size = box.getSize(new Vector3()),
    mid = box.getCenter(new Vector3());
  const k = MOUSE_LEN / (size.z || 1),
    base = y0 - 0.1 * SY;
  model.scale.setScalar(k);
  model.position.set(x - mid.x * k, base - box.min.y * k, z - mid.z * k);
  // both sides drawn, the file's faces are not all wound one way
  const skin = shell.clone();
  skin.side = DoubleSide;
  model.traverse((o) => {
    if (o instanceof Mesh) {
      o.material = skin;
      place(o);
    }
  });
  return model;
}

/** When the model comes: `loaded` gets it once it is in, and it joins no sooner than `until` settles. */
export interface MouseLoad {
  loaded?: ((o: threeTypes.Object3D) => void) | undefined;
  until?: Promise<unknown> | undefined;
}

/** Brings the model into `g` in place of the shell `prim`. */
async function bringModel(
  g: Group,
  { prim, at, shell }: { prim: Group; at: V3; shell: threeTypes.Material },
  { loaded, until }: MouseLoad,
): Promise<void> {
  const m = await loadModel(MOUSE_MODEL, until);
  if (!m || tornDown(g)) {
    return;
  }
  const model = fitted(m, at, shell);
  // (a model that comes in after the first draw shows once its programs have linked, and the shell goes with it: `joinModel`)
  joinModel(g, model, {
    prepare: () => {
      loaded?.(model);
    },
    shown: () => {
      prim.visible = false;
    },
    alive: () => !tornDown(g),
  });
}

/**
 * A soft white mouse on the mat: the owner's model, scaled to the shell's length and set on its flat base. Until it loads, and when it fails, the
 * primitive shell stays. `load.loaded` gets the model once it is in (the room gives it its reflections). The model joins no sooner than
 * `load.until` settles (the room's build, which must not see it: `Room3D.make`).
 */
export function mouse({ x, deskY, z }: DeskSpot, load: MouseLoad = {}): Group {
  const g = new Group(),
    shell = mat(0x95_9a_a3, { roughness: 0.6 }),
    at: V3 = [x, -deskY + 40 + 64, z],
    prim = primitive(at, shell);
  g.add(prim);
  void bringModel(g, { prim, at, shell }, load);
  return g;
}
