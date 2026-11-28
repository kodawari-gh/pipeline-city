// The Low city's facade (`lowfacade.ts`): its numbers, shared by the baked map (`lowmaps.ts`) and the shader.
import { STYLES } from './plan';

/** The atlas: CELLS × CELLS cells of CELL texels; a cell is one bay across and one storey up, its outer EDGE texels the wall's frame (so the cells meet unseen). */
export const CELLS = 8,
  CELL = 32,
  SIZE = CELLS * CELL,
  EDGE = 2;
/** The atlas's anisotropic taps (the renderer clamps them to its maximum). */
export const LOW_ANISO = 2;
/** Night walls: the day albedo times this tint at full night. Cool and dark, as base's unlit walls read (a warm grey reads brown under the lamps). */
export const LOW_NIGHT_WALL: readonly [number, number, number] = [0.36, 0.44, 0.58];
/** By day a glass pane takes its building's raw tint (linear) times this, lit as base's glass is; the frame keeps the tower's own colour. */
export const LOW_DAY_GLASS = 1.5;
/** By day a pane far off (past `LOW_FAR`) is its building's tint times this (the dark room behind the glass), and over it the sky it mirrors:
 * the horizon's colour through High's mirror tint (`mirrorK`: grey on plain glass, the tint on a coated one, white at a grazing look), times
 * `LOW_FAR_MIRROR`. So a far curtain wall reads pale teal, blue-grey or grey by its own glass, as High's does, not as a dark slate box. */
export const LOW_FAR_GLASS = 0.3;
export const LOW_FAR_MIRROR = 0.34;
/** Far walls (m from the eye): from `near` to `far` a punched wall's glass goes from the atlas's panes to High's analytic window (a bay and
 * a storey each), by day and at night (its lit rooms sit in it), and by day its pane mirrors the sky. Past `far` at night no window texel
 * is read: the albedo is the map's mean (the top mip). */
export const LOW_FAR = { near: 150, far: 300 };
/** A wall's window details (its edge, its lites, its cover, a zone's or a floor's lit state) go to their means by the pixel's share of a bay
 * or a storey, as High's do; Low scales that share by this. High draws the city at twice the screen and Low at 0.75 of it, so one Low pixel
 * is about 2.7 of High's: unscaled, a far tower's lit floors and rows would go to a flat mean at a third of High's range. At 0.5 they hold to
 * about two Low pixels a storey, no finer, so no pixel picks a lit or a dark window (no speck). */
export const LOW_FW = 0.5;
/** The top mip of a SIZE atlas (a 1×1 texel: the map's mean). */
export const LOW_TOP_MIP = Math.log2(SIZE);
/** The atlas's window in its cell (a fraction of the bay across and the storey up; each facade maps its own share onto it), and its lites: three across, two up. */
export const WIN = { u0: 0.19, u1: 0.81, v0: 0.24, v1: 0.84 },
  COLS = 3,
  ROWS = 2;
/** A band's ribbon (`STYLES.band`): its window across the bay and up the storey, from its sill, on High's grid (the facade's own uv), so
 * each window, its curtain and its room are High's. Behind it, rooms as High's (`lowRibLight`); the ground floor is High's shops. */
export const RIB_WIN = STYLES.band.win;
/** A ribbon's lites: slim dark mullions about this far apart (m), as High's. */
export const RIB_LITE = 1.2;
/** A ribbon's frame tone (times the tower's colour): this lambert's lit wall then reads as High's lit beige (sRGB about 147, 144, 138). */
export const RIB_FRAME: readonly [number, number, number] = [0.72, 0.7, 0.68];
/** By day a ribbon's glass is its building's tint times this: the dark room behind a half-mirror, as base's reads (a curtain wall's glass
 * mirrors the sky: `LOW_DAY_GLASS`). Its curtains and blinds add their fabric times `RIB_FABRIC`, seen through the same mirror. */
export const LOW_RIB_GLASS = 0.26;
export const RIB_FABRIC = 0.13;
/** A wall's lit rooms at night (a ribbon's or a punched wall's) times this: High's lit window (sRGB about 79, 64, 48) under this lambert's emissive. */
export const RIB_LIT = 1.3;
/** The city's lamps the buildings take their light from at Low: the view's eight PointLights, here as an analytic term. */
export const LOW_LAMPS = 8;
/** The lamps' reach (the view's PointLight distance). */
export const LAMP_REACH = 45;
