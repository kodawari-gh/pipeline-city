// The icons of the job pictures' texts: the part a tip is about, and the needs of a job class.
import type { TipPart } from '@/features/jobs/sim/jobdex';
import type { IconName } from '@/features/economy/ui/shop/picker';

/** The icon for the part of the machine a tip is about. */
export const PART_ICON: Record<TipPart, IconName> = {
  clock: 'gauge',
  cpu: 'cpu',
  ram: 'memory',
  bank: 'slot',
  cache: 'box',
  display: 'screen',
  tlb: 'grid',
  os: 'layers',
  drive: 'disk',
  gpu: 'card',
  npu: 'bolt',
  tpm: 'lock',
  predictor: 'clock',
  net: 'net',
  none: 'check',
};

/** The icon for a need of a job class. */
export function needIcon(kind: string): IconName {
  switch (kind) {
    case 'os': {
      return 'layers';
    }
    case 'storage':
    case 'fs': {
      return 'disk';
    }
    case 'net': {
      return 'net';
    }
    case 'tpm': {
      return 'slot';
    }
    case 'ecc': {
      return 'memory';
    }
    case 'ram': {
      return 'stick';
    }
    case 'gpu': {
      return 'card';
    }
    case 'npu': {
      return 'bolt';
    }
    case 'cores': {
      return 'cpu';
    }
    default: {
      return 'check';
    }
  }
}
