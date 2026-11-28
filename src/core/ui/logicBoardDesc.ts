// The tooltip descriptions of the board: fan cables, VRMs, board features, board and case tiers (logic.ts).

import type { Snapshot } from '../../worker/game/game';
import { specs } from './logicDeps';
import { tierAt } from './logicFormat';
import type * as regions from './regions';

const FAN_CABLE_TIPS: Record<string, { title: string; plain: string; nerd: string }> = {
  'cable.cpufan': {
    title: 'CPU fan cable',
    plain:
      "Powers the heatsink's fan (or the liquid cooler's pump). Plug it into the CPU_FAN header on the board. Without it a heatsink runs hot, and a liquid cooler will not start.",
    nerd: "POST fails with NO CPU FAN only when a pump's cable is out; a heatsink with a stopped fan cools by itself, more weakly.",
  },
  'cable.vrmfan': {
    title: 'VRM fan cable',
    plain: 'Powers the fan on the voltage-regulator heatsink. Plug it into the VRM_FAN header.',
    nerd: "Unplugged, the heatsink loses the fan's share of its cooling.",
  },
  'cable.ramfan': {
    title: 'Memory VRM fan cable',
    plain: 'Powers the fan on the memory-regulator heatsink. Plug it into the RAM_FAN header.',
    nerd: "Unplugged, the heatsink loses the fan's share of its cooling.",
  },
  'cable.sysfan': {
    title: 'Fan hub cable',
    plain: "Feeds the case's fan hub from the SYS_FAN header on the board. No case fan turns without it.",
    nerd: "The hub carries every case fan and the radiator's fans.",
  },
};
const MOUNT_NAME: Record<string, string> = { top: 'top', front: 'front', rear: 'rear' };

/** The tip of a fan cable (`cable.<id>`): the fixed ones by id, and `cable.fan:<mount>` by the mount's place in the case. */
export function describeFanCable(id: string, s?: Snapshot | null): regions.Description | null {
  const tip = FAN_CABLE_TIPS[id];
  if (tip) {
    return tip;
  }
  const m = /^cable\.fan:(?<side>front|top|rear)(?<num>\d*)$/u.exec(id);
  if (!m) {
    return null;
  }
  const n = m[2] === '' ? '' : ` ${Number(m[2]) + 1}`,
    place = `${MOUNT_NAME[m[1] ?? '']}${n}`;
  const rad = s?.devices.some((d) => d.kind === 'radiator' && d.slot === `rad-${id.slice(10).replace(/\d+$/u, '')}`); // the radiator spans the side: fan:top1 is under rad-top
  return rad === true
    ? {
        title: `Radiator fan cable (${place})`,
        plain: `Powers the radiator fan at the ${place} mount. Plug it into its header on the fan hub; every fan of the radiator left unplugged costs it cooling.`,
        nerd: 'The radiator adds its cooling to the pump in proportion to the share of its fans turning, and half of it with none.',
      }
    : {
        title: `Case fan cable (${place})`,
        plain: `Powers the ${place} case fan. Plug it into its header on the fan hub; a plugged fan moves air over every part.`,
        nerd: 'Each turning case fan adds a little cooling to every part.',
      };
}

/** One plain line per motherboard tier (the tier's slot counts and features are in the nerd line). */
export const BOARD_PLAIN: Record<number, string> = {
  0: 'The starter board: one memory slot, one expansion slot, two drive bays, one USB port, one monitor port and no ethernet. Enough to boot and learn; a network card goes in the expansion slot.',
  1: 'A step up: two memory slots, two expansion slots, three drive bays and 100 Mbit ethernet, with a stronger voltage regulator.',
  2: 'Mainstream: four memory slots, three expansion slots, four drive bays, two M.2 slots for fast drives, the big ATX+ power connector and a stronger voltage regulator.',
  3: 'Enthusiast: eight memory slots, four expansion slots, six drive bays, three M.2 slots, four USB ports, gigabit ethernet and the strongest voltage regulator on offer.',
};

/** One plain line per case. A case holds boards up to its size: a bigger board needs a bigger case first. */
export const CASE_PLAIN: Record<number, string> = {
  0: 'The starter case: small, just roomy enough for the Starter board.',
  1: 'A bit more room: it holds the Starter and Basic boards.',
  2: 'A roomy mid tower: it holds boards up to full ATX, with room for a big power supply and two drives.',
  3: 'A full tower: it holds any board, including the huge Enthusiast board with its eight memory slots.',
};

