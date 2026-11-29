// The OS sheet's page to choose the OS (`BuildOs`).
import type { JSX } from 'preact';
import { OS_SPECS, programSlotsOn, threadsOn } from '@/features/os/sim/specs';
import type * as osSpecs from '@/features/os/sim/specs';
import { fmtBytes } from '@/features/os/ui/osui';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** The cores an OS puts to work on this CPU: the resident OS one, the paged OS up to two hardware cores, the others every logical core. */
function coresUsed(o: osSpecs.OsSpec, hardware: number, logical: number): number {
  if (o.tier === 1) {
    return 1;
  }
  return o.tier === 2 ? Math.min(2, hardware) : logical;
}

interface CardProps {
  stage: Stage;
  busy: boolean;
  os: osSpecs.OsSpec;
  /** The id of the installed OS. */
  now: string | null;
}

function OsFacts({ stage, os: o }: { stage: Stage; os: osSpecs.OsSpec }) {
  const { hardware, logical } = stage.cpuCores;
  const threads = threadsOn(o, logical);
  return (
    <dl class="os-facts">
      <div title="Programs the OS runs at once: on one core they take turns">
        <dt>Programs at once</dt>
        <dd>{programSlotsOn(o, hardware, logical)}</dd>
      </div>
      <div title="Cores the OS puts to work on this processor">
        <dt>Cores at work</dt>
        <dd>
          {coresUsed(o, hardware, logical)} of {logical}
        </dd>
      </div>
      <div title="A threaded job (the high-performance ones) runs on several cores at once only on the multicore OS">
        <dt>One job, many cores</dt>
        <dd class={threads ? 'yes' : 'no'}>{threads ? 'yes' : 'no'}</dd>
      </div>
    </dl>
  );
}

function OsAction({ stage, busy, os: o, now }: CardProps) {
  if (now === o.id) {
    return (
      <button
        type="button"
        class="os-act"
        disabled={busy}
        onClick={() => {
          void stage.removeNet('os');
        }}
      >
        Take it out
      </button>
    );
  }
  const replaces = Boolean(now);
  return (
    <button
      type="button"
      class="os-act primary"
      disabled={busy}
      onClick={() => {
        void stage.fit(o.id);
      }}
    >
      {replaces ? 'Replace with this' : 'Install'}
    </button>
  );
}

function OsCard(props: CardProps) {
  const { stage, os: o } = props;
  const on = props.now === o.id;
  return (
    <li class={`os-card ${on ? 'on' : ''}`}>
      <div class="os-card-head">
        <b>{o.name}</b>
        {on && <em>installed</em>}
      </div>
      <p class="mute sub">{o.description}</p>
      <OsFacts stage={stage} os={o} />
      <p class="os-needs">
        Needs {fmtBytes(o.minRamBytes)} of RAM, {fmtBytes(o.diskBytes)} of disk
        {o.needsMmu === true ? ' and a CPU with an MMU' : ''}.
      </p>
      <OsAction stage={stage} busy={props.busy} os={o} now={props.now} />
    </li>
  );
}

/** The page to choose the OS: the processor, then each OS with what it does with its cores. */
export function Choose({ stage, busy }: { stage: Stage; busy: boolean }): JSX.Element {
  const s = stage.signals.snapshot.peek(),
    now = s.os?.spec ?? null,
    cpu = s.devices.find((d) => d.kind === 'cpu');
  const { hardware, logical } = stage.cpuCores;
  return (
    <section class="os-wide os-choose">
      <p class="os-lede">
        {cpu ? (
          <>
            <b>{cpu.name}</b>: {hardware} core{hardware === 1 ? '' : 's'}
            {logical === hardware ? '' : `, ${logical} logical cores`}.
          </>
        ) : (
          <b>There is no processor yet.</b>
        )}{' '}
        One job runs on one core. The OS decides how many jobs run side by side, and only the multicore OS can spread
        one job over several cores, and only a threaded one (the high-performance jobs).
      </p>
      <ul class="os-ladder">
        {OS_SPECS.filter((o) => o.later !== true).map((o) => (
          <OsCard key={o.id} stage={stage} busy={busy} os={o} now={now} />
        ))}
      </ul>
    </section>
  );
}
