import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { must } from '../../cpu/sim/must';
import { setJobKinds, setLevel } from '@/app/store';
import type { Snapshot } from '@/worker/game/game';
import { dexEntry, DEX_GROUPS, taskLevel } from '../../jobs/sim/jobdex';
import type * as jobdexTypes from '../../jobs/sim/jobdex';
import { JOB_CLASSES, levelDef, MAX_LEVEL } from '../../economy/sim/levels';
import { useEscape } from './useEscape';

// The sandbox's "Level and jobs" button and panel (docs/SANDBOX.md): pick the rules level and switch single kinds of job on or off for the natural
// arrivals. Sandbox only (Hud.tsx). Styles are in ui.css (the sandbox section). The chip's own popover (SandboxTools.tsx) is unchanged.

/** Every kind of job a group lists that can arrive (the planned ones cannot). */
const groupIds = (ids: readonly string[]) =>
  ids.filter((id) => {
    const e = dexEntry(id);
    return e !== undefined && e.planned !== true;
  });

/** The arrival mix of a level as "cli 100%, scan 20% ...", for the line under the level grid. */
function mixLine(level: number): string {
  const { mix } = levelDef(level);
  const shares = JOB_CLASSES.map((c) => [c.id, mix[c.id] ?? 0] as const).filter(([, v]) => v > 0);
  const total = shares.reduce((n, [, v]) => n + v, 0) || 1;
  return shares.map(([id, v]) => `${id} ${Math.round((100 * v) / total)}%`).join(', ');
}

/** Switches the kinds in `ids` on or off, keeping every other choice. */
type SetKinds = (ids: readonly string[], on: boolean) => void;

function LevelRows({ level }: { level: number }) {
  return (
    <>
      <h4>Level</h4>
      <div class="sbj-level">
        <input
          type="range"
          data-cue="ui_slider_tick"
          min={1}
          max={MAX_LEVEL}
          step={1}
          value={level}
          aria-label="Rules level"
          aria-valuetext={`${level}: ${levelDef(level).name}`}
          onInput={(e) => setLevel(Number(e.currentTarget.value))}
        />
        <b class="sbx-val">{level}</b>
      </div>
      <div class="sbx-msg">
        <b>{levelDef(level).name}</b>. Arrivals: {mixLine(level)}.
      </div>
    </>
  );
}

function KindButton({ s, id, set }: { s: Snapshot; id: string; set: SetKinds }) {
  const e = must(dexEntry(id), `job kind ${id}`),
    isOn = !s.level.kindsOff.includes(id);
  const atLevel = taskLevel(e) <= s.level.level,
    classOff = s.level.classesOff.includes(e.cls);
  const classWhy = classOff ? `Its class (${e.cls}) is switched off in the sandbox tools.` : undefined;
  const why = atLevel ? classWhy : `Starts arriving at level ${taskLevel(e)}. Raise the level, or spawn one by hand.`;
  return (
    <button
      type="button"
      class={`sbj-kind${isOn ? ' on' : ''}${why === undefined ? '' : ' dim'}`}
      data-cue="ui_toggle"
      aria-pressed={isOn}
      title={why ?? e.blurb}
      onClick={() => {
        set([id], !isOn);
      }}
    >
      {e.name}
      {!atLevel && <span class="sbj-lvl">L{taskLevel(e)}</span>}
    </button>
  );
}

interface GroupProps {
  s: Snapshot;
  g: jobdexTypes.DexGroup;
  shown: boolean;
  onFold: () => void;
  set: SetKinds;
}

function GroupHead({ g, ids, s, shown, onFold, set }: GroupProps & { ids: readonly string[] }) {
  const onCount = ids.filter((id) => !s.level.kindsOff.includes(id)).length,
    full = onCount === ids.length;
  const some = onCount ? 'some' : 'off',
    state = full ? 'on' : some;
  return (
    <div class="sbj-head">
      <button type="button" class="sbj-fold" data-cue="ui_click" aria-expanded={shown} onClick={onFold}>
        <span class="chev" aria-hidden="true">
          ›
        </span>{' '}
        {g.name}{' '}
        <span class="sbj-count">
          {onCount}/{ids.length}
        </span>
      </button>
      <button
        type="button"
        class={`sbj-tog ${state === 'off' ? '' : state}`}
        data-cue="ui_toggle"
        aria-pressed={full}
        aria-label={`${g.name}: ${full ? 'all off' : 'all on'}`}
        title={full ? 'Switch the whole group off' : 'Switch the whole group on'}
        onClick={() => {
          set(ids, !full);
        }}
      >
        {state}
      </button>
    </div>
  );
}

