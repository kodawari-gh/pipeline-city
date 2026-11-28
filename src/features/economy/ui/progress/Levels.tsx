import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Snapshot } from '@/worker/game/game';
import { Icon } from '@/core/ui/kit/Icons';
import * as levelUi from './levelui';
import { fmtNum } from '@/core/ui/logic';
import { PartArt } from '../shop/PartArt';
import { useModalFocus } from './milestoneFocus';
import { closeMilestones, dismissLevelUp, levelUp, milestones, openMilestones } from '@/core/ui/state';

/**
 * The HUD level bar: level number and name, a thin progress bar to the next threshold and the client base as a fraction.
 * Hover explains "client base" in plain words; a click opens the milestone screen. In the sandbox it is a chip
 * ("rules level N") because the sandbox pins the rules level and has no progress.
 */
export function LevelBar({ s }: { s: Snapshot }): JSX.Element {
  const m = levelUi.levelBar(s);
  if (m.sandbox) {
    return (
      <button
        type="button"
        class="lvl-chip"
        data-cue="ui_click"
        data-cue-next="ui_transition_in"
        title={m.tooltip}
        aria-label={`Rules level ${m.level}, ${m.name}. Open the levels`}
        onClick={() => {
          openMilestones();
        }}
      >
        {m.label}
      </button>
    );
  }
  // Progress as small cells: the next threshold when it is 10 or less, else 10 cells. Filled cells round the progress.
  const { next } = s.level;
  const n = next !== null && next <= 10 ? next : 10;
  const filled = Math.round((m.pct / 100) * n);
  return (
    <button
      type="button"
      class={`lvl ${m.atMax ? 'max' : ''}`}
      data-cue="ui_click"
      data-cue-next="ui_transition_in"
      title={m.tooltip}
      aria-label={`Level ${m.level}, ${m.name}. Client base ${m.label}. Open the levels`}
      onClick={() => {
        openMilestones();
      }}
    >
      <span class="lvl-n">{m.level}</span>
      <span class="lvl-name">{m.name}</span>
      <span class="lvl-cells" aria-hidden="true">
        {Array.from({ length: n }, (_, i) => (
          <i key={i} class={i < filled ? 'on' : ''} />
        ))}
      </span>
      <span class="lvl-num">
        {m.label}
        {m.atMax ? ' +' : <span class="lvl-word"> clients</span>}
      </span>
    </button>
  );
}

/** One unlocked (or coming) item: its illustration, or its kind's icon when it has no art yet, and its name. */
function UnlockChip({ u, small }: { u: levelUi.MilestoneUnlock; small?: boolean }) {
  const art = levelUi.hasArt(u.id, u.kind, u.planned);
  return (
    <span
      class={`ut ${small === true ? 'small' : ''} ${u.planned ? 'planned' : ''}`}
      title={u.planned ? `${u.name}: planned, not in the game yet` : u.name}
    >
      <span class="ut-art">
        {art ? (
          <PartArt id={u.id} size={small === true ? 30 : 48} />
        ) : (
          <Icon name={u.icon} size={small === true ? 14 : 22} />
        )}
      </span>
      <span class="ut-name">{u.name.split(' (')[0]}</span>
    </span>
  );
}

/** A level's rules as chips: how long clients wait, what they pay and the new kinds of work. */
function RowRules({ r }: { r: levelUi.MilestoneRow }) {
  const pay = r.pay === 'bigger';
  const strict = r.patience === 'stricter';
  return (
    <div class="ms-chips">
      <span
        class="chip"
        title={`Clients wait about ${r.waitS} s${strict ? ': less patient than the level before' : ''}.`}
      >
        <Icon name="clock" size={11} /> {r.waitS} s
        {strict && (
          <span class="ms-arrow down" aria-label="stricter">
            &#9660;
          </span>
        )}
      </span>
      <span class="chip" title={`Payouts x${fmtNum(r.payMul, 2)}${pay ? ': bigger than the level before' : ''}.`}>
        <Icon name="dollar" size={11} /> x{fmtNum(r.payMul, 2)}
        {pay && (
          <span class="ms-arrow up" aria-label="bigger">
            &#9650;
          </span>
        )}
      </span>
      {r.newJobs.map((j) => (
        <span class="chip" key={j.id} title={`New clients: ${j.hint}`}>
          <Icon name={j.icon} size={11} /> {j.label}
        </span>
      ))}
    </div>
  );
}

const STATUS_TEXT: Record<levelUi.MilestoneRow['status'], string> = {
  passed: 'Reached',
  current: 'You are here',
  upcoming: 'Not reached yet',
};

