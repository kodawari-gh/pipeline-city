// The graphics options and presets (docs/UI.md "Graphics panel"). Each option's list of `CHOICES` runs from cheap to dear; what a level means in numbers sits
// with the code that uses it (`post.ts`, `room3d/`, `chips3d.ts`).
import type { Choice, Graphics, Preset, PresetOptions } from './graphicsTypes';

/** Every value an option can take, with its name in the panel. */
export const CHOICES: Record<Choice, readonly (readonly [number, string])[]> = {
  msaa: [
    [0, 'Off'],
    [2, '2x'],
    [4, '4x'],
    [8, '8x'],
  ],
  ao: [
    [0, 'Off'],
    [1, 'Low'],
    [2, 'High'],
    [3, 'Ultra'],
  ],
  bloom: [
    [0, 'Off'],
    [1, 'Soft'],
    [2, 'Full'],
  ],
  shadows: [
    [0, 'Off'],
    [1, 'Low'],
    [2, 'Med'],
    [3, 'High'],
    [4, 'Ultra'],
  ],
  lights: [
    [4, '4'],
    [8, '8'],
    [0, 'All'],
  ],
  lightShadows: [
    [0, 'Off'],
    [1, 'On'],
  ],
  textures: [
    [0, 'Low'],
    [1, 'Med'],
    [2, 'High'],
    [3, 'Ultra'],
  ],
  filtering: [
    [2, '2x'],
    [4, '4x'],
    [8, '8x'],
    [16, '16x'],
  ],
  live: [
    [0, 'Low'],
    [1, 'Med'],
    [2, 'High'],
    [3, 'Ultra'],
  ],
  particles: [
    [0, 'Off'],
    [1, 'Low'],
    [2, 'High'],
  ],
  fps: [
    [30, '30'],
    [60, '60'],
    [120, '120'],
    [0, 'Off'],
  ],
};

export const SCALE_MIN = 0.5,
  SCALE_MAX = 1.5,
  BRIGHT_MIN = 0.7,
  BRIGHT_MAX = 1.3;

/** `high` is the look the game is tuned on: the default. */
export const PRESETS: Record<Preset, PresetOptions> = {
  low: {
    scale: 0.75,
    msaa: 0,
    ao: 0,
    bloom: 0,
    shadows: 0,
    lights: 4,
    lightShadows: 0,
    textures: 0,
    filtering: 2,
    live: 0,
    particles: 0,
  },
  medium: {
    scale: 0.75,
    msaa: 2,
    ao: 1,
    bloom: 1,
    shadows: 2,
    lights: 0,
    lightShadows: 0,
    textures: 1,
    filtering: 4,
    live: 1,
    particles: 1,
  },
  high: {
    scale: 1,
    msaa: 4,
    ao: 2,
    bloom: 2,
    shadows: 3,
    lights: 0,
    lightShadows: 1,
    textures: 2,
    filtering: 8,
    live: 2,
    particles: 2,
  },
  ultra: {
    scale: 1,
    msaa: 8,
    ao: 3,
    bloom: 2,
    shadows: 4,
    lights: 0,
    lightShadows: 1,
    textures: 3,
    filtering: 16,
    live: 3,
    particles: 2,
  },
};
export const PRESET_NAMES: readonly (readonly [Preset, string])[] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['ultra', 'Ultra'],
];

export const DEFAULTS: Graphics = { ...PRESETS.high, fps: 60, brightness: 1, auto: false };