function Group({ s, g, shown, onFold, set }: GroupProps) {
  const ids = groupIds(g.ids);
  if (ids.length === 0) {
    return null;
  }
  return (
    <section class={`sbj-group${shown ? ' open' : ''}`} style={{ '--grp': g.color }}>
      <GroupHead s={s} g={g} shown={shown} onFold={onFold} set={set} ids={ids} />
      {shown && (
        <div class="sbj-kinds">
          {ids.map((id) => (
            <KindButton key={id} s={s} id={id} set={set} />
          ))}
        </div>
      )}
    </section>
  );
}

/** The heading with the count of kinds that are on, and the buttons that switch them all. */
function KindsHead({ all, on, set }: { all: readonly string[]; on: number; set: SetKinds }) {
  return (
    <>
      <h4>
        Kinds of job{' '}
        <span class="sbj-count">
          {on}/{all.length}
        </span>
      </h4>
      <div class="sbx-row">
        <button
          type="button"
          data-cue="ui_click"
          onClick={() => {
            set(all, true);
          }}
          title="Let every kind of job arrive again"
        >
          All on
        </button>
        <button
          type="button"
          data-cue="ui_click"
          onClick={() => {
            set(all, false);
          }}
          title="Stop every kind of job: nothing arrives until you spawn one or switch a kind on"
        >
          All off
        </button>
      </div>
    </>
  );
}

function KindRows({
  s,
  opened,
  setOpened,
}: {
  s: Snapshot;
  /** The groups whose kinds are listed one by one (the rest show one line each). */
  opened: Record<string, boolean>;
  setOpened: (o: Record<string, boolean>) => void;
}) {
  const off = s.level.kindsOff;
  const all = DEX_GROUPS.flatMap((g) => groupIds(g.ids));
  const allOn = all.filter((id) => !off.includes(id)).length;
  const set: SetKinds = (ids, on) => {
    const rest = off.filter((id) => !ids.includes(id));
    setJobKinds(on ? rest : [...rest, ...ids]);
  };
  return (
    <>
      <KindsHead all={all} on={allOn} set={set} />
      <div class="sbj-groups">
        {DEX_GROUPS.map((g) => {
          const shown = Boolean(opened[g.id]);
          return (
            <Group
              key={g.id}
              s={s}
              g={g}
              shown={shown}
              onFold={() => {
                setOpened({ ...opened, [g.id]: !shown });
              }}
              set={set}
            />
          );
        })}
      </div>
    </>
  );
}

export function SandboxJobs({ s }: { s: Snapshot }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const btn = useRef<HTMLButtonElement>(null);
  const { level } = s.level;

  // Escape closes the panel (and returns focus to its button).
  useEscape(open, setOpen, btn);

  return (
    <div class="sbx">
      <button
        type="button"
        data-cue="ui_click"
        ref={btn}
        class={`sbx-chip sbj-btn ${open ? 'on' : ''}`}
        aria-expanded={open}
        aria-controls="sbj-panel"
        title="Sandbox: pick the level the rules follow and which kinds of job arrive."
        onClick={() => {
          setOpen(!open);
        }}
      >
        LEVEL {level} · JOBS
      </button>
      {open && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal
        <div id="sbj-panel" class="card sbx-pop sbj-pop" role="dialog" aria-label="Sandbox level and jobs">
          <LevelRows level={level} />
          <KindRows s={s} opened={opened} setOpened={setOpened} />
          <div class="sbx-msg">A kind arrives when its class is on, the level has reached it and it is on here.</div>
        </div>
      )}
    </div>
  );
}
