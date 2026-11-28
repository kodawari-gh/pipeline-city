import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import type { Snapshot } from '@/worker/game/game';
import { Monitor, Procs } from './OsMonitor';
import type { OsHistory, OsTab } from './ostabs';
import * as osui from './osui';

// The OS window's pages, as views of one snapshot (docs/OS.md "OS menu"): the game's window (`OsPanel.tsx`, the worker's snapshot and the store's actions) and Build my PC's
// OS sheet (`BuildOs.tsx`, the stage's machine) draw the same four pages. Nothing here reads the store.

/** What the disk page changes: the machine's own actions (the game sends them to the worker; Build my PC's stage runs them on its game). */
export interface OsActions {
  formatDrive: (deviceId: string) => void;
  setSpoolAlloc: (deviceId: string, slots: number | null) => void;
  setDataReserve: (deviceId: string, blocks: number | null) => void;
}

/** The reserve slider's step in blocks: 16 blocks (4 KiB), the size of one spool slot. */
const RESERVE_STEP = 16;

/** The drive's space as a bar, and the legend that names its parts. */
function DriveSpace({ d }: { d: osui.AllocDrive }) {
  const share = (v: number) => `${d.capacity > 0 ? (v / d.capacity) * 100 : 0}%`;
  return (
    <>
      <div
        class="os-diskbar"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an img element cannot hold the bar segments
        role="img"
        aria-label={`${d.label}: system ${osui.fmtBytes(d.osBytes)}, files ${osui.fmtBytes(d.usedBytes)}, spool ${osui.fmtBytes(d.spoolBytes)}, datasets ${osui.fmtBytes(d.dataBytes)}, free ${osui.fmtBytes(d.freeBytes)}`}
      >
        <i class="sys" style={{ width: share(d.osBytes) }} />
        <i class="files" style={{ width: share(d.usedBytes) }} />
        <i class="spool" style={{ width: share(d.spoolBytes) }} />
        <i class="data" style={{ width: share(d.dataBytes) }} />
        <i class="rsv" style={{ width: share(d.reserveFree) }} />
      </div>
      <DriveLegend d={d} />
    </>
  );
}

function DriveLegend({ d }: { d: osui.AllocDrive }) {
  return (
    <div class="os-legend">
      {d.osBytes > 0 && (
        <span>
          <i class="sys" />
          system {osui.fmtBytes(d.osBytes)}
        </span>
      )}
      <span>
        <i class="files" />
        files {osui.fmtBytes(d.usedBytes)}
      </span>
      <span>
        <i class="spool" />
        spool {osui.fmtBytes(d.spoolBytes)}
      </span>
      <span>
        <i class="data" />
        datasets {osui.fmtBytes(d.dataBytes)}
      </span>
      {d.reserveBytes !== null && (
        <span>
          <i class="rsv" />
          reserved {osui.fmtBytes(d.reserveFree)}
        </span>
      )}
      <span>
        <i class="free" />
        free {osui.fmtBytes(d.freeBytes)}
      </span>
    </div>
  );
}

/** Why the OS cannot use this drive, with the format button when formatting would fix it. */
function DriveBlocked({ d, why, act }: { d: osui.AllocDrive; why: string; act: OsActions }) {
  return (
    <>
      <div class="mute sub">
        {d.needsFormat
          ? 'This drive is not formatted yet, so the OS cannot put a spool or datasets on it. Formatting wipes it.'
          : why}
      </div>
      {d.needsFormat && (
        <div class="os-actions">
          <button
            type="button"
            class="chip ok"
            disabled={d.formatWhy !== null}
            title={d.formatWhy ?? 'Format this drive for the OS'}
            onClick={() => {
              act.formatDrive(d.deviceId);
            }}
          >
            Format drive
          </button>
          {d.formatWhy !== null && <span class="mute sub">{d.formatWhy}</span>}
        </div>
      )}
    </>
  );
}

interface DriveProps {
  d: osui.AllocDrive;
  slotBytes: number;
  room: number;
  act: OsActions;
}

function SpoolSlider({ d, slotBytes, room, act }: DriveProps) {
  // The slider tops out at what fits on the drive and what the kernel table still has room for.
  const top = Math.max(d.slots, Math.min(d.max, d.slots + room));
  return (
    <label class="scale-row" title={`Each slot keeps one waiting job and takes ${osui.fmtBytes(slotBytes)}.`}>
      <span>spool slots</span>
      <input
        type="range"
        data-cue="ui_slider_tick"
        min={0}
        max={top}
        step={1}
        value={Math.min(d.alloc ?? d.slots, top)}
        disabled={top === 0}
        aria-label={`Spool slots on ${d.label}`}
        onInput={(e) => {
          act.setSpoolAlloc(d.deviceId, Number(e.currentTarget.value));
        }}
      />
      <b class="value">{d.alloc ?? `auto (${d.slots})`}</b>
    </label>
  );
}

