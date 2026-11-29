// The levels of detail of the 2D art (`artlod.ts`): the rect it covers, the tiles a rect splits into, and the level a screen needs.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Draw the art inside `frame` (layout units) at `px` texture pixels per unit. Null while the baker is not ready (the job is tried again). */
export type Bake = (frame: Rect, px: number) => HTMLCanvasElement | null;

/** The widest tile, in texture pixels. */
export const TILE_PX = 2048;

/** The tiles a rect splits into at `px` texture pixels per unit, none wider or taller than `tile` pixels. */
export function tilesOf(r: Rect, px: number, tile = TILE_PX): Rect[] {
  const nx = Math.max(1, Math.ceil((r.w * px) / tile)),
    ny = Math.max(1, Math.ceil((r.h * px) / tile));
  const out: Rect[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      out.push({ x: r.x + (i * r.w) / nx, y: r.y + (j * r.h) / ny, w: r.w / nx, h: r.h / ny });
    }
  }
  return out;
}

/** Screen pixels per layout unit at distance `d` (a perspective camera, vertical fov in degrees, viewport `H` pixels high): the 2D renderer's zoom. */
export const screenPx = (d: number, fov: number, H: number): number =>
  H / (2 * Math.max(1, d) * Math.tan((fov * Math.PI) / 360));

/**
 * The art's density at each level of the graphics settings (`textures`), as a share of what the screen needs (`ArtSurface.update`'s `dpr` is the
 * pixel ratio times it); level 2 is the tuned look. The board's view and the Build my PC stage both apply it.
 */
export const TEXTURE_LEVELS = [0.5, 0.75, 1, 1.5];

/** The level to show for a screen that needs `need` pixels per unit: the first dense enough (a little under is fine), else the top one. */
export function levelFor(levels: readonly number[], need: number): number {
  const i = levels.findIndex((l) => l >= need * 0.8);
  return i === -1 ? levels.length - 1 : i;
}
