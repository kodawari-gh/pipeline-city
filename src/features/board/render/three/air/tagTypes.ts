// What an air tag says and where the view it hangs over lies (airtags.ts).
import type * as powerscale from '@/core/render/three/powerscale';

/** `heat`: a temperature; `watts`: a draw (the power lens); `warn`: something wrong; `dim`: a hint; `net`: a link's speed (the network lens); `limit`: the slowest link, or a link that needs care. */
type TagTone = 'heat' | 'warn' | 'dim' | 'watts' | 'net' | 'limit';

export interface AirTag {
  id: string;
  /** World point the tag hangs from (x east, y up, z toward the viewer). */
  at: [number, number, number];
  text: string;
  tone: TagTone;
  /** A temperature the tag follows: a small arrow shows while it climbs or falls. */
  tempC?: number;
  /** Which side of `at` the pill sits: centred (default), growing to the right, or to the left. */
  anchor?: 'c' | 'l' | 'r' | undefined;
  /** A scale in place of words: a bar of the palette with the values at its two ends (foot and top), in °C on the thermal scale, in W on the power scale (`unit`). */
  scale?: readonly [number, number];
  /** What `scale` counts: degrees (default) or watts. */
  unit?: 'C' | 'W';
  /** The pill sits right under the pill of this tag (left edges together), when that one is placed. */
  under?: string;
  /** A detail: the power lens leaves it out while the machine is small on the screen (the room's view), so the overview keeps only the main words. */
  minor?: boolean;
  /** The power lens: what the node does with power (a chip of its colour starts the pill): it brings it in (source), hands it on (hub) or uses it. */
  role?: powerscale.Role;
  /** The legend in place of words (the chips and their names): `true` the three roles of the power lens, `'net'` the two ways data goes in the network lens. */
  legend?: boolean | 'net';
}

/** The canvas rect in CSS px. `minTop`: the lowest a pill may sit (the foot of the HUD bar: a label under the bar cannot be read). */
export interface TagView {
  left: number;
  top: number;
  width: number;
  height: number;
  minTop?: number;
}
