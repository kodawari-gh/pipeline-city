// What the HUD bar and the Paused screen need from features: the one place that imports it.

import { hudNetChip } from '../../features/network/ui/netui';
import { currentStep } from '../../features/tutorial/ui/tutorial';
import type { PausedFeatures } from './panels/Paused';
import { tutorial } from './state';

export const netChipOf = hudNetChip;

/** What the Paused screen needs from two features (it imports none itself). */
export const PAUSED_FEATURES: PausedFeatures = {
  netChip: netChipOf,
  tutorialOn: (s) => currentStep(s, tutorial.value) !== null,
};
