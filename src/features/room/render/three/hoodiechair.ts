// The chair's stand-in solids the hoodie is baked over (`hoodiecloth.ts`). They follow `chair3d.ts`.
import { capsule, floor, slab, slabAt, union } from '@/core/render/three/cloth/solid';
import type * as solidTypes from '@/core/render/three/cloth/solid';

// ---- the chair (chair3d.ts): the back group at (0, 540, 255), leaning back 0.16 rad (its top away from the sitter) ----
const LEAN = 0.16;
export const CL = Math.cos(LEAN);
export const SL = Math.sin(LEAN);
export const BY = 540;
export const BZ = 255;

/** The backrest in its own frame: the frame ring (a squircle on a 13 mm tube, wider at the top, bowed back at its sides), the mesh in it, the lumbar pad. */
function backrest(x: number, y: number, z: number): number {
  const yy = Math.min(1, Math.max(0, (y - 60) / 380)),
    hx = 198 + 22 * yy,
    e = Math.min(1, Math.abs(x) / hx);
  return Math.min(
    slabAt(x, y - 250, z - 30 * e * e, hx + 13, 203, 13, 90, 13),
    slabAt(x, y - 250, z - 8, 205, 175, 9, 70, 6),
    slabAt(x, y - 150, z + 6, 150, 30, 11, 10, 10),
  );
}

/** The chair's stand-ins: the backrest, the seat's cushion and shell, the spine, the armrests, the floor. */
export const CHAIR: solidTypes.Sdf = union(
  (x, y, z) => {
    const dy = y - BY,
      dz = z - BZ;
    return backrest(x, dy * CL + dz * SL, -dy * SL + dz * CL);
  },
  (x, y, z) => slabAt(x, z + 5, y - 505, 245, 235, 40, 60, 32),
  slab(0, 458, 0, 235, 11, 225, 8),
  slab(0, 470, 200, 35, 20, 60, 10),
  capsule([0, 470, 255], [0, 600, 300], 22),
  ...[-1, 1].flatMap((s) => [
    slab(s * 268, 662, 0, 36, 14, 125, 12),
    capsule([s * 262, 440, 40], [s * 268, 650, 20], 18),
    capsule([s * 120, 440, 40], [s * 262, 440, 40], 14),
  ]),
  floor(0),
);
