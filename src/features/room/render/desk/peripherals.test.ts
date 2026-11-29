import { describe, expect, it, vi } from 'vitest';
import { Graphics } from 'pixi.js';
import { MONITOR, setLayoutTier } from '@/features/board/render/layout/layout';
import { KEYBOARD, drawKeyboard, drawMat, drawMouse, keyboardPlacer, mousePlacer, placer } from './peripherals';
import { MOUSE } from './mouseshape';
import { deskGeo } from '../shell/persp';
import { roomGeo } from '../shell/room';

// Measuring text needs a canvas, which the tests do not have: labels are texts that never measure themselves here, with
// empty bounds like the empty containers they stood in for before.
vi.mock(import('@/core/render/ink'), async (orig) => {
  const pixi = await import('pixi.js');
  class BareText extends pixi.Text {
    protected override updateBounds(): void {
      this._bounds.clear();
    }
  }
  return { ...(await orig()), label: (str: string) => new BareText({ text: str }) };
});

const LOOK = { plastic: '#2a3252', plasticLo: '#1b2140', line: '#2a3768', paper: '#aeb8d4' };

describe('what lies on the desk', () => {
  it.each([0, 1, 2, 3])(
    'tier %i: the mat, the keyboard and the mouse lie on the desk top, between its far and near edges, and a height lifts a point straight up',
    (t) => {
      setLayoutTier(t, t);
      const g = roomGeo(),
        D = deskGeo(g.persp, g.ys, g.floor),
        mcx = MONITOR.x + MONITOR.w / 2;
      for (const draw of [
        (o: Graphics): void => {
          drawMat(o, { D, monitorCx: mcx });
        },
        (o: Graphics): void => {
          drawKeyboard(o, LOOK, { D, monitorCx: mcx });
        },
        (o: Graphics): void => {
          drawMouse(o, LOOK, { D, monitorCx: mcx });
        },
      ]) {
        const o = new Graphics();
        draw(o);
        const b = o.getLocalBounds();
        expect(b.maxY).toBeLessThan(D.yFront); // nothing hangs over the desk's edge
        expect(b.minX).toBeGreaterThan(g.desk.x0);
        expect(b.maxX).toBeLessThan(g.desk.x1);
      }
      const k = keyboardPlacer(D, mcx),
        c0 = k(0, 0, 0),
        c1 = k(0, 0, 100);
      expect(c0[1]).toBeGreaterThan(D.yBack);
      expect(c0[1]).toBeLessThan(D.yFront);
      expect(c1[0]).toBe(c0[0]);
      expect(c1[1]).toBe(c0[1] - 100);
      // the mouse is east of the keyboard and clear of it
      const m = mousePlacer(D, mcx);
      expect(m(-MOUSE.w / 2, 0)[0]).toBeGreaterThan(k(KEYBOARD.w / 2, 0)[0]);
    },
  );
  it('a yaw turns a plan point: the right end of the keyboard is nearer or farther than the left; zero yaw keeps the row level', () => {
    setLayoutTier(0, 0);
    const g = roomGeo(),
      D = deskGeo(g.persp, g.ys, g.floor);
    const level = placer(D, { x: 0, y: g.ys }, 0),
      turned = placer(D, { x: 0, y: g.ys }, 5);
    expect(level(-2000, 0)[1]).toBe(level(2000, 0)[1]);
    expect(turned(2000, 0)[1]).toBeGreaterThan(turned(-2000, 0)[1]); // a positive yaw brings the right end toward the viewer
  });
});
