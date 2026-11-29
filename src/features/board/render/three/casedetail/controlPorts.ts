// The front ports on a top I/O panel (controlTop.ts).
import type * as threeTypes from 'three';
import { SEG, post, rectBox, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { LAYOUT_CASE } from '../../layout/layout';
import { black, steel, USB_TONGUE } from './common';

type Port = 'usbA' | 'usbC' | 'audio' | 'button';
/** The front ports: the headers a board of the case's own tier has for them (USB_2, then USB_3 from the Mid; USB-C only on the Full, its `USB_3` header's own). */
const PORTS: Record<CaseKind, Port[]> = {
  oem: ['usbA', 'usbA', 'audio', 'audio'],
  matte: ['usbA', 'usbA', 'audio'],
  gamer: ['usbA', 'usbA', 'audio', 'button'],
  show: ['usbC', 'usbA', 'usbA', 'audio', 'audio'],
};

/** A port's place on the panel: its x, the panel's top (layout y) and its depth. */
interface At {
  x: number;
  y: number;
  z: number;
}

/** Each port's solids, and the depth it takes of the panel. */
const SHAPES: Record<Port, { step: number; build: (at: At) => threeTypes.Object3D[] }> = {
  usbA: {
    step: 190,
    build: ({ x, y, z }) => [
      rectBox({ x: x - 34, y: y - 4, w: 68, h: 4 }, z - 70, z + 70, steel()),
      rectBox({ x: x - 26, y: y - 6, w: 52, h: 3 }, z - 62, z + 62, black()),
      rectBox(
        { x: x - 9, y: y - 8, w: 18, h: 3 },
        z - 52,
        z + 52,
        mat(USB_TONGUE[LAYOUT_CASE] ?? 0x2a_6f_dc, { roughness: 0.5 }),
      ),
    ],
  },
  usbC: {
    step: 160,
    build: ({ x, y, z }) => [
      softBox({ x: x - 24, y: y - 4, w: 48, h: 4 }, z - 56, z + 56, steel(), 2),
      softBox({ x: x - 16, y: y - 6, w: 32, h: 3 }, z - 48, z + 48, black(), 1),
    ],
  },
  audio: {
    step: 130,
    build: ({ x, y, z }) => [
      post({ x, y, z, r: 32, h: 3, sides: SEG.disc }, steel()),
      post({ x, y: y - 3, z, r: 18, h: 3, sides: SEG.post }, black()),
    ],
  },
  button: {
    step: 130,
    build: ({ x, y, z }) => [post({ x, y, z, r: 40, h: 10, sides: SEG.disc }, mat(0x2a_2d_32, { roughness: 0.5 }))],
  },
};

/** The kind's ports, front to back from `first`. */
export function frontPorts(root: threeTypes.Group, kind: CaseKind, first: At): void {
  let { z } = first;
  for (const p of PORTS[kind]) {
    const shape = SHAPES[p];
    root.add(...shape.build({ x: first.x, y: first.y, z }));
    z -= shape.step;
  }
}
