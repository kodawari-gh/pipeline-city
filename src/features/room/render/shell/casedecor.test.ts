import { describe, expect, it } from 'vitest';
import { CASE_CUTS, CASE_KIND, WINDOW_CUTS, caseWindow, cutRect, growCuts, isCut } from './casedecor';

describe('case decoration shapes', () => {
  it('a square corner list gives the four corners', () => {
    const p = cutRect({ x: 0, y: 0, w: 100, h: 50 }, [0, 0, 0, 0]);
    expect(p).toStrictEqual([0, 0, 100, 0, 100, 0, 100, 50, 100, 50, 0, 50, 0, 50, 0, 0]);
  });

  it('a cut corner stays inside the box and trims only its own corner', () => {
    const p = cutRect({ x: 10, y: 20, w: 100, h: 60 }, [0, 30, 0, 0]);
    for (let i = 0; i < p.length; i += 2) {
      expect(p[i]).toBeGreaterThanOrEqual(10);
      expect(p[i]).toBeLessThanOrEqual(110);
      expect(p[i + 1]).toBeGreaterThanOrEqual(20);
      expect(p[i + 1]).toBeLessThanOrEqual(80);
    }
    expect(p.slice(2, 6)).toStrictEqual([80, 20, 110, 50]);
  });
});

describe('the showcase shapes', () => {
  it('no case body has chamfered corners (the showcase is a plain box)', () => {
    expect(CASE_KIND.filter((k) => isCut(CASE_CUTS[k]))).toStrictEqual([]);
  });

  it('the showcase window is square-cornered', () => {
    expect(isCut(WINDOW_CUTS.show)).toBe(false);
  });

  it('growing a cut keeps a square corner square', () => {
    expect(growCuts([0, 100, 0, 50], 10)).toStrictEqual([0, 110, 0, 60]);
    expect(growCuts([0, 5, 0, 0], -20)).toStrictEqual([0, 0, 0, 0]);
  });
});

describe('case kinds and windows', () => {
  it('has a kind for each of the four case tiers', () => {
    expect(CASE_KIND).toStrictEqual(['oem', 'matte', 'gamer', 'show']);
  });

  it('the matte window is shorter than the gaming one, and the showcase window is the same size as the gaming one', () => {
    const matte = caseWindow('matte'),
      gamer = caseWindow('gamer'),
      show = caseWindow('show');
    expect(matte.h).toBeLessThan(gamer.h);
    expect(show.w).toBe(gamer.w);
    expect(show.h).toBe(gamer.h);
    expect(show.x).toBe(gamer.x);
  });
});
