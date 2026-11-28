// What the live die writes and paints with (see dieview.ts): its times, its colours, and the text of a value.

import { disassemble } from '../../sim/isa';
import { CYCLES_PER_SEC, opClass } from './diemotion';
import type { OpClass } from './motiontypes';
import type { Theme } from '@/core/render/theme';

/** One engine cycle of the replay, in game ms. */
export const CYCLE_MS = 1000 / CYCLES_PER_SEC;
/** How long an instruction takes to settle into a block's symbol or a queue cell (wall ms). */
export const WIPE_MS = 320;
export const REG = ['zero', 'ra', 'sp', 'a0', 'a1', 'a2', 'a3', 't0', 't1', 't2', 't3', 't4', 's0', 's1', 's2', 's3'];
/** The classes of the colour key, in order. */
export const CLASS_LABEL: [Exclude<OpClass, 'sys'>, string][] = [
  ['alu', 'ARITHMETIC'],
  ['mul', 'MULTIPLY'],
  ['ld', 'LOAD'],
  ['st', 'STORE'],
  ['br', 'BRANCH'],
];

/** The colour of an instruction class. */
export const classColor = (T: Theme, cls: OpClass): string => (cls === 'sys' ? T.mute : T[cls]);

/** The colour of the class of an instruction, by its mnemonic. */
export const opColor = (T: Theme, op: string): string => classColor(T, opClass(op));

/** Ease in and out, for `u` from 0 to 1. */
export const smooth = (u: number): number => u * u * (3 - 2 * u);

export const hex = (v: number, min = 1): string => (v >>> 0).toString(16).padStart(min, '0');

/** A register or memory value in a few characters. */
export function showValue(v: number): string {
  if (v >= -999 && v <= 99_999) {
    return String(v);
  }
  return `0x${hex(v)}`;
}

/** The text of a cache line: its first word as a value, or as the mnemonic of the instruction. */
export const lineValue = (w: number[] | undefined): string => (w ? showValue(w[0] ?? 0) : '··');
export const lineMnemonic = (w: number[] | undefined): string =>
  w ? (disassemble(w[0] ?? 0).split(' ')[0] ?? '') : '··';

/** When each entry got into its place (wall ms): kept from the last pass, `wall` for a new one; the entries gone are forgotten. */
export function keepBorn(keys: string[], old: Map<string, number>, wall: number): Map<string, number> {
  return new Map(keys.map((k) => [k, old.get(k) ?? wall]));
}
