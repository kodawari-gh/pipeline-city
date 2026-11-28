// The Almanac: every kind of job as a card in a collection, like a pokedex (docs/JOBS.md). Jobs are grouped into collapsible sections; each has a sprite,
// a picture of its real program, that is a dark silhouette until the job is met. A met job's page puts that program on the main page (its picture,
// what it leans on, its assembly); finishing one opens the C++ and Python and the ways to do it better, as icon chips. A sandbox game has everything open.
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { snapshot } from '@/app/store';
import { must } from '../../cpu/sim/must';
import { DEX_GROUPS, dexEntry, JOB_DEX } from '../sim/jobdex';
import { Icon } from '@/core/ui/kit/Icons';
import { almanacOpen, closeAlmanac, isMet, pct, picked } from './almanacState';
import type * as stateTypes from './almanacState';
import { Group } from './AlmanacList';
import { Page } from './AlmanacPage';

type State = stateTypes.State;

function useCloseOnEscape(open: boolean): void {
  useEffect(() => {
    if (!open) {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- consistent-return needs the value
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAlmanac();
      }
    };
    globalThis.addEventListener('keydown', onKey);
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [open]);
}

/** The title bar: how many kinds of job are met, and the close button. */
function Header({ sandbox, met, total }: { sandbox: boolean; met: number; total: number }) {
  return (
    <header class="alm-head">
      <span class="alm-title">
        <Icon name="layers" size={16} /> Almanac
      </span>
      {sandbox ? (
        <span class="alm-sub">Sandbox: every page is open</span>
      ) : (
        <span class="dx-prog" title={`${met} of ${total} kinds of job met`}>
          <span class="bar">
            <i style={{ width: pct(met / Math.max(1, total)) }} />
          </span>{' '}
          {met}/{total}
        </span>
      )}
      <button
        type="button"
        class="close"
        data-cue="ui_panel_close"
        aria-label="Close almanac"
        title="Close (Esc)"
        onClick={closeAlmanac}
      >
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

export function AlmanacPanel(): JSX.Element | null {
  const open = almanacOpen.value;
  useCloseOnEscape(open);
  if (!open) {
    return null;
  }
  const s = snapshot.value;
  const sandbox = Boolean(s?.sandbox);
  const level = s?.level.level ?? 1;
  const dex = s?.dex ?? [];
  const stateOf = (id: string): State => {
    const st = dex.find((y) => y.id === id)?.state ?? 'unseen';
    return sandbox && st !== 'planned' ? 'done' : st;
  };
  const playable = JOB_DEX.filter((x) => x.planned !== true);
  const met = playable.filter((x) => isMet(stateOf(x.id))).length;
  const sel = picked.value ?? playable.find((x) => stateOf(x.id) !== 'unseen')?.id ?? must(JOB_DEX[0], 'job').id;
  const e = must(dexEntry(sel), 'dex entry'),
    d = dex.find((x) => x.id === sel) ?? { id: sel, state: 'unseen', runs: 0, best: 0, seenTick: 0 };
  return (
    <div
      role="presentation"
      class="modal-back almanac-back alm-edge"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          closeAlmanac();
        }
      }}
    >
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a <dialog> element changes the layout and the open state */}
      <div class="card almanac alm-edge" data-cue="ui_panel_open" role="dialog" aria-modal="true" aria-label="Almanac">
        <Header sandbox={sandbox} met={met} total={playable.length} />
        <div class="alm-body">
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a <select> cannot hold the sprite cards */}
          <div class="alm-list" role="listbox" aria-label="Jobs">
            {DEX_GROUPS.map((g) => (
              <Group key={g.id} g={g} stateOf={stateOf} sel={sel} level={level} sandbox={sandbox} />
            ))}
          </div>
          <div class="alm-main">
            <Page e={e} state={stateOf(sel)} d={d} level={level} sandbox={sandbox} />
          </div>
        </div>
      </div>
    </div>
  );
}
