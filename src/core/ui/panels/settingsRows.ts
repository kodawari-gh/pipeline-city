// The Settings screen's rows, tab by tab, built from the live settings. `Settings.tsx` draws them.
import * as appGraphics from '@/app/graphics';
import { audioMix, setMuted, setSlider, SLIDER_IDS, SLIDER_LABEL } from '@/app/audio/mix';
import { MIX } from '@/app/audio/mixTokens';
import { setUiScale, uiScale, UI_SCALE_MAX, UI_SCALE_MIN } from '../state';
import { PRESET_INFO, tierNote } from './graphicsui';
import type * as settingsnav from './settingsnav';

/** A row of values: ← → change it, a click picks one. */
export interface PickRow {
  kind: 'pick';
  key: string;
  label: string;
  help: string;
  options: [string, string][];
  value: string | null;
  set: (id: string) => void;
}
/** A slider: ← → move it one step, a click or drag sets it. */
export interface SlideRow {
  kind: 'slide';
  key: string;
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  value: number;
  set: (v: number) => void;
}
/** A button row. */
export interface ActRow {
  kind: 'act';
  key: string;
  label: string;
  help: string;
  run: () => void;
}
export type Row = PickRow | SlideRow | ActRow;

/** The options of the picture, each with what it does in a line. */
const FPS_ROW = {
  key: 'fps',
  label: 'Frame limit',
  help: 'Saves power and heat. Off runs at the rate of the screen.',
} as const;

interface ChoiceInfo {
  key: appGraphics.Choice;
  label: string;
  help: string;
}
const LIGHT: ChoiceInfo[] = [
  { key: 'shadows', label: 'Shadows', help: 'The size of the shadow maps. Off draws the fastest room.' },
  {
    key: 'lights',
    label: 'Room lamps',
    help: "The most real-time lights at once, the window's and the case's included. All has no cap.",
  },
  { key: 'lightShadows', label: 'Lamp shadows', help: "Do the room's lamps cast shadows." },
  { key: 'ao', label: 'Ambient occlusion', help: 'Soft contact shadows in corners and under parts.' },
  { key: 'bloom', label: 'Bloom', help: 'The glow round the RGB, the screen and the lamp.' },
];
const DETAIL: ChoiceInfo[] = [
  { key: 'msaa', label: 'Anti-aliasing', help: 'Smooths the edges of every part.' },
  { key: 'textures', label: 'Textures', help: 'How sharp the board, the dies and their names are up close.' },
  { key: 'filtering', label: 'Filtering', help: 'Keeps textures sharp at a slant.' },
  { key: 'live', label: 'Live chips', help: 'How often and how sharply the running dies and the lit traces draw.' },
  { key: 'particles', label: 'Particles', help: 'Smoke off a burnt part, and the airflow lens.' },
];

/** What auto-adjust can take away, by the option's name in the panel. */
const LOWERED: readonly (readonly [keyof appGraphics.Graphics, string])[] = [
  ['ao', 'ambient occlusion'],
  ['scale', 'render scale'],
  ['bloom', 'bloom'],
  ['msaa', 'anti-aliasing'],
  ['live', 'live chips'],
  ['shadows', 'sun shadows'],
  ['lightShadows', 'lamp shadows'],
  ['fps', 'frame limit'],
];

const ON_OFF: [string, string][] = [
  ['off', 'Off'],
  ['on', 'On'],
];

const opts = (list: readonly (readonly [string | number, string])[]): [string, string][] =>
  list.map(([v, n]) => [String(v), n]);

const pickChoice = ({ key, label, help }: ChoiceInfo, g: appGraphics.Graphics): PickRow => ({
  kind: 'pick',
  key,
  label,
  help,
  options: opts(appGraphics.CHOICES[key]),
  value: String(g[key]),
  set: (id) => {
    appGraphics.setGraphic(key, Number(id));
  },
});

const slide = (row: Omit<SlideRow, 'kind' | 'step'>): SlideRow => ({ kind: 'slide', step: 0.05, ...row });

