// The monitor on the desk and its picture (`props3d.ts`): the hardware in `propMonitorParts.ts`, the plain picture in `propScreen.ts`.
import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial } from 'three';
import type * as threeTypes from 'three';
import { DECODE_SRGB, rawSrgb } from '@/core/render/three/artlod';
import { anisotropy } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { addBody, biasLight, glassPane, powerLed } from './propMonitorParts';
import type * as partsTypes from './propMonitorParts';
import { paintScreen } from './propScreen';
import type * as screenTypes from './propScreen';

export class Monitor {
  readonly root = tag(new Group(), 'monitor');
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly tex: threeTypes.Texture | null = null;
  private key = '';
  private readonly faceMat: threeTypes.MeshBasicMaterial;
  private liveTex: threeTypes.Texture | null = null;
  private liveRev: number | undefined;
  private liveSize = '';
  private readonly led = mat(0x13_15_18, { emissive: new Color(0x3b_e3_ff), emissiveIntensity: 0 });
  /**
   * The bias light: a cyan strip round the back's edge (`NEON_WASH`), as one area light the back's size facing the wall (its east end over the
   * column); the room sets its level while the screen is on. The room holds it, not this root: hidden with an absent monitor, it would change
   * the count of lights, and with it every lit program (`docs/render/load.md`).
   */
  readonly bias: threeTypes.RectAreaLight;

  constructor(m: geometryTypes.RectLike, screen: geometryTypes.RectLike, mount: partsTypes.MonitorMount) {
    const R = this.root,
      { z0 } = mount;
    addBody(R, [m, screen], mount);
    this.bias = biasLight(m, z0);
    R.add(powerLed(m, z0, this.led));
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 1280;
      this.canvas.height = 720;
      this.tex = rawSrgb(this.canvas);
      this.tex.anisotropy = anisotropy();
    }
    this.faceMat = Object.assign(new MeshBasicMaterial({ map: this.tex, toneMapped: false }), {
      defines: { ...DECODE_SRGB },
    });
    const face = new Mesh(new BoxGeometry(screen.w, screen.h, 4), this.faceMat);
    face.position.set(screen.x + screen.w / 2, -(screen.y + screen.h / 2), z0 + 182);
    R.add(face, glassPane(screen, z0));
  }

  /**
   * The screen drawn by the 2D game's own `Live` (boardlive3d.ts: the text rows, the OS rows, the dashboard of the graphics display, what a GPU
   * draws, the boot and no-signal screens) in place of the plain picture; null brings that back. `w` x `h` is the drawn part of `canvas`.
   */
  useLive(img: { canvas: HTMLCanvasElement; w: number; h: number; rev?: number } | null): void {
    const m = this.faceMat;
    if (!img) {
      this.liveRev = undefined;
      if (m.map !== this.tex) {
        m.map = this.tex;
        m.needsUpdate = true;
      }
      return;
    } // (off: the next show uploads again)
    // a new texture uploads by itself; an old one only when the canvas was drawn again (`rev`) or its size changed
    if (!this.liveTex || this.liveTex.image !== img.canvas) {
      this.liveTex?.dispose();
      this.liveTex = rawSrgb(img.canvas);
      this.liveTex.anisotropy = this.tex?.anisotropy ?? 1;
      this.liveRev = img.rev;
      this.liveSize = '';
    }
    this.liveTex.repeat.set(img.w / img.canvas.width, img.h / img.canvas.height);
    this.liveTex.offset.set(0, 1 - img.h / img.canvas.height);
    const size = `${img.w}x${img.h}`;
    if (img.rev === undefined || img.rev !== this.liveRev || size !== this.liveSize) {
      this.liveTex.needsUpdate = true;
      this.liveRev = img.rev;
      this.liveSize = size;
    }
    if (m.map !== this.liveTex) {
      m.map = this.liveTex;
      m.needsUpdate = true;
    }
  }

  set(s: screenTypes.Screen, hour: number): void {
    this.root.visible = s.installed;
    this.led.emissiveIntensity = s.powered ? 1.4 : 0.1;
    const key = `${s.powered}|${s.live}|${s.live ? s.text : Math.floor(hour * 12)}`;
    if (key === this.key || !this.canvas) {
      return;
    }
    this.key = key;
    const c = this.canvas.getContext('2d');
    if (!c) {
      return;
    }
    paintScreen(c, [this.canvas.width, this.canvas.height], { s, hour });
    if (this.tex) {
      this.tex.needsUpdate = true;
    }
  }
}
