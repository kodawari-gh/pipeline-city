import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { ejectKey, formatDrive, plugKey, powerButton, powerCycle, uninstall, uninstallOs } from '@/app/store';
import type * as picker from './picker';

type ActionId = picker.PickerAction['id'];

/** What each button does, for the part or key the action names. */
const RUN: Record<ActionId, (a: picker.PickerAction) => void> = {
  power: () => {
    powerButton();
  },
  powerCycle: () => {
    powerCycle();
  },
  plug: ({ keyId }) => {
    if (keyId !== undefined) {
      plugKey(keyId);
    }
  },
  eject: () => {
    ejectKey();
  },
  uninstall: ({ deviceId }) => {
    if (deviceId !== undefined && deviceId !== '') {
      uninstall(deviceId);
    }
  },
  uninstallOs: () => {
    uninstallOs();
  },
  formatDrive: ({ deviceId }) => {
    if (deviceId !== undefined && deviceId !== '') {
      formatDrive(deviceId, true);
    }
  },
};

/** The actions that wipe a drive take two presses (the first asks, the second does it): what the button asks. */
const CONFIRM: Partial<Record<ActionId, string>> = {
  uninstallOs: 'Really uninstall? The drive is wiped',
  formatDrive: 'Really format? The drive is wiped',
};

const HELP: Partial<Record<ActionId, string>> = {
  formatDrive: 'Writes a fresh filesystem on the drive. Everything on it is lost, datasets too.',
  uninstallOs: 'Takes the OS off its drive and back into your inventory. The drive is wiped.',
  uninstall: 'Takes it out of the machine and into your inventory (a processor takes its cooler along).',
};

export function Action({ a }: { a: picker.PickerAction }): JSX.Element {
  const [armed, setArmed] = useState(false);
  const ask = CONFIRM[a.id];
  const run = (): void => {
    if (ask !== undefined && !armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    RUN[a.id](a);
  };
  return (
    <button
      type="button"
      class={a.primary === true || armed ? 'primary' : ''}
      disabled={Boolean(a.why)}
      title={a.why ?? HELP[a.id]}
      onClick={run}
    >
      {armed && ask !== undefined ? ask : a.label}
    </button>
  );
}
