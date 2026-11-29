// Number, money, time and kind formats of the UI (logic.ts).

import type { specs } from './logicDeps';

export const fmtMoney = (n: number): string => `$${Math.floor(n).toLocaleString('en-US')}`;

export function fmtNum(n: number, digits = 1): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '-';
}

export function fmtTicks(ticks: number): string {
  const t = Math.max(0, Math.round(ticks));
  return t < 60 ? `${t}s` : `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s`;
}

export function fmtClock(c: number): string {
  return `${Math.round(c * 100) / 100}x`;
}

export const KIND_LABEL: Record<specs.DeviceKind | 'board' | 'case' | 'os' | 'router' | 'isp', string> = {
  cpu: 'Processor',
  ram: 'Memory',
  cooler: 'Cooling',
  psu: 'Power supply',
  display: 'Monitor',
  storage: 'Drive',
  board: 'Motherboard',
  case: 'Case',
  os: 'Operating system',
  'vrm-sink': 'VRM cooling',
  'ram-sink': 'Memory VRM cooling',
  nic: 'Network card',
  router: 'Router',
  isp: 'Internet plan',
  gpu: 'Graphics card',
  npu: 'AI card',
  tpm: 'Secure module',
  radiator: 'Radiator',
  fan: 'Fan',
};

export type Level = 'ok' | 'warn' | 'bad';

/** A share (0..1, clamped) as a whole percent. */
export const percent = (share: number): number => Math.round(Math.min(1, Math.max(0, share)) * 100);

/** The tier at this index of a tier table, or the first tier when the index is out of range. */
export function tierAt<T>(list: readonly T[], i: number): T {
  const t = list[i] ?? list[0];
  if (t === undefined) {
    throw new Error('empty tier table');
  }
  return t;
}
