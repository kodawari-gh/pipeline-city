// The kit the 3D cases are built from (case3d.ts, casedetail3d.ts): outlines with rounded or chamfered corners, slabs extruded from them along
// z (the side) or along x (the rear and front walls, with their openings), decals on any face, and the painted sheets (perforations, brushed
// metal, badges). Shapes are drawn in the layout (y down) and come out in the world (y up), z out of the wall. The kit's parts are in `casekit/`.

export { CASE_FRONT as FRONT } from '@/features/room/render/three/roomplan';
/** The outer side panel's thickness: it closes the body's open side, its face at `FRONT`. */
export const SIDE_T = 36;
export const hex = (s: string): number => Number.parseInt(s.slice(1, 7), 16);

export {
  clipY,
  coarse,
  flatSlot,
  grow,
  NONE,
  outlinePts,
  shapeOf,
  wallCircle,
  wallPt,
  type Span,
} from './casekit/outline';
export { decal, decalTop, decalX, plateY, ring, slab, slabWithOpening, wallX } from './casekit/slabs';
export { pads, rivets, screws, thumbscrews, turned, type Facing, type Spot } from './casekit/fixings';
export { perforated, perforatedFlatRun, perforation, perfMat, tex, tiled } from './casekit/sheets';
export { badgeTex, brushed, debossMat, grain } from './casekit/maps';
export { foldCaseLooks } from './casekit/looks';
