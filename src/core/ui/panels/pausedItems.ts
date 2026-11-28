// The entries of the Paused screen's utility lists (Files, Tools, Help): one builder per label (Paused.ts).

import { exportSave, toggleZoomSlow, zoomSlowOn } from '@/app/store';
import { traceOpen } from '@/app/scrub';
import type { Snapshot } from '@/worker/game/game';
import { statusChip } from '../logic';
import {
  billOpen,
  openMilestones,
  replayTutorial,
  resetHints,
  skipTutorial,
  statsOpen,
  toggleNet,
  toggleOs,
  toggleStats,
} from '../state';
import { openNewGame } from './newGameState';

/** A row of a utility list: its text (today's wording, with the toggled state), its title and its action. */
export interface Item {
  label: string;
  text: string;
  title?: string;
  danger?: boolean;
  info?: boolean;
  run: () => void;
}

/** What the builders read: the snapshot, the HUD chips that the phone bar hides, and the screen's own actions. */
export interface ItemCtx {
  readonly s: Snapshot | null;
  readonly bill: { text: string } | null;
  readonly net: { text: string; title: string } | null;
  readonly close: () => void;
  readonly pickFile: () => void;
}

/** The entry for a label, or null when the HUD does not show it now (no power bill, no net, no OS). */
type Make = (label: string, c: ItemCtx) => Item | null;

/** An action that closes the screen after it runs. */
const thenClose = (c: ItemCtx, act: () => void) => () => {
  act();
  c.close();
};

/** An action that closes the screen before it runs. */
const closeThen = (c: ItemCtx, act: () => void) => () => {
  c.close();
  act();
};

/** The action of an entry that only shows a state. */
const NOTHING = (): void => undefined;

const toggleTrace = () => {
  traceOpen.value = !traceOpen.value;
};

const machine: Make = (label, c) => {
  if (!c.s) {
    return null;
  }
  const chip = statusChip(c.s);
  return { label, text: `Machine ${chip.text.toLowerCase()}`, title: chip.title, info: true, run: NOTHING };
};

const os: Make = (label, c) => {
  const o = c.s?.os;
  return o
    ? {
        label,
        text: `OS ${o.spool.used}/${o.spool.slots}`,
        title: 'The operating system: resource monitor, job queue and apps',
        run: closeThen(c, toggleOs),
      }
    : null;
};

const FILES: Record<string, Make> = {
  'Export game': (label, c) => ({
    label,
    text: label,
    title: 'Download your game as a file',
    run: thenClose(c, () => {
      exportSave();
    }),
  }),
  'Import game': (label, c) => ({ label, text: label, title: 'Load a game file', run: c.pickFile }),
  'New game': (label, c) => ({
    label,
    text: label,
    title: 'Start a fresh game (asks first)',
    danger: true,
    run: closeThen(c, () => {
      openNewGame();
    }),
  }),
};

const TOOLS: Record<string, Make> = {
  Stats: (label, c) => ({ label, text: statsOpen.value ? 'Hide stats' : 'Stats', run: thenClose(c, toggleStats) }),
  Trace: (label, c) => ({
    label,
    text: traceOpen.value ? 'Hide trace' : 'Trace',
    title: 'Watch what the CPU and the OS do, event by event, and step the paused machine',
    run: thenClose(c, toggleTrace),
  }),
  Levels: (label, c) => ({
    label,
    text: label,
    title: 'All the levels and what they unlock',
    run: thenClose(c, openMilestones),
  }),
  'Power bill': (label, c) =>
    c.bill
      ? {
          label,
          text: c.bill.text,
          title: 'Power bill: the rate and the figures behind it',
          run: closeThen(c, () => {
            billOpen.value = true;
          }),
        }
      : null,
  Machine: machine,
  Network: (label, c) => (c.net ? { label, text: c.net.text, title: c.net.title, run: closeThen(c, toggleNet) } : null),
  OS: os,
  'Zoom slow': (label) => ({
    label,
    text: `Zoom slow ${zoomSlowOn.value ? 'on' : 'off'}`,
    title: 'Slow motion when zoomed in: the machine runs slower while you zoom in',
    run: () => {
      toggleZoomSlow();
    },
  }),
};

const HELP: Record<string, Make> = {
  'Replay tutorial': (label, c) => ({
    label,
    text: label,
    title: 'Run the tutorial again from the start',
    run: thenClose(c, () => {
      if (c.s) {
        replayTutorial(c.s);
      }
    }),
  }),
  'Skip tutorial': (label, c) => ({ label, text: label, title: 'Stop the tutorial', run: thenClose(c, skipTutorial) }),
  'Show hints again': (label, c) => ({
    label,
    text: label,
    title: 'Show the hints you have dismissed',
    run: thenClose(c, resetHints),
  }),
};

const ITEMS: Record<string, Make> = { ...FILES, ...TOOLS, ...HELP };

/** The entries of a list for its labels, without the ones the HUD does not show now. */
export function itemsOf(labels: readonly string[], c: ItemCtx): Item[] {
  return labels.flatMap((l) => {
    const it = ITEMS[l]?.(l, c) ?? null;
    return it ? [it] : [];
  });
}