function Row({ r }: { r: levelUi.MilestoneRow }) {
  return (
    <li class={`ms-row ${r.status}`} data-level={r.level} aria-current={r.status === 'current' ? 'step' : undefined}>
      <div class="ms-badge" aria-hidden="true">
        {r.status === 'passed' ? <Icon name="check" size={13} /> : r.level}
      </div>
      <div class="ms-main">
        <div class="ms-head">
          <b class="ms-name">{r.name}</b>
          <span class="ms-thr" title="Client base needed for this level">
            {r.threshold === 0 ? 'start' : `${r.threshold} clients`}
          </span>
          <span class="ms-sr">{STATUS_TEXT[r.status]}</span>
        </div>
        {r.status === 'current' && (
          <div class="ms-prog" aria-hidden="true">
            <i style={{ width: `${r.progress * 100}%` }} />
          </div>
        )}
        <RowRules r={r} />
        {r.unlocks.length > 0 && (
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay
          <div class="ms-unl" role="list" aria-label={`Unlocks at level ${r.level}`}>
            {r.unlocks.map((u) => (
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the span and its styles stay
              <span role="listitem" key={u.id}>
                <UnlockChip u={u} />
              </span>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * The milestone screen: a centred modal with every level as a card. Reached levels are dimmed with a check, the current one
 * is highlighted with its progress, the coming ones show what they unlock. Escape and the backdrop close it; Tab stays inside.
 */
function MilestoneModal({ s, focus }: { s: Snapshot; focus: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const rows = levelUi.milestoneRows(s);
  const target = focus ?? s.level.level;
  useModalFocus(box, list, target);
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a pointer shortcut: Escape and the close button do the same by keyboard
    <div
      class="modal-back ms-back"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeMilestones();
        }
      }}
    >
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal */}
      <div ref={box} class="card ms" role="dialog" aria-modal="true" aria-labelledby="ms-title">
        <header class="ms-top">
          <div>
            <h2 id="ms-title">Levels</h2>
            <div class="mute ms-sub">
              {s.level.sandbox
                ? `Sandbox: everything is unlocked. The rules are pinned at level ${s.level.level}.`
                : 'Serve clients to grow your client base. Each level unlocks parts and brings new kinds of work.'}
            </div>
          </div>
          <button type="button" class="close" aria-label="Close levels" title="Close (Esc)" onClick={closeMilestones}>
            <Icon name="close" size={12} />
          </button>
        </header>
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the list scrolls: it takes focus so the keyboard can scroll it */}
        <ol class="ms-list" ref={list} tabIndex={0} aria-label="All levels">
          {rows.map((r) => (
            <Row key={r.level} r={r} />
          ))}
        </ol>
        <div class="ms-foot mute">Later levels are stricter: clients wait less, and pay more.</div>
      </div>
    </div>
  );
}

export function MilestoneScreen({ s }: { s: Snapshot }): JSX.Element | null {
  const m = milestones.value;
  if (!m) {
    return null;
  }
  return <MilestoneModal s={s} focus={m.focus} />;
}

/** What the new level unlocks, popping in one item after the other. */
function NewUnlocks({ items }: { items: readonly levelUi.MilestoneUnlock[] }) {
  return (
    <>
      <div class="eyebrow mute lvl-unl">Now unlocked</div>
      <div class="lvl-unlocks">
        {items.map((u, i) => (
          <span class="lvl-pop" key={u.id} style={{ animationDelay: `calc(var(--d-long) + ${i} * var(--d-fast))` }}>
            <UnlockChip u={u} />
          </span>
        ))}
      </div>
    </>
  );
}

/**
 * The level-up: a modal over everything (it waits for Next, whatever else is on screen). The new level swells in with rings
 * going out from it, then what the level unlocks pops in one item after the other. Enter or Space also presses Next.
 */
export function LevelUpModal(): JSX.Element | null {
  const up = levelUp.value;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (up) {
      next.current?.focus();
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- focus Next once per new level, not on every new object for the same level
  }, [up?.level]);
  if (!up) {
    return null;
  }
  return (
    <div class="modal-back lvlmodal">
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal */}
      <div class="card modal lvl-card" role="dialog" aria-modal="true" aria-label={`Level ${up.level}: ${up.name}`}>
        <div class="lvl-hero" aria-hidden="true">
          <i class="ring r1" />
          <i class="ring r2" />
          <i class="ring r3" />
          <span class="lvl-big">{up.level}</span>
        </div>
        <div class="eyebrow mute lvl-eyebrow">Level up</div>
        <div class="lvl-name-big">{up.name}</div>
        {up.unlocked.length > 0 && <NewUnlocks items={up.unlocked} />}
        <div class="pactions lvl-actions">
          <button
            type="button"
            class="link"
            onClick={() => {
              openMilestones(up.level);
              dismissLevelUp();
            }}
          >
            All levels
          </button>
          <button type="button" class="primary" ref={next} onClick={dismissLevelUp}>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