function qualityRows(g: appGraphics.Graphics): Row[] {
  const preset = appGraphics.presetOf(g),
    rec = appGraphics.tierRecord.value;
  const rows: Row[] = [
    {
      kind: 'pick',
      key: 'preset',
      label: 'Preset',
      help: preset ? PRESET_INFO[preset].line : 'Custom: your own mix of the options on the other tabs',
      options: opts(appGraphics.PRESET_NAMES),
      value: preset,
      set: (id) => {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the ids are PRESET_NAMES' own keys
        appGraphics.setPreset(id as appGraphics.Preset);
      },
    },
    {
      kind: 'pick',
      key: 'device',
      label: 'Device',
      help: tierNote(rec),
      options: [['auto', 'Auto'], ...opts(appGraphics.TIER_NAMES)],
      value: rec.mode === 'auto' ? 'auto' : rec.tier,
      set: (id) => {
        if (id === 'auto') {
          appGraphics.setAutoTier();
        } else {
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the other ids are TIER_NAMES' own keys
          appGraphics.setTier(id as appGraphics.Tier);
        }
      },
    },
  ];
  if (appGraphics.autoStep.value) {
    rows.push(retryRow(g));
  }
  return rows;
}

/** Shown after auto-adjust lowered the picture: what it took away, and a way to try again. */
function retryRow(g: appGraphics.Graphics): ActRow {
  const e = appGraphics.effective.value;
  const names = LOWERED.filter(([k]) => e[k] !== g[k]).map(([, name]) => name);
  return {
    kind: 'act',
    key: 'retry',
    label: 'Try again',
    help: `Frames were slow, so auto-adjust lowered ${names.join(', ')}.`,
    run: appGraphics.retryPicture,
  };
}

function displayRows(g: appGraphics.Graphics): Row[] {
  return [
    slide({
      key: 'scale',
      label: 'Render scale',
      help: "The pixels the picture draws, as a share of the screen's.",
      min: appGraphics.SCALE_MIN,
      max: appGraphics.SCALE_MAX,
      value: g.scale,
      set: (v) => {
        appGraphics.setGraphic('scale', v);
      },
    }),
    pickChoice(FPS_ROW, g),
    slide({
      key: 'brightness',
      label: 'Brightness',
      help: "The picture's exposure. Presets leave it alone.",
      min: appGraphics.BRIGHT_MIN,
      max: appGraphics.BRIGHT_MAX,
      value: g.brightness,
      set: (v) => {
        appGraphics.setGraphic('brightness', v);
      },
    }),
    {
      kind: 'pick',
      key: 'auto',
      label: 'Auto-adjust',
      help: 'Lowers the picture while the frames stay under 30 FPS.',
      options: ON_OFF,
      value: g.auto ? 'on' : 'off',
      set: (id) => {
        appGraphics.setGraphic('auto', id === 'on');
      },
    },
  ];
}

/** The Interface tab: the UI size, then the sound. */
function interfaceRows(): Row[] {
  const mix = audioMix.value;
  const soundStep = MIX.sliders.stepPercent / 100;
  return [
    slide({
      key: 'ui',
      label: 'UI size',
      help: 'The whole interface, smaller or larger.',
      min: UI_SCALE_MIN,
      max: UI_SCALE_MAX,
      value: uiScale.value,
      set: setUiScale,
    }),
    {
      kind: 'pick',
      key: 'mute',
      label: 'Mute',
      help: 'Silences the whole game. Sound settings stay on this device.',
      options: ON_OFF,
      value: mix.muted ? 'on' : 'off',
      set: (id) => {
        setMuted(id === 'on');
      },
    },
    ...SLIDER_IDS.map((id): SlideRow => ({
      kind: 'slide',
      key: `vol-${id}`,
      label: SLIDER_LABEL[id],
      help: `The ${SLIDER_LABEL[id].toLowerCase()} volume.`,
      min: 0,
      max: 1,
      step: soundStep,
      value: mix[id] / 100,
      set: (v) => {
        setSlider(id, Math.round(v * 100));
      },
    })),
  ];
}

const TAB_ROWS: Record<settingsnav.SettingsTabId, (g: appGraphics.Graphics) => Row[]> = {
  quality: qualityRows,
  display: displayRows,
  light: (g) => LIGHT.map((r) => pickChoice(r, g)),
  detail: (g) => DETAIL.map((r) => pickChoice(r, g)),
  interface: interfaceRows,
};

/** The rows of one tab, from the live settings. */
export function rowsOf(tab: settingsnav.SettingsTabId, g: appGraphics.Graphics): Row[] {
  return TAB_ROWS[tab](g);
}