function ReserveSlider({ d, act }: { d: osui.AllocDrive; act: OsActions }) {
  // The reserve slider moves in steps of one spool slot's size, up to what the drive has free besides the reserve itself.
  const stepBytes = RESERVE_STEP * 256;
  const reserveSteps = Math.round((d.reserveBytes ?? 0) / stepBytes);
  const reserveTop = Math.max(reserveSteps, Math.floor((d.freeBytes + d.reserveFree + d.dataBytes) / stepBytes));
  return (
    <label
      class="scale-row"
      title="Room kept for the datasets of cloud contracts. The spool cannot use it. With no reserve, datasets and spool share the free room."
    >
      <span>dataset reserve</span>
      <input
        type="range"
        data-cue="ui_slider_tick"
        min={0}
        max={reserveTop}
        step={1}
        value={Math.min(reserveSteps, reserveTop)}
        aria-label={`Dataset reserve on ${d.label}`}
        onInput={(e) => {
          act.setDataReserve(d.deviceId, Number(e.currentTarget.value) * RESERVE_STEP);
        }}
      />
      <b class="value">{d.reserveBytes === null ? 'none' : osui.fmtBytes(d.reserveBytes)}</b>
    </label>
  );
}

/** A button that takes one of the drive's settings back to its default. */
function ResetAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div class="os-actions">
      <button type="button" class="chip idle" onClick={onClick}>
        {label}
      </button>
    </div>
  );
}

function DriveControls({ d, act }: { d: osui.AllocDrive; act: OsActions }) {
  return (
    <>
      <ReserveSlider d={d} act={act} />
      {d.reserveBytes !== null && (
        <ResetAction
          label="No reserve"
          onClick={() => {
            act.setDataReserve(d.deviceId, null);
          }}
        />
      )}
      {d.alloc !== null && (
        <ResetAction
          label="Automatic"
          onClick={() => {
            act.setSpoolAlloc(d.deviceId, null);
          }}
        />
      )}
    </>
  );
}

function DriveCard({ d, slotBytes, room, act }: DriveProps) {
  return (
    <div class={`os-alloc${d.why === null ? '' : ' off'}`} title={d.why ?? undefined}>
      <div class="kv">
        <span>
          <Icon name="disk" size={12} /> {d.label}
        </span>
        <b>{osui.fmtBytes(d.capacity)}</b>
      </div>
      <DriveSpace d={d} />
      {d.why === null ? (
        <SpoolSlider d={d} slotBytes={slotBytes} room={room} act={act} />
      ) : (
        <DriveBlocked d={d} why={d.why} act={act} />
      )}
      {d.why === null && <DriveControls d={d} act={act} />}
    </div>
  );
}

/** Disk allocation: how each drive's space splits between the system, your files and spool slots for waiting jobs. */
function Disks({ s, act }: { s: Snapshot; act: OsActions }) {
  const m = osui.allocModel(s);
  if (!m) {
    return (
      <section>
        <div class="mute sub">Install an OS to allocate disk space.</div>
      </section>
    );
  }
  const room = Math.max(0, m.cap - m.total);
  return (
    <>
      <section class="os-wide">
        <div class="kv">
          <span>Spool slots in use</span>
          <b>
            {m.total}/{m.cap}
          </b>
        </div>
        <div class="mute sub">
          A slot keeps one waiting job: {osui.fmtBytes(m.slotBytes)} of disk and 64 B of RAM. This OS holds {m.cap} at
          most. {m.pending ? 'The machine is on: changes apply at the next power-on.' : 'Changes apply now.'}
        </div>
      </section>
      {m.drives.map((d) => (
        <DriveCard key={d.deviceId} d={d} slotBytes={m.slotBytes} room={room} act={act} />
      ))}
    </>
  );
}

/** Work in progress: your own programs for the OS to run (monitors, schedulers, helpers). */
function Apps() {
  return (
    <section>
      <h3>Apps</h3>
      <div class="chip warn">Work in progress</div>
      <div class="mute sub">
        Soon you will write small programs of your own here and let the OS run them next to the jobs: a scheduler, a
        cache, a watchdog.
      </div>
    </section>
  );
}

/** The page of one tab, for a machine with an OS (the caller says what a machine without one shows). */
export function OsBody({
  tab,
  s,
  act,
  history,
}: {
  tab: OsTab;
  s: Snapshot;
  act: OsActions;
  history: OsHistory;
}): JSX.Element {
  return (
    <>
      {tab === 'monitor' && <Monitor s={s} history={history} />}
      {tab === 'procs' && <Procs s={s} />}
      {tab === 'disks' && <Disks s={s} act={act} />}
      {tab === 'apps' && <Apps />}
    </>
  );
}
