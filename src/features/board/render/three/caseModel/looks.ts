// Each kind's look (case3d.ts): its materials, its shape and the sizes the shape takes.
import { AddEquation, CustomBlending, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { CASE_CUTS } from '@/features/room/render/shell/casedecor';
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import { mat } from '@/core/render/three/materials';
import { brushed, grain, NONE, tiled } from '../casekit3d';

export interface CaseLook {
  body: number;
  rough: number;
  metal: number;
  inner: number;
  rad: number;
  glass: { tint: number } | null;
  shroud: { body: number; ink: string };
  rgb: boolean;
}

/**
 * Each kind's materials and shape: the body's colour and finish, the inside's tone, how round the body is, the glass (the share of the light
 * through it that its tint takes), the shroud's print.
 */
export const LOOKS: Record<casedecorTypes.CaseKind, CaseLook> = {
  oem: {
    body: 0x2a_2d_32,
    rough: 0.62,
    metal: 0.08,
    inner: 0x2a_2d_32,
    rad: 30,
    glass: null,
    shroud: { body: 0x1d_1e_22, ink: '#5d626d' },
    rgb: false,
  },
  matte: {
    body: 0x17_18_1c,
    rough: 0.88,
    metal: 0.08,
    inner: 0x11_12_15,
    rad: 80,
    glass: { tint: 0.5 },
    shroud: { body: 0x15_16_1a, ink: '#5d626d' },
    rgb: false,
  },
  gamer: {
    body: 0x1d_22_32,
    rough: 0.38,
    metal: 0.55,
    inner: 0x12_16_21,
    rad: 56,
    glass: { tint: 0.12 },
    shroud: { body: 0x1b_20_30, ink: '#c9ced6' },
    rgb: true,
  },
  show: {
    body: 0x1d_1e_22,
    rough: 0.4,
    metal: 0.6,
    inner: 0x0c_0d_10,
    rad: 20,
    glass: { tint: 0.25 },
    shroud: { body: 0x1a_1c_21, ink: '#d8dce4' },
    rgb: true,
  },
};

/** The gaming case's top front corner is cut at 45 degrees and carries a mesh cap. */
export const GAMER_CAP = 360;
/** The Mini's plastic front: how far it reaches back over the side, from the front edge. */
export const OEM_BEZEL = 170;

/** The corners each kind cuts off its outline. */
export const OUTLINE_CUTS: Record<casedecorTypes.CaseKind, casedecorTypes.Cuts> = {
  oem: NONE,
  matte: NONE,
  gamer: [0, GAMER_CAP, 0, 0],
  show: CASE_CUTS.show,
};

/**
 * The case's materials: its painted body (powder-coated steel has a fine grain, the showcase's graphite is brushed), its inside, and the
 * dark of its openings.
 */
export function caseMats(
  kind: casedecorTypes.CaseKind,
  L: CaseLook,
): Record<'body' | 'inner' | 'dark', MeshStandardMaterial> {
  const finish =
    kind === 'show'
      ? { map: tiled(brushed(), 6, 6) }
      : { bumpMap: tiled(grain(), 24, 24), bumpScale: kind === 'matte' ? 1.4 : 0.6 };
  const body: MeshStandardMaterial = mat(L.body, { roughness: L.rough, metalness: L.metal, ...finish }),
    inner: MeshStandardMaterial = mat(L.inner, { roughness: 0.75, metalness: 0.15 }),
    dark: MeshStandardMaterial = mat(0x05_06_08, { roughness: 0.85 });
  return { body, inner, dark };
}

/**
 * A window's glass: clear, so it adds no light of its own (a pale glass lit by a lamp hung a milky veil over the board), only its reflections
 * (a glass's 4 %, more toward grazing); its tint takes `tint` of the light through it. The reflections add whole (they are not the tint's share).
 */
export function glassMat(tint: number): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0x00_00_00,
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: tint,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
}
