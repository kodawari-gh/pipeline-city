// The motions of the case, what is fixed to it, the board and the monitor (buildmotion.ts).
import { fanMotion, hold, k } from './keys';
import type { Motion } from './types';

export const SHELL_PART_MOTIONS: Record<string, Motion> = {
  // the shroud's cover comes off first: the supply slides off the rear wall (its rear leaves the wall's opening, it has the room: `basement3d.ts`), then comes out through the shroud's open side
  shroud: {
    keys: [
      hold(0.3, 'Undo the two cover thumbscrews', 'Tighten the two cover thumbscrews'),
      k([0, 0, 2600], 0.7, ['Take the shroud cover off', 'Put the shroud cover on']),
    ],
  },
  psu: {
    keys: [
      hold(0.5, 'Undo the four rear screws', 'Tighten the four rear screws'),
      k([240, 0, 0], 0.6, ['Slide the supply off the rear wall', 'Slide the supply back against the rear wall']),
      k([240, 0, 2800], 0.9, ['Lift the supply out of the shroud', 'Bring the supply into the shroud']),
    ],
  },
  // a fan comes off its own wall first (the top fan down, the front and rear fans inward), then out through the open side
  fan: fanMotion([0, 0, 420]),
  // a heat sink's fan sits in a housing under a cover with a round opening: it cannot rise through the cover, it slides out of the housing's open west end (the fan square is 920, the housing 980)
  'fan-sink': {
    keys: [
      hold(0.4, 'Undo the four fan screws', 'Tighten the four fan screws'),
      k([-1100, 0, 0], 0.7, ['Slide the fan out of its housing', 'Slide the fan into its housing']),
      k([-1100, 0, 3000], 0.7, ['Lift the fan away', 'Bring the fan over its housing']),
    ],
  },
  'fan-front': fanMotion([-160, 0, 0]),
  'fan-top': fanMotion([0, -160, 0]),
  'fan-rear': fanMotion([0, 0, 120]),
  // a fan on a radiator's mount is sandwiched between the case panel and the radiator (the screws go through the panel, the fan and into the radiator): it slides out along the
  // radiator, never down into it
  'fan-rad': {
    keys: [
      hold(0.4, 'Undo the fan screws', 'Tighten the fan screws'),
      k([0, 0, 3000], 0.8, ['Slide the fan out along the radiator', 'Slide the fan in along the radiator']),
    ],
  },
  // the radiator with the fans on it: the screws come out through the case panel, and the whole assembly leaves together
  assembly: {
    keys: [
      hold(0.5, 'Undo the screws through the panel', 'Tighten the screws through the panel'),
      k([0, 0, 500], 0.6, [
        'Pull the radiator and its fans off the panel',
        'Press the radiator and its fans onto the panel',
      ]),
      k([0, 0, 3600], 0.9, ['Carry the radiator away with its fans', 'Bring the radiator and its fans over the mount']),
    ],
  },
  display: {
    keys: [
      hold(0.3, 'Switch the monitor off', 'Switch the monitor on'),
      k([0, 600, 0], 0.5, ['Lift the monitor off the desk', 'Set the monitor on the desk']),
      k([0, 600, 3400], 0.9, ['Carry the monitor away', 'Bring the monitor over the desk']),
    ],
  },
  // (the board stands on its studs: it lifts just off them, slides its ports out of the rear opening, and only then comes away)
  board: {
    keys: [
      hold(0.6, 'Undo the board screws', 'Tighten the board screws'),
      k([0, 0, 90], 0.4, ['Lift the board off its standoffs', 'Lower the board onto its standoffs']),
      k([260, 0, 90], 0.5, ['Slide the ports out of the rear opening', 'Slide the ports into the rear opening']),
      k([260, 0, 4200], 1, ['Take the board away', 'Bring the board over the tray']),
    ],
  },
  case: {
    keys: [
      k([0, 0, 0], 0.4, ['Set the case aside', 'Set the case down']),
      k([0, 0, 5200], 1.1, ['Take the case away', 'Bring the case over the desk']),
    ],
  },
};
