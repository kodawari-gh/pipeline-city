// The digital clock on the room's column (`props3d.ts`).
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type * as threeTypes from 'three';
import { DECODE_SRGB, rawSrgb } from '@/core/render/three/artlod';
import { rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { NEON, STEEL } from './palette';
import { MM } from './propUnits';

/** The clock's digits: the cyan of what glows in tech. */
const CLOCK_INK = `#${NEON.toString(16).padStart(6, '0')}`;

export class DigitalClock {
  readonly root = tag(new Group(), 'clock');
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly tex: threeTypes.Texture | null = null;
  private shown = '';

  constructor(r: geometryTypes.RectLike) {
    // (its baked occlusion: the bezel round the face, the case against the column; `vertexao.ts`)
    this.root.userData['ao'] = 20 * MM;
    this.root.add(softBox(r, 0, 260, mat(STEEL, { roughness: 0.45, metalness: 0.3 }), 50));
    this.root.add(
      rectBox({ x: r.x + 90, y: r.y + 90, w: r.w - 180, h: r.h - 180 }, 260, 270, mat(0x13_15_18, { roughness: 0.3 })),
    );
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 512;
      this.canvas.height = 160;
      this.tex = rawSrgb(this.canvas);
    }
    const face = new Mesh(
      new BoxGeometry(r.w - 260, r.h - 260, 2),
      Object.assign(
        new MeshStandardMaterial({
          color: 0x00_00_00,
          emissive: 0xff_ff_ff,
          emissiveMap: this.tex,
          emissiveIntensity: 1.3,
        }),
        { defines: { ...DECODE_SRGB } },
      ),
    );
    face.position.set(r.x + r.w / 2, -(r.y + r.h / 2), 274);
    this.root.add(face);
  }

  set(hour: number): void {
    const hh = Math.floor(hour),
      mm = Math.floor((hour - hh) * 60),
      t = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    if (t === this.shown || !this.canvas) {
      return;
    }
    this.shown = t;
    const c = this.canvas.getContext('2d');
    if (!c) {
      return;
    }
    c.fillStyle = '#000';
    c.fillRect(0, 0, 512, 160);
    c.font = 'bold 128px "Courier New", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(59,227,255,0.1)';
    c.fillText('88:88', 256, 86);
    c.fillStyle = CLOCK_INK;
    c.fillText(t, 256, 86);
    if (this.tex) {
      this.tex.needsUpdate = true;
    }
  }
}
