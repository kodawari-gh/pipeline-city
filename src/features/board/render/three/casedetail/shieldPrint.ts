// The labels printed on a black I/O shield (shield.ts).
import type * as threeTypes from 'three';
import type { BoardFeatures } from '@/features/board/sim/specs';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { IO_PORTS } from '../../layout/boardlayout';
import { BR } from '../../layout/layout';
import type * as pins from '../../layout/pins';
import { tex } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';

/** Prints `t` at layout `y`, depth `z`. */
type At = (t: string, y: number, z: number) => void;

/** The name of a port the board has, beside its mouth. */
function portName(at: At, p: pins.IoPort, board: { tier: number; feat: BoardFeatures }): void {
  const { y } = p,
    { tier, feat } = board;
  if (p.kind === 'jack') {
    at({ 'line-out': 'OUT', 'line-in': 'IN', mic: 'MIC' }[p.id] ?? '', y, BOARD_Z + 350);
  } else if (p.kind === 'rj45' && feat.ethernetMbps > 0) {
    at(feat.ethernetMbps >= 2500 ? '2.5G LAN' : 'LAN', y, BOARD_Z + 400);
  } else if (p.kind === 'hdmi') {
    at('HDMI', y, BOARD_Z + 570);
  } else if (p.kind === 'dp' && feat.displayPorts >= 2) {
    at('DP', y, BOARD_Z + 570);
  } else if (p.kind === 'usb' && Number(p.id.slice(3)) < feat.usbPorts) {
    at(tier >= 3 ? 'USB 3.2' : 'USB 3', y, BOARD_Z + 650);
  }
}

/** The names of the better boards' buttons and extra jacks. */
function extraNames(at: At, tier: number): void {
  if (tier >= 2) {
    at('BIOS', -1290, BOARD_Z + 380);
  }
  if (tier >= 3) {
    at('CLR', -1220, BOARD_Z + 380);
    at('Wi-Fi', -540, BOARD_Z + 960);
    at('OPT', -430, BOARD_Z + 330);
    at('USB-C', -320, BOARD_Z + 640);
  }
}

/**
 * The labels printed on a black shield, laid out as `decalX` lays a face across x (the canvas's x is depth, its y the layout y down): the port
 * names in white beside their mouths.
 */
export function shieldPrint(tier: number, feat: BoardFeatures, s: casekit3dTypes.Span): threeTypes.Texture | null {
  const key = `io-print-${tier}-${feat.ethernetMbps > 0 ? 1 : 0}-${feat.usbPorts}-${feat.displayPorts}`;
  return tex(key, 512, 1024, (c, w, h) => {
    const u = (z: number) => ((z - s.z0) / (s.z1 - s.z0)) * w,
      v = (y: number) => ((y - s.y0) / (s.y1 - s.y0)) * h;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(232,236,242,0.9)';
    c.strokeStyle = 'rgba(232,236,242,0.55)';
    c.lineWidth = 2;
    c.font = '700 20px system-ui, sans-serif';
    c.textBaseline = 'middle';
    const at: At = (t, y, z) => {
      c.fillText(t, u(z), v(y));
    };
    for (const p of IO_PORTS) {
      portName(at, p, { tier, feat });
    }
    // a frame line round the port field, as the printed shields carry (the Enthusiast's runs out over its antenna jacks)
    const z1 = BOARD_Z + (tier >= 3 ? 1210 : 860),
      x0 = u(BOARD_Z + 190),
      y0 = v(BR.io.y + 20);
    c.beginPath();
    c.roundRect(x0, y0, u(z1) - x0, v(BR.io.y + BR.io.h + 20) - y0, 10);
    c.stroke();
    extraNames(at, tier);
  });
}
