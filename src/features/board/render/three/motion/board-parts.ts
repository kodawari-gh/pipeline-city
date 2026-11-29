// The motions of the side panel, the cables and the parts that come off the board (buildmotion.ts).
import { hold, k, lift, PUMP_TWIST } from './keys';
import type { Motion } from './types';

const CABLE: Motion = {
  keys: [
    k([0, 0, 260], 0.45, ['Pull the plug out', 'Push the plug home']),
    k([0, 0, 2600], 0.7, ['Lift the cable clear', 'Lower the cable to its socket']),
  ],
};

export const BOARD_PART_MOTIONS: Record<string, Motion> = {
  side: { keys: [hold(0.1, 'Undo the side panel', 'Close the side panel')] },
  cable: CABLE,
  ram: {
    keys: [
      hold(0.35, 'Press the two latches out', 'Click the two latches shut'),
      ...lift({
        rise: 260,
        away: [0, 0, 2200],
        sec: [0.5, 0.7],
        verbs: [
          'Lift the stick out of its socket',
          'Take the stick away',
          'Bring the stick over the socket',
          'Press the stick home',
        ],
      }),
    ],
  },
  cpu: {
    keys: [
      hold(0.45, 'Lift the load lever', 'Lower the load lever and lock it'),
      ...lift({
        rise: 200,
        away: [0, 0, 2600],
        sec: [0.5, 0.7],
        verbs: [
          'Lift the CPU straight up',
          'Take the CPU away',
          'Bring the CPU over the socket',
          'Lower the CPU into the socket',
        ],
      }),
    ],
  },
  // (a tower does not twist: it is long, and a turn swings its ends into the rear fan and the RAM; it eases straight up off the paste)
  cooler: {
    keys: [
      hold(0.5, 'Undo the four mounting screws', 'Tighten the four mounting screws'),
      k([0, 0, 420], 0.6, ['Ease the cooler off the CPU', 'Press the cooler onto the CPU']),
      k([0, 0, 3200], 0.9, ['Lift the cooler away', 'Bring the cooler over the CPU']),
    ],
  },
  // the loop's pump head is round: it twists a little about its axis as it rises, to break it free of the paste (its hoses are off by then)
  pump: {
    keys: [
      hold(0.5, 'Undo the four mounting screws', 'Tighten the four mounting screws'),
      {
        ...k([0, 0, 180], 0.5, ['Twist the pump head free of the paste', 'Press the pump head onto the CPU']),
        turn: PUMP_TWIST,
      },
      { ...k([0, 0, 3200], 0.8, ['Lift the pump away', 'Bring the pump over the CPU']), turn: PUMP_TWIST },
    ],
  },
  // the loop's hoses come off as one step before the pump or the radiator, and go on last (`sim/removal.ts` HOSES): the compression rings, then the ends slide
  // off their fittings (`slide`), then the pair is carried out on its own weight (`LoopHoses.pose`)
  hoses: {
    keys: [
      hold(0.35, 'Undo the compression rings', 'Tighten the compression rings'),
      { ...k([0, 0, 0], 0.45, ['Pull the hoses off the fittings', 'Push the hoses onto the fittings']), slide: 1 },
      { ...k([0, 0, 2800], 0.7, ['Lift the hoses out', 'Bring the hoses to the fittings']), slide: 1 },
    ],
  },
  radiator: {
    keys: [
      hold(0.5, 'Undo the radiator screws', 'Tighten the radiator screws'),
      k([0, 0, 500], 0.6, ['Pull the radiator off the fan mount', 'Press the radiator onto the fan mount']),
      k([0, 0, 3600], 0.9, ['Lift the radiator away', 'Bring the radiator over the mount']),
    ],
  },
  gpu: {
    tilt: 0.07,
    flat: true,
    keys: [
      hold(0.5, 'Undo the bracket screws', 'Tighten the bracket screws'),
      hold(0.35, 'Press the slot latch', 'The slot latch clicks'),
      k([0, 0, 520], 0.6, ['Pull the card out of the slot', 'Press the card into the slot']),
      k([0, 0, 3600], 0.9, ['Lift the card away', 'Bring the card over the slot']),
    ],
  },
  npu: {
    tilt: 0.07,
    flat: true,
    keys: [
      hold(0.45, 'Undo the bracket screw', 'Tighten the bracket screw'),
      hold(0.3, 'Press the slot latch', 'The slot latch clicks'),
      k([0, 0, 480], 0.55, ['Pull the card out of the slot', 'Press the card into the slot']),
      k([0, 0, 3200], 0.8, ['Lift the card away', 'Bring the card over the slot']),
    ],
  },
  nic: {
    tilt: 0.07,
    keys: [
      hold(0.4, 'Undo the bracket screw', 'Tighten the bracket screw'),
      k([0, 0, 420], 0.5, ['Pull the card out of the slot', 'Press the card into the slot']),
      k([0, 0, 2800], 0.7, ['Lift the card away', 'Bring the card over the slot']),
    ],
  },
  storage: {
    keys: [
      hold(0.45, 'Undo the retaining screw', 'Tighten the retaining screw'),
      k([0, 0, 300], 0.5, ['Slide the drive out', 'Slide the drive in']),
      k([0, 0, 2600], 0.7, ['Lift the drive away', 'Bring the drive over its bay']),
    ],
  },
  // a SATA drive on its tray (drivecage3d.ts): the latch frees it, it slides its whole length out of the cage toward the glass, then comes away
  tray: {
    keys: [
      hold(0.35, 'Press the tray latch', 'The tray latch clicks'),
      k([0, 0, 3650], 0.8, ['Slide the tray out of the cage', 'Slide the tray into the cage']),
      k([0, 600, 5200], 0.6, ['Take the drive away on its tray', 'Bring the tray to its bay']),
    ],
  },
  tpm: {
    keys: [
      k([0, 0, 220], 0.45, ['Pull the module off its header', 'Press the module onto its header']),
      k([0, 0, 2200], 0.6, ['Lift the module away', 'Bring the module over its header']),
    ],
  },
  'vrm-sink': {
    keys: [
      hold(0.4, 'Undo the push pins', 'Press the push pins in'),
      k([0, 0, 260], 0.45, ['Lift the heat sink off', 'Press the heat sink on']),
      k([0, 0, 2400], 0.65, ['Take the heat sink away', 'Bring the heat sink over the VRM']),
    ],
  },
  'ram-sink': {
    keys: [
      hold(0.4, 'Undo the push pins', 'Press the push pins in'),
      k([0, 0, 260], 0.45, ['Lift the heat sink off', 'Press the heat sink on']),
      k([0, 0, 2400], 0.65, ['Take the heat sink away', 'Bring the heat sink over the VRM']),
    ],
  },
};
