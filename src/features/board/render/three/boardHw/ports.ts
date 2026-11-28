// Where the rear ports of a board sit and which of them a tier fits (boardhw3d.ts).
import type { IoPort } from '../../layout/pins';

/** What the board's rear connectors are fitted with (the board tier's features). */
export interface IoFeatures {
  ethernetMbps: number;
  usbPorts: number;
  displayPorts: number;
}

/**
 * Where the rear ports sit in the I/O shield (`ioShield`, casedetail3d.ts): each mouth's depth over the board (from BOARD_Z) and the half-width
 * of its shell (layout y). The connectors behind the shield (`ioCover`) take the same numbers, so each shell meets its opening.
 */
export const IO_Z = { jack: 300, rj45: [220, 380], video: [488, 552], usb: [572, 628], legacy: 880 } as const;
export const IO_HALF = { rj45: 62, video: 58, usb: 56 } as const;
/** The better boards' extras on the shield (look only): the BIOS flashback and clear-CMOS buttons, two Wi-Fi antenna jacks, the optical out, a USB-C. */
export const IO_EXTRA = {
  bios: -1290,
  clr: -1220,
  wifi: { y: -620, z: [900, 1160] },
  optical: { y: -430, z: 270 },
  usbc: { y: -320, z: [470, 610] },
} as const;

/** Whether the board fits this rear port: a tier fits the first of each kind its features ask for (the others are bare outlines on the PCB). */
export function fitted(p: IoPort, f: IoFeatures): boolean {
  if (p.kind === 'jack' || p.kind === 'hdmi') {
    return true;
  }
  if (p.kind === 'rj45') {
    return f.ethernetMbps > 0;
  }
  return p.kind === 'dp' ? f.displayPorts >= 2 : Number(p.id.slice(3)) < f.usbPorts;
}

/** An older board's legacy port in the stamped shield's free column (look only): a PS/2 jack (`din`) or a D-sub of this length; `tone` names its colour. */
export interface LegacyPort {
  kind: 'din' | 'dsub';
  y: number;
  len: number;
  tone: string;
  half?: string;
}
/** The Starter has an old board's full set (PS/2 keyboard and mouse, serial, parallel); the Basic one PS/2 combo port, VGA and DVI. */
export function legacyIo(tier: number): LegacyPort[] {
  if (tier === 0) {
    return [
      { kind: 'din', y: -1890, len: 0, tone: 'kb' },
      { kind: 'din', y: -1770, len: 0, tone: 'mouse' },
      { kind: 'dsub', y: -1460, len: 190, tone: 'serial' },
      { kind: 'dsub', y: -930, len: 470, tone: 'parallel' },
    ];
  }
  if (tier === 1) {
    return [
      { kind: 'din', y: -1830, len: 0, tone: 'kb', half: 'mouse' },
      { kind: 'dsub', y: -1460, len: 190, tone: 'vga' },
      { kind: 'dsub', y: -980, len: 330, tone: 'dvi' },
    ];
  }
  return [];
}
