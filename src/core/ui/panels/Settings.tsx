// The SETTINGS screen (SPEC §5.6, screen 06; ticket #38): one screen for the picture and the interface, opened from the main menu, the game menu
// or the Build and Gallery screens. Five tabs on a rail (Quality, Display, Light, Detail, Interface). Tab reaches the rail; ← → move between tabs
// while the rail has the focus. Inside a tab: ↑ ↓ move between rows and ← → change the value of the row. Hold to peek fades the whole layer (mouse,
// keyboard or touch). Every change applies at once. Back and Esc return to the opener (`openSettings`, `closeSettings` in state.ts).
// The settings live in `app/graphics.ts`, the words in `graphicsui.ts`, the rows in `settingsRows.ts`, the keys in `settingsKeys.ts`.
// Styles: ui.css (the Settings section).
/* oxlint-disable import/max-dependencies -- the screen joins the settings stores, the cues and its own row, key and rail modules */
import { useState } from 'preact/hooks';
import { playCue } from '@/app/audio/engine';
import { sliderStep } from '@/app/audio/uiCues';
import * as appGraphics from '@/app/graphics';
import { must } from '@/core/sim/must';
import type { VNode } from 'preact';

import { closeSettings, settingsOpen } from '../state';

import { DisplayTitle } from '../kit/Pipeline';
import { settingsKeyDown, useOpening, usePeekRelease, useScreenFocus } from './settingsKeys';
import * as settingsRows from './settingsRows';
import { change, seekValue } from './settingsChange';
import * as settingsnav from './settingsnav';

/** Sets a slider and ticks when it crosses a 5 % step, as a range input does (`uiCues.ts`). */
function slideTo(r: settingsRows.SlideRow, v: number): void {
  const moved = sliderStep(r.min, r.max, v) !== sliderStep(r.min, r.max, r.value);
  r.set(v);
  if (moved) {
    playCue('ui_slider_tick');
  }
}

/** Where a row sits in the open tab. */
interface Place {
  i: number;
  on: boolean;
  setRow: (i: number) => void;
}

const rowName = (r: settingsRows.Row) => (
  <span class="st-name">
    <b>{r.label}</b>
    <span class="st-help">{r.help}</span>
  </span>
);

