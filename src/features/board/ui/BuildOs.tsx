import type { JSX } from 'preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '@/core/ui/kit/Icons';
import { resourceRows } from '@/features/os/ui/osui';
import { OS_TABS, sampleHistory } from '@/features/os/ui/ostabs';
import type * as ostabs from '@/features/os/ui/ostabs';
import { OsBody } from '@/features/os/ui/OsViews';
import type * as osviews from '@/features/os/ui/OsViews';
import { RunControls } from './BuildBars';
import { Choose } from './BuildOsChoose';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type Tab = 'choose' | Exclude<ostabs.OsTab, 'apps'>;

const TABS: { id: Tab; label: string }[] = [
  { id: 'choose', label: 'Choose the OS' },
  ...OS_TABS.flatMap((t) => (t.id === 'apps' ? [] : [{ id: t.id, label: t.label }])),
];

/** What the graphs draw: the samples kept for them, and the actions of the OS window. */
function useOsWindow(stage: Stage) {
  const history = useRef<ostabs.OsHistory>(new Map());
  // the graphs take a sample for each simulated second that went by (a tick is a second at 1x)
  const sampled = useRef(stage.simulated);
  const act = useMemo<osviews.OsActions>(
    () => ({
      formatDrive: (id) => {
        stage.osDo('Cannot format the drive', (g) => g.formatDrive(id));
      },
      setSpoolAlloc: (id, n) => {
        stage.osDo('Cannot set the spool', (g) => g.setSpoolAlloc(id, n));
      },
      setDataReserve: (id, b) => {
        stage.osDo('Cannot set the reserve', (g) => g.setDataReserve(id, b));
      },
    }),
    [stage],
  );
  const ran = stage.simulated;
  if (ran !== sampled.current || history.current.size === 0) {
    sampleHistory(history.current, resourceRows(stage.signals.snapshot.peek()), Math.max(1, ran - sampled.current));
    // oxlint-disable-next-line react/immutability -- the mark of the last sample, taken as the machine's time moves; nothing draws it
    sampled.current = ran;
  }
  return { history: history.current, act };
}

function SheetHead({ stage, busy, onClose }: { stage: Stage; busy: boolean; onClose: () => void }) {
  const { os } = stage.signals.snapshot.peek();
  return (
    <header class="bench-head">
      <div class="mode-head">
        <span class="mode-eyebrow">The system the machine runs</span>
        <b>{os ? os.name : 'Operating system'}</b>
      </div>
      <div class="mode-bar bld-run bld-run-sheet" role="toolbar" aria-label="Run the machine">
        <RunControls stage={stage} busy={busy} bare={stage.shown.value !== 'machine'} />
      </div>
      <button type="button" class="bench-close" aria-label="Close the OS sheet" title="Close (Esc)" onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

/** With no OS, only the page to choose one answers. */
function PageTabs({ now, hasOs, onTab }: { now: Tab; hasOs: boolean; onTab: (tab: Tab) => void }) {
  return (
    <div class="bench-tabs os-sheet-tabs" role="tablist" aria-label="Pages of the OS">
      {TABS.map((t) => {
        const off = !hasOs && t.id !== 'choose';
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={now === t.id}
            class={now === t.id ? 'on' : ''}
            disabled={off}
            title={off ? 'Choose an OS first' : undefined}
            onClick={() => {
              onTab(t.id);
            }}
          >
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function SheetFoot({ refusal, onBench }: { refusal: string | null; onBench: () => void }) {
  return (
    <footer class="bench-foot">
      {refusal !== null && refusal !== '' ? (
        <span class="mode-hint bench-note os-refused" role="alert">
          <Icon name="warn" size={11} /> {refusal}
        </span>
      ) : (
        <span class="mode-hint bench-note">
          Fitting another OS switches the machine off. The benchmark&apos;s High-performance tasks need the multicore OS
          and two or more logical cores.
        </span>
      )}
      <button type="button" class="bench-all" onClick={onBench}>
        <Icon name="gauge" size={12} />
        Benchmark
      </button>
    </footer>
  );
}

/**
 * The OS sheet: the game's OS window (Performance, Processes, Disk allocation) on the machine that runs on the stage, and the page to choose the OS. The OS is what decides
 * what the cores do: the page says it for each one on this processor, and the benchmark's High-performance tasks measure it. It redraws as the machine runs.
 */
export function BuildOs({
  stage,
  onClose,
  onBench,
}: {
  stage: Stage;
  onClose: () => void;
  onBench: () => void;
}): JSX.Element {
  // (the sheet follows the machine: a tick, a change of phase, an edit)
  void stage.ticks.value;
  void stage.state.value;
  void stage.signals.revision.value;
  const { busy } = stage.status.value,
    s = stage.signals.snapshot.peek(),
    refusal = stage.signals.refusal.value?.text ?? null;
  const [tab, setTab] = useState<Tab>(() => (s.os ? 'monitor' : 'choose'));
  const { history, act } = useOsWindow(stage);
  const tabNow: Tab = !s.os && tab !== 'choose' ? 'choose' : tab;

  return (
    <>
      <div class="bench-scrim os-scrim" aria-hidden="true" onClick={onClose} />
      <section class="bench mode-panel ospanel bld-os-sheet" aria-label="Operating system">
        <SheetHead stage={stage} busy={busy} onClose={onClose} />
        <PageTabs now={tabNow} hasOs={Boolean(s.os)} onTab={setTab} />
        <div class="os-body os-sheet-body">
          {tabNow === 'choose' ? (
            <Choose stage={stage} busy={busy} />
          ) : (
            s.os && <OsBody tab={tabNow} s={s} act={act} history={history} />
          )}
        </div>
        <SheetFoot refusal={refusal} onBench={onBench} />
      </section>
    </>
  );
}
