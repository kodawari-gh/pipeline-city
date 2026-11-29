// What is inside a block of the AI card's die (docs/ACCEL.md "NPU internal view", docs/DIE.md "Inside the blocks"): the schematic an engineer would draw
// for the part, drawn with the CPU die's own tools (`glyphKit`) so the two read as one family. The link is a ladder of lanes, the control block the
// registers the CPU writes, the descriptor queue the list being run with its current row, the tile registers four small K x K tiles, the array the
// K x K multiply-accumulate cells with the activations coming in from the west and the weights from the north (data pulses right and down), the bias
// and relu stage the row-wise add and max(0, x) the results pass on the way out, card memory a ruler with the windows a step reads and writes. Pure
// drawing into a Graphics (and a callback for the few labels); the rectangles the live layer lights are the `*Geom` functions of npugeom.ts, shared by
// the drawing, by `npuLive` and by the hover table (the cells of the array have an id each).

export { npuGlyphArea, hostGeom, ctlGeom, descGeom, tilesGeom, arrayGeom, memGeom, cellsOfRange } from './npugeom';
export { regionsOf, cellKind } from './npuregions';
export type { RegionEntry } from './npuregions';
export { ctlRowOf, operand, wavefront } from './npushow';
export type { NpuShow, NpuStepShow, NpuLive } from './npushow';
export { npuGlyph } from './npusymbols';
export { npuLive } from './npulive';