function pickRow(r: settingsRows.PickRow, { i, on, setRow }: Place) {
  const tabIndex = on ? 0 : -1;
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the row takes the focus and tells the screen
    <div
      key={r.key}
      class={`st-row ${on ? 'on' : ''}`}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
      role="group"
      aria-label={r.label}
      data-row={i}
      tabIndex={tabIndex}
      onFocus={() => {
        setRow(i);
      }}
    >
      {rowName(r)}
      <span class="st-vals" role="radiogroup" aria-label={r.label}>
        {r.options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a styled button in a radio group: an input has no text content
            role="radio"
            tabIndex={-1}
            aria-checked={id === r.value}
            class="st-val"
            data-cue="ui_value_change"
            onClick={() => {
              setRow(i);
              r.set(id);
            }}
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

function slideRow(r: settingsRows.SlideRow, { i, on, setRow }: Place) {
  const frac = (r.value - r.min) / (r.max - r.min);
  const text = `${Math.round(r.value * 100)} %`;
  return (
    <div
      key={r.key}
      class={`st-row ${on ? 'on' : ''}`}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a drawn slider with a name, help and value: a range input holds none
      role="slider"
      aria-label={r.label}
      aria-valuemin={r.min}
      aria-valuemax={r.max}
      aria-valuenow={r.value}
      aria-valuetext={text}
      data-row={i}
      tabIndex={on ? 0 : -1}
      onFocus={() => {
        setRow(i);
      }}
    >
      {rowName(r)}
      <span
        class="st-track"
        onPointerDown={(e) => {
          if (e.button !== 0) {
            return;
          }
          setRow(i);
          e.currentTarget.setPointerCapture(e.pointerId);
          slideTo(r, seekValue(r, e.currentTarget, e.clientX));
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            slideTo(r, seekValue(r, e.currentTarget, e.clientX));
          }
        }}
      >
        <i class="st-fill" style={{ width: `${frac * 100}%` }} />
        <i class="st-thumb" style={{ left: `${frac * 100}%` }} />
      </span>
      <b class="st-num">{text}</b>
    </div>
  );
}

const actRow = (r: settingsRows.ActRow, { i, on, setRow }: Place) => (
  <button
    key={r.key}
    type="button"
    class={`st-row st-act ${on ? 'on' : ''}`}
    data-cue="ui_click"
    data-row={i}
    tabIndex={on ? 0 : -1}
    onFocus={() => {
      setRow(i);
    }}
    onClick={r.run}
  >
    {rowName(r)}
  </button>
);

function rowEl(r: settingsRows.Row, at: Place) {
  if (r.kind === 'pick') {
    return pickRow(r, at);
  }
  return r.kind === 'slide' ? slideRow(r, at) : actRow(r, at);
}

const rail = (tab: number, selectTab: (i: number) => void) => (
  <div class="st-rail" role="tablist" aria-label="Settings groups">
    {settingsnav.SETTINGS_TABS.map((t, i) => (
      <button
        key={t.id}
        type="button"
        role="tab"
        id={`st-tab-${t.id}`}
        aria-selected={i === tab}
        aria-controls="st-list"
        tabIndex={i === tab ? 0 : -1}
        class="st-tab"
        data-cue="ui_tab_switch"
        onClick={() => {
          selectTab(i);
        }}
      >
        <span class="pl-tag st-tag" data-tag={t.tag} aria-hidden="true" />
        <span class="st-label">{t.name}</span>
      </button>
    ))}
  </div>
);

/** The open tab: its rows. */
interface ListView {
  id: settingsnav.SettingsTabId;
  rows: settingsRows.Row[];
  row: number;
  setRow: (i: number) => void;
  /** The frame figures under the Quality tab. */
  f: typeof appGraphics.frameStats.value;
}

const rowList = ({ id, rows, row, setRow, f }: ListView) => (
  <div class="st-list" id="st-list" role="tabpanel" aria-labelledby={`st-tab-${id}`}>
    {rows.map((r, i) => rowEl(r, { i, on: i === row, setRow }))}
    {id === 'quality' && (
      <p class="st-now">
        NOW {f.fps ? Math.round(f.fps) : '--'} fps · {f.ms ? f.ms.toFixed(1) : '--'} ms ·{' '}
        {f.w ? `${f.w} × ${f.h}` : '--'}
      </p>
    )}
  </div>
);

function footer(setPeek: (next: (held: boolean) => boolean) => void) {
  const peekOn = (ev: settingsnav.PeekEvent): void => {
    setPeek((held) => settingsnav.peekHeld(held, ev));
  };
  return (
    <footer class="st-foot">
      <button
        type="button"
        class="st-foot-btn st-peek"
        data-cue="ui_click"
        onPointerDown={(e) => {
          if (e.button === 0) {
            peekOn({ type: e.type, pointerType: e.pointerType });
          }
        }}
        onPointerLeave={(e) => {
          peekOn({ type: e.type, pointerType: e.pointerType });
        }}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            peekOn({ type: e.type, key: e.key });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
        }}
      >
        Hold to peek
      </button>
      <button type="button" class="st-foot-btn" data-cue="ui_click" onClick={appGraphics.resetGraphics}>
        Reset to defaults
      </button>
    </footer>
  );
}

/** The screen while it is open: the screen mounts on each opening, so its tab and row start fresh. */
export function SettingsScreen(): VNode | null {
  return settingsOpen.value ? <Settings /> : null;
}

export function Settings(): VNode {
  const { root, focusTab, focusRow } = useScreenFocus();
  const [tab, setTab] = useState(0);
  const [row, setRow] = useState(0);
  const [peek, setPeek] = useState(false);
  const { id } = must(settingsnav.SETTINGS_TABS[tab], `settings tab ${tab}`);
  const rows = settingsRows.rowsOf(id, appGraphics.graphics.value);
  const selectTab = (i: number): void => {
    setTab(i);
    setRow(0);
  };
  // Opens on Quality with the rail focused.
  useOpening(root, () => {
    focusTab(0);
  });
  usePeekRelease(peek, setPeek);

  const changeRow = (i: number, dir: 1 | -1): void => {
    change(must(rows[i], `settings row ${i}`), dir, slideTo);
  };
  const onKey = (e: KeyboardEvent): void => {
    const at = { tab, row, rowCount: rows.length, focusTab, focusRow, selectTab, setRow, changeRow };
    settingsKeyDown(e, at);
  };

  const f = appGraphics.frameStats.value;
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a full screen layer that takes the keys
    <div
      class={`pl-menu settings ${peek ? 'peek' : ''}`}
      ref={root}
      onKeyDown={onKey}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box and open state
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <button class="pl-back" type="button" data-cue="ui_back" onClick={closeSettings}>
        ← Back<span class="pl-esc">Esc</span>
      </button>
      <div class="pl-stack st-stack">
        <DisplayTitle lines={['Settings']} lit={4} meta="WB · settings · kept on this device, not in the save" />
        {rail(tab, selectTab)}
        {rowList({ id, rows, row, setRow, f })}
        {footer(setPeek)}
        <p class="pl-hints">← → category ↑ ↓ option Space peek Esc back</p>
      </div>
    </div>
  );
}
