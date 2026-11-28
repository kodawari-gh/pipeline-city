// What is inside a block of the die (docs/DIE.md "Inside the blocks"): the symbol an engineer would draw for the part, not a field of identical
// cells. A register is a row of hex digits, a multiplexer a trapezoid with its inputs, an adder a circle with a plus, an ALU the notched
// trapezoid, a multiplier a triangle of partial products, the decoder the instruction's fields and the control lines it raises.
// Pure drawing into a Graphics (and a callback for the few labels), so it is testable and the far view never pays for it.

export { aluPoly, CONTROL_LINES, glyphKit, pcDigits, WORD_FIELDS, type Put } from './blockkit';
export { glyph } from './blockglyph';
export { controlsOf, glyphLive, type LiveGlyph } from './blocklive';
export { slotsOf } from './blockslots';
export { glyphArea, hasSymbol } from './glyphgeom';
