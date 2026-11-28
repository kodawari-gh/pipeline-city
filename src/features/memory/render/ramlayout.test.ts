import { assert, describe, expect, it } from 'vitest';
import { assemble } from '../../cpu/sim/asm';
import type { RamRegion } from '../sim/ramregions';
import {
  CHIPS_PER_STICK,
  PAGE,
  TILE,
  chipLayout,
  isCodeAt,
  lensRows,
  memoryTable,
  ownerMap,
  pixelOf,
  regionColor,
  sizeText,
  spanOutline,
} from './ramlayout';
import type { Theme } from '@/core/render/theme';

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

const chips = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i * 150, y: 0, w: 116, h: 112 }));
const reg = (o: Partial<RamRegion> & { id: string; kind: RamRegion['kind']; lo: number; hi: number }): RamRegion => ({
  name: o.id,
  note: '',
  ...o,
});

describe('which addresses a chip stands for', () => {
  it('one 64K stick is eight chips of 8K; sticks follow their slot numbers', () => {
    const l = chipLayout(
      chips(16),
      [
        { idx: 1, bytes: 65_536 },
        { idx: 0, bytes: 65_536 },
      ],
      65_536,
    );
    expect(l).toHaveLength(16);
    // stick 0 (listed second) holds the lowest addresses, and the memory the sim has (64K) is all in it
    assert.exists(l[8]);
    expect(l[8].lo).toBe(0);
    assert.exists(l[15]);
    expect(l[15].hi).toBe(65_536);
    assert.exists(l[0]);
    expect(l[0].lo).toBe(65_536);
    expect(l[15].hi - l[8].lo).toBe(65_536);
    for (const c of l) {
      expect(c.hi - c.lo).toBe(8192);
    }
  });

  it('chips cut the address space without gaps or overlaps', () => {
    for (const [n, bytes, ram] of [
      [8, 16_384, 65_536],
      [16, 32_768, 65_536],
      [64, 65_536, 65_536],
      [24, 16_384, 65_536],
    ] as const) {
      const sticks = Array.from({ length: n / CHIPS_PER_STICK }, (_, i) => ({ idx: i, bytes }));
      const l = chipLayout(chips(n), sticks, ram).toSorted((a, b) => a.lo - b.lo);
      assert.exists(l[0]);
      expect(l[0].lo).toBe(0);
      for (let i = 1; i < l.length; i++) {
        const lItem = l[i];
        assert.exists(lItem);
        expect(lItem.lo).toBe(must(l[i - 1]).hi);
      }
      const lastL = l.at(-1);
      assert.exists(lastL);
      expect(lastL.hi).toBeGreaterThanOrEqual(ram);
      for (const c of l) {
        expect((c.hi - c.lo) % PAGE).toBe(0);
      }
    }
  });

  it('less memory installed than the sim has: the 64K is spread over the chips there are', () => {
    const l = chipLayout(chips(8), [{ idx: 0, bytes: 16_384 }], 65_536);
    assert.exists(l[7]);
    expect(l[7].hi).toBe(65_536);
  });

  it('a page is a 16 x 16 tile and the pixel of a byte follows from it', () => {
    const slot = chipLayout(chips(8), [{ idx: 0, bytes: 65_536 }], 65_536).at(1);
    assert.exists(slot); // 0x2000..0x3fff, 32 pages
    expect(slot.tilesX).toBe(8);
    expect(slot.tilesY).toBe(4);
    expect(pixelOf(slot, slot.lo)).toStrictEqual({ x: 0, y: 0 });
    expect(pixelOf(slot, slot.lo + 1)).toStrictEqual({ x: 1, y: 0 });
    expect(pixelOf(slot, slot.lo + TILE)).toStrictEqual({ x: 0, y: 1 }); // the next 16 bytes (a cache line) are the next row
    expect(pixelOf(slot, slot.lo + PAGE)).toStrictEqual({ x: TILE, y: 0 }); // the next page is the next tile
    expect(pixelOf(slot, slot.lo + 8 * PAGE)).toStrictEqual({ x: 0, y: TILE });
    // every byte of the chip lands on its own pixel
    const seen = new Set<number>();
    for (let a = slot.lo; a < slot.hi; a++) {
      const p = pixelOf(slot, a);
      seen.add(p.y * slot.tilesX * TILE + p.x);
    }
    expect(seen.size).toBe(slot.hi - slot.lo);
  });
});

describe('what the colours say', () => {
  const T: Theme = {
    bg: '#000',
    board: '#001',
    trace: '#002',
    sub: '#003',
    die: '#111111',
    pin: '#d4af5f',
    tile: '#222222',
    ink: '#e2eaff',
    mute: '#8a97c2',
    line: '#2a366a',
    dot: '#18214a',
    on: '#08102a',
    alu: '#3be3ff',
    mul: '#a68bff',
    ld: '#ffc247',
    st: '#6dffa6',
    br: '#ff55dc',
    bad: '#ff5a78',
  };
  it('the OS, the ROM and the programs look different, and one kind of program always looks the same', () => {
    const rom = regionColor(reg({ id: 'rom', kind: 'rom', lo: 0, hi: 1 }), T);
    const os = regionColor(reg({ id: 'k', kind: 'os', lo: 0, hi: 1 }), T);
    const a1 = regionColor(reg({ id: 'a', kind: 'app', lo: 0, hi: 1, owner: 1, type: 'calc' }), T);
    const a2 = regionColor(reg({ id: 'b', kind: 'app', lo: 0, hi: 1, owner: 9, type: 'calc' }), T);
    expect(a1).toBe(a2);
    expect(new Set([rom, os, a1]).size).toBe(3);
  });
});

