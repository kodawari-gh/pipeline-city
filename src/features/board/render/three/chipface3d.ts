// One live face (chips3d.ts): the plane over a part's baked art, and the drawing of its view's layer on it.
import { AdditiveBlending, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type * as threeTypes from 'three';
import type { Container } from 'pixi.js';
import { DECODE_SRGB, rawSrgb } from '@/core/render/three/artlod';
import type * as artlodTypes from '@/core/render/three/artlod';
import { shareTex } from '@/core/render/three/geometry';
import { seeThrough } from '@/core/render/three/pick';
import { drawLive } from './bake';

/** `nictrace`: a network card's copper, lit (nictrace.ts), on the card's component side; the others are dies. */
export type ChipKind = 'die' | 'gpu' | 'npu' | 'tpm' | 'nic' | 'router' | 'nictrace';

/** Where a face stands: its layout rect at depth `z`, and its card's slot (a card's face only). */
export interface FaceAt {
  rect: artlodTypes.Rect;
  z: number;
  slot?: string | undefined;
  /** A lit copper's fade-in band over the zoom (a card's, with its dies); the network card's by default. */
  band?: readonly [number, number] | undefined;
}

export interface Face extends FaceAt {
  kind: ChipKind;
  parent: threeTypes.Object3D;
  mesh: Mesh;
  mat: MeshBasicMaterial;
  canvas: HTMLCanvasElement | null;
  tex: threeTypes.CanvasTexture | null;
  /** The canvas size the texture was made for, and when the face was last drawn (ms). */
  size: string;
  at: number;
}

/** The face of the `kind` view under `parent`, hidden until it first draws. */
export function makeFace(parent: threeTypes.Object3D, kind: ChipKind, at: FaceAt): Face {
  // (the copper's light is added to the mask under it, as the board's traces are: `BoardLive3D`)
  const light =
    kind === 'nictrace'
      ? {
          blending: AdditiveBlending,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }
      : {};
  const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, ...light });
  const mesh = seeThrough(new Mesh(new PlaneGeometry(1, 1), mat));
  mesh.visible = false;
  parent.add(mesh);
  const { rect, z, slot, band } = at;
  return {
    kind,
    parent,
    rect,
    z,
    mesh,
    mat,
    canvas: null,
    tex: null,
    size: '',
    at: -Infinity,
    ...(slot === undefined || slot === '' ? {} : { slot }),
    ...(band ? { band } : {}),
  };
}

export function freeFace(f: Face): void {
  f.mesh.removeFromParent();
  f.mesh.geometry.dispose();
  f.tex?.dispose();
  f.mat.dispose();
}

/** Draw `view`'s part `crop` on the face at `px` pixels per unit and show it at `opacity`; false when nothing drew. */
export function paintFace(
  f: Face,
  view: Container,
  { crop, px, opacity }: { crop: artlodTypes.Rect; px: number; opacity: number },
): boolean {
  f.canvas ??= document.createElement('canvas');
  const { canvas } = f;
  const got = drawLive(view, { frame: crop, px }, canvas);
  if (!got) {
    return false;
  }
  const size = `${canvas.width}x${canvas.height}`;
  if (!f.tex || f.size !== size) {
    f.tex?.dispose();
    f.tex = shareTex(rawSrgb(canvas));
    f.mat.map = f.tex;
    f.mat.defines = { ...DECODE_SRGB };
    f.mat.needsUpdate = true;
    f.size = size;
  }
  // the drawing fills the canvas's top left corner (the canvas grows in steps)
  f.tex.repeat.set(got.w / canvas.width, got.h / canvas.height);
  f.tex.offset.set(0, 1 - got.h / canvas.height);
  f.tex.needsUpdate = true;
  f.mesh.position.set(crop.x + crop.w / 2, -(crop.y + crop.h / 2), f.z);
  f.mesh.scale.set(crop.w, crop.h, 1);
  f.mat.opacity = opacity;
  f.mesh.visible = true;
  return true;
}