/** The fitted (or, without a snapshot, the first) board tier and its live VRM, if the sim reports one. */
function vrmContext(s?: Snapshot | null) {
  const b = s?.board;
  const v = b?.vrm;
  const tier = tierAt(specs.BOARD_TIERS, b?.tier ?? s?.boardTier ?? 0);
  return { v, tier, phases: v?.phases ?? tier.vrm.phases, amps: v?.ampsPerPhase ?? tier.vrm.ampsPerPhase };
}

/** Descriptions of the VRM, its phases and ripple, and the board features (docs/VRM.md). */
export function describeVrmId(id: string, s?: Snapshot | null): regions.Description | null {
  return describeVrmRating(id, s) ?? describeVrmLive(id, s) ?? describeBoardFeature(id, s);
}

/** The regulator as a whole, its phases, ripple and load. */
function describeVrmRating(id: string, s?: Snapshot | null): regions.Description | null {
  const { v, tier, phases, amps } = vrmContext(s);
  const rating = `${phases} phases x ${amps} A = ${phases * amps} A`;
  const live = v ? `, now ${Math.round(v.loadRatio * 100)}% of rating` : '';
  switch (id) {
    case 'vrm': {
      return {
        title: 'Voltage regulator (VRM)',
        plain:
          'Turns the 12 V from the power supply into the roughly 1 V the processor needs, at a large current. It gets hot. Too hot or overloaded, and the machine slows down or crashes.',
        nerd: `${rating}${live}`,
      };
    }
    case 'vrm.phases': {
      return {
        title: 'VRM phases',
        plain:
          'Each phase is one switching circuit: two power switches, a coil and capacitors. They share the current, so more phases run cooler and steadier.',
        nerd: `${phases} phases x ${amps} A`,
      };
    }
    case 'vrm.ripple': {
      return {
        title: 'VRM ripple',
        plain:
          'How much the voltage wobbles around its target. Cheaper parts wobble more, which makes a voltage-droop crash likelier when the regulator is stressed.',
        nerd: `ripple ${(v?.ripple ?? tier.vrm.ripple).toFixed(2)} (lower is better)`,
      };
    }
    case 'vrm.load': {
      return {
        title: 'VRM load',
        plain:
          "The processor's current demand over the phases' rating. Under 60 percent is comfortable; past 100 percent the regulator is overloaded and errors start.",
        nerd: `${rating}${live}`,
      };
    }
    default: {
      return null;
    }
  }
}

/** The regulator's waste heat and efficiency. */
function describeVrmLive(id: string, s?: Snapshot | null): regions.Description | null {
  const { v, tier } = vrmContext(s);
  const peak = `peak ${Math.round(tier.vrm.peakEfficiency * 100)}%`;
  switch (id) {
    case 'vrm.heat': {
      return {
        title: 'VRM heat',
        plain:
          'The energy the regulator wastes as heat. It is drawn from the power supply like any other part, and it heats the board.',
        nerd: v ? `${s?.power.vrmLossW?.toFixed(1) ?? v.heatW.toFixed(1)} W now` : 'loss rises with load',
      };
    }
    case 'vrm.efficiency': {
      return {
        title: 'VRM efficiency',
        plain:
          'How much of the power gets through the regulator. The rest becomes heat in the board. Efficiency falls when the regulator is very lightly or very heavily loaded.',
        nerd: v ? `${Math.round(v.efficiency * 100)}% now, ${peak}` : peak,
      };
    }
    default: {
      return null;
    }
  }
}

/** The board's extra ports. */
function describeBoardFeature(id: string, s?: Snapshot | null): regions.Description | null {
  const { tier } = vrmContext(s);
  switch (id) {
    case 'feature.ethernet': {
      return {
        title: 'Ethernet port',
        plain:
          'The onboard network port. The speed is what a network card or router could use later; nothing uses it yet.',
        nerd: tier.features.ethernetMbps ? `${tier.features.ethernetMbps} Mbit/s` : 'none on this board',
      };
    }
    case 'feature.usb': {
      return {
        title: 'USB ports',
        plain:
          'Extra USB ports on the board. Client keys go into the USB port; more ports are a feature count for now, and the machine still reads one key at a time.',
        nerd: `${tier.features.usbPorts} USB port${tier.features.usbPorts === 1 ? '' : 's'} on this board`,
      };
    }
    case 'feature.display': {
      return {
        title: 'Monitor ports',
        plain: 'Ports for a monitor. The sim drives one monitor for now; a second port is a feature count.',
        nerd: `${tier.features.displayPorts} display port${tier.features.displayPorts === 1 ? '' : 's'} on this board`,
      };
    }
    default: {
      return null;
    }
  }
}

export const VRM_IDS = [
  'vrm',
  'vrm.phases',
  'vrm.ripple',
  'vrm.load',
  'vrm.heat',
  'vrm.efficiency',
  'feature.ethernet',
  'feature.usb',
  'feature.display',
];
