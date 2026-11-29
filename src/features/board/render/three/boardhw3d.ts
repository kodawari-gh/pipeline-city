// The board's hardware that stands up off the flat PCB, shared by the live board (machine3d.ts) and the showcase (showcase.ts): the rear I/O
// (where each port sits in the shield, the connectors behind it and their cover by the tier's skin), and the slot hardware (PCIe armour and
// latches, the CPU socket's load frame and lever). The builders: `boardHw/`.
export { ioCover } from './boardHw/cover';
export { IO_EXTRA, IO_HALF, IO_Z, fitted, legacyIo } from './boardHw/ports';
export type { IoFeatures } from './boardHw/ports';
export { ioShells, ioStacks } from './boardHw/shells';
export { LEVER_OPEN, slotHardware } from './boardHw/slots';