describe('the memory table the OS shows', () => {
  it('splits memory into what the system holds, what each program holds (image and claimed) and what is free', () => {
    const rs = [
      reg({ id: 'rom', kind: 'rom', lo: 0, hi: 4096 }),
      reg({ id: 'k', kind: 'os', lo: 0xc1_00, hi: 0xc5_00 }),
      reg({ id: 'a', kind: 'app', lo: 4096, hi: 4096 + 300, owner: 5, type: 'scan', name: '#05 scan' }),
      reg({ id: 'w', kind: 'work', lo: 0x40_00, hi: 0x46_00, owner: 5, type: 'scan', name: '#05 scan data' }),
    ];
    const t = memoryTable(rs, 65_536);
    expect(t.sys).toBe(4096 + 1024);
    expect(t.procs).toStrictEqual([
      { owner: 5, name: '#05 scan', type: 'scan', bytes: 300 + 1536, image: 300, claimed: 1536 },
    ]);
    expect(t.free).toBe(65_536 - 5120 - 1836);
  });
  it('working memory is the programs colour, duller', () => {
    const T: Theme = {
      bg: '#000000',
      board: '#001',
      trace: '#002',
      sub: '#003',
      die: '#111111',
      pin: '#d4af5f',
      tile: '#222222',
      ink: '#e2eaff',
      mute: '#8a97c2',
      line: '#2a366a',
      dot: '#18214a',
      on: '#08102a',
      alu: '#3be3ff',
      mul: '#a68bff',
      ld: '#ffc247',
      st: '#6dffa6',
      br: '#ff55dc',
      bad: '#ff5a78',
    };
    const a = regionColor(reg({ id: 'a', kind: 'app', lo: 0, hi: 1, owner: 1, type: 'scan' }), T);
    const w = regionColor(reg({ id: 'w', kind: 'work', lo: 0, hi: 1, owner: 1, type: 'scan' }), T);
    expect(w).not.toBe(a);
  });
});

describe('outlines of an address range', () => {
  it('a range inside one row is a rectangle', () => {
    expect(spanOutline(2, 5, { lo: 0, hi: 64, cols: 8 })).toStrictEqual([
      [2, 0],
      [5, 0],
      [5, 1],
      [2, 1],
    ]);
  });
  it('a range over several rows is the shape of a selected block of text', () => {
    expect(spanOutline(3, 20, { lo: 0, hi: 64, cols: 8 })).toStrictEqual([
      [3, 0],
      [8, 0],
      [8, 2],
      [4, 2],
      [4, 3],
      [0, 3],
      [0, 1],
      [3, 1],
    ]);
  });
  it('a range outside the chip has no outline, and one that starts before it starts at its first byte', () => {
    expect(spanOutline(100, 200, { lo: 0, hi: 64, cols: 8 })).toStrictEqual([]);
    expect(spanOutline(0, 10, { lo: 4, hi: 64, cols: 8 })).toStrictEqual([
      [0, 0],
      [6, 0],
      [6, 1],
      [0, 1],
    ]);
  });
});

describe('the owner map and the magnifier', () => {
  const { program } = assemble('main:\n  li a0, 1\n  add a0, a0, a0\n  ecall\ndata:\n  .word 0x64636261\n  .word 0');
  const img = new Uint8Array(0x20_00);
  for (const [i, w] of program.entries()) {
    new DataView(img.buffer).setUint32(0x10_00 + 4 * i, w, true);
  }
  const regions = [
    reg({ id: 'rom', kind: 'rom', lo: 0, hi: 0x10_00 }),
    reg({
      id: 'app',
      kind: 'app',
      lo: 0x10_00,
      hi: 0x10_00 + program.length * 4,
      codeEnd: 0x10_00 + (program.length - 2) * 4,
      owner: 3,
      type: 'calc',
    }),
  ];

  it('every byte has the region it belongs to, a later region winning', () => {
    const own = ownerMap(regions, img.length);
    expect(own[0]).toBe(1);
    expect(own[0xf_ff]).toBe(1);
    expect(own[0x10_00]).toBe(2);
    expect(own[0x10_00 + program.length * 4]).toBe(0);
  });

  it('instructions are disassembled in code, words are text in data', () => {
    expect(isCodeAt(regions, 0x10_00)).toBe(true);
    expect(isCodeAt(regions, 0x10_00 + (program.length - 2) * 4)).toBe(false);
    const rows = lensRows(img, regions, { addr: 0x10_04, count: 5 });
    expect(rows).toHaveLength(5);
    expect(rows.filter((r) => r.current)).toHaveLength(1);
    const foundRow = rows.find((r) => r.current);
    assert.exists(foundRow);
    expect(foundRow.addr).toBe(0x10_04);
    const foundRow2 = rows.find((r) => r.addr === 0x10_04);
    assert.exists(foundRow2);
    expect(foundRow2.text).toMatch(/^add /u);
    const data = lensRows(img, regions, { addr: 0x10_00 + (program.length - 2) * 4, count: 3 }).find((r) => r.current);
    assert.exists(data);
    expect(data.code).toBe(false);
    expect(data.text).toBe('abcd');
  });

  it('the magnifier stays inside the memory', () => {
    const top = lensRows(img, regions, { addr: 0, count: 9 });
    assert.exists(top[0]);
    expect(top[0].addr).toBe(0);
    const end = lensRows(img, regions, { addr: img.length - 4, count: 9 });
    const lastEnd = end.at(-1);
    assert.exists(lastEnd);
    expect(lastEnd.addr).toBe(img.length - 4);
    expect(end).toHaveLength(9);
  });

  it('sizes read as bytes or kilobytes', () => {
    expect(sizeText(180)).toBe('180B');
    expect(sizeText(4096)).toBe('4K');
    expect(sizeText(1100)).toBe('1.1K');
    expect(sizeText(65_536)).toBe('64K');
  });
});
