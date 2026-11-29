// The words and colours of the RAM map (ramview.ts): who owns a region, what a mapped page allows, what the page tables say about an address.

import { must } from '../../cpu/sim/must';
import type { RamMap } from '../../cpu/sim/pipesnap';
import type { RamRegion } from '../sim/ramregions';
import type { Theme } from '@/core/render/theme';

/** A signature of the mapped pages, to redraw when a table changes. */
export const vmSig = (m: RamMap): string =>
  m.vm
    ? m.vm.spaces
        .map((s) => `${s.table}:${s.pages.length}:${s.pages.reduce((a, b) => (a * 31 + b) >>> 0, 0)}`)
        .join(',')
    : '';

/** A mapped page's color, by its flags (bit 1: write, bit 2: execute). */
export function pageColor(T: Theme, flags: number): string {
  if (!(flags & 4)) {
    return T.br;
  }
  return flags & 2 ? T.ld : T.alu;
}

/** Who a region belongs to, as the key names it. */
export function ownerName(r: RamRegion): string {
  if (r.kind === 'rom') {
    return 'ROM';
  }
  return r.kind === 'app' || r.kind === 'work' ? r.name.replace(/ data$/u, '') : 'OS';
}

/** A region as its owner's: data and work areas take the color of the OS or the app. */
export function ownerRegion(r: RamRegion): RamRegion {
  if (r.kind === 'osdata') {
    return { ...r, kind: 'os' };
  }
  return r.kind === 'work' ? { ...r, kind: 'app' } : r;
}

/** What the page tables say about the page that holds `addr`: where each running program sees it (virtual address and what it may do with it), or the last fault. */
export function vmNote(m: RamMap, addr: number): string {
  if (!m.vm) {
    return '';
  }
  const frame = addr >>> 8,
    out: string[] = [];
  for (const sp of m.vm.spaces) {
    for (let i = 0; i < sp.pages.length; i += 3) {
      if (sp.pages[i + 1] !== frame) {
        continue;
      }
      const f = must(sp.pages[i + 2], 'page flags');
      const virtual = (must(sp.pages[i], 'virtual page') * 256).toString(16);
      out.push(`${sp.label}: virtual 0x${virtual} ${f & 1 ? 'R' : '-'}${f & 2 ? 'W' : '-'}${f & 4 ? 'X' : '-'}`);
    }
  }
  return out.slice(0, 2).join(' | ');
}
