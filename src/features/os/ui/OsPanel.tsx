import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { formatDrive, setDataReserve, setSpoolAlloc, snapshot } from '@/app/store';
import { Icon } from '@/core/ui/kit/Icons';
import { closeOs, osOpen } from '@/core/ui/state';
import { resourceRows } from './osui';
import { OS_TABS, sampleHistory } from './ostabs';
import type * as ostabs from './ostabs';
import { OsBody } from './OsViews';
import type * as osviews from './OsViews';

// The game's OS window: a task-manager shell with a sidebar of sections. The pages themselves are `OsViews.tsx` (Build my PC's OS sheet draws the same ones); this file
// gives them the worker's snapshot and the store's actions.

/** The history of the graphs: kept while the window is closed, sampled only while it is open. */
const history: ostabs.OsHistory = new Map();

const actions: osviews.OsActions = {
  formatDrive: (id) => {
    formatDrive(id);
  },
  setSpoolAlloc,
  setDataReserve,
};

/** Escape closes the window while it is open. */
function useEscapeCloses(open: boolean) {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        closeOs();
      }
    };
    if (open) {
      globalThis.addEventListener('keydown', onKey);
    }
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [open]);
}

function OsHeader({ title, tab, setTab }: { title: string; tab: ostabs.OsTab; setTab: (t: ostabs.OsTab) => void }) {
  return (
    <header class="alm-head">
      <span class="alm-title">
        <Icon name="cpu" size={16} /> {title}
      </span>
      <div class="os-tabs seg" role="tablist">
        {OS_TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            role="tab"
            data-cue="ui_tab_switch"
            aria-selected={tab === t.id}
            class={tab === t.id ? 'on' : ''}
            onClick={() => {
              setTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        class="close"
        data-cue="ui_panel_close"
        aria-label="Close OS window"
        title="Close (Esc)"
        onClick={closeOs}
      >
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

/** The OS window: a task-manager shell with a sidebar of sections. */
export function OsModal(): JSX.Element | null {
  const open = osOpen.value;
  const [tab, setTab] = useState<ostabs.OsTab>('monitor');
  const s = snapshot.value;
  useEscapeCloses(open);
  if (!open || !s) {
    return null;
  }
  sampleHistory(history, resourceRows(s));
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a mouse shortcut only; Escape and the close button give the keyboard the same move
    <div
      class="modal-back almanac-back"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          closeOs();
        }
      }}
    >
      <div
        class="card almanac ospanel"
        data-cue="ui_panel_open"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal
        role="dialog"
        aria-modal="true"
        aria-label="Operating system"
      >
        <OsHeader title={s.os ? s.os.name : 'Operating system'} tab={tab} setTab={setTab} />
        <div class="os-body">
          {!s.os && (
            <section>
              <div class="mute sub">No OS is installed. Buy one in the shop and install it on a drive.</div>
            </section>
          )}
          {s.os && <OsBody tab={tab} s={s} act={actions} history={history} />}
        </div>
      </div>
    </div>
  );
}
