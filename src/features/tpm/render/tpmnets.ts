// The TPM module's netlist (`tpmcopper.ts` re-exports it): the chip's pins, the header's contacts and the copper's sizes.
import { must } from '../../board/render/layout/geoBase';

/**
 * The chip's pins, pin 1 first: the TCG PC Client LPC TPM in TSSOP-28, as the SLB 9635 (TPM 1.2) and 9665 (TPM 2.0) have them. CLKRUN# is tied
 * low (the module never stops the clock) and the test inputs to ground; the NC pins have no copper.
 */
export const TPM_PINS = [
  'NC',
  'NC',
  'NC',
  'GND',
  'VSB',
  'GPIO',
  'PP',
  'TESTI',
  'TESTBI',
  'VDD',
  'GND',
  'NC',
  'NC',
  'NC',
  'CLKRUN#',
  'LRESET#',
  'LAD3',
  'GND',
  'VDD',
  'LAD2',
  'LCLK',
  'LFRAME#',
  'LAD1',
  'VDD',
  'GND',
  'LAD0',
  'SERIRQ',
  'LPCPD#',
] as const;

const TIED: Partial<Record<string, string>> = {
  VDD: '+3V',
  VSB: '+3VSB',
  'CLKRUN#': 'GND',
  TESTI: 'GND',
  TESTBI: 'GND',
};
/** The net chip pin `p` (1 to 28) sits on. */
export const pinNet = (p: number): string => {
  const f = must(TPM_PINS[p - 1], `TPM pin ${p}`);
  return TIED[f] ?? f;
};

/**
 * The 14-1 header's pinout, by contact (13 is the key): the LPC bus, the main and standby rails and two grounds. Odd contacts on the near
 * (north) row, even on the far, 1 at the west end.
 */
export const TPM_HEADER: Readonly<Record<number, string>> = {
  1: '+3V',
  2: 'LRESET#',
  3: 'GND',
  4: 'GND',
  5: 'LAD3',
  6: 'LAD2',
  7: 'LCLK',
  8: 'LFRAME#',
  9: 'LAD0',
  10: 'LAD1',
  11: 'LPCPD#',
  12: 'SERIRQ',
  14: '+3VSB',
};

/**
 * Sizes in board units (23 a mm): a signal's width (0.17 mm), a strap's and a rail's, the clearance between nets (0.15 mm), a via's ring and
 * drill, a contact's ring and drill, the pour's clearance and its pull-back from the board's edge, a fiducial's dot.
 */
export const CU = {
  sig: 4,
  strap: 6,
  rail: 7,
  clear: 3.5,
  via: 5.5,
  drill: 2.6,
  ring: 16,
  hole: 8,
  pour: 4.5,
  edge: 8,
  fid: 6,
} as const;
