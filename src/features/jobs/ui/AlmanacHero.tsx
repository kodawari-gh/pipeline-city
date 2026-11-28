/* oxlint-disable typescript/no-non-null-assertion -- a job with a program has at least one scale */
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the role names the group; another tag would change the look */
// The top of an almanac page: the job's picture, name and blurb, what it leans on, what it needs and the player's record.
import type { JSX } from 'preact';
import { needChips, dexNeeds, dexNumber } from '../sim/jobdex';
import type * as jobdexTypes from '../sim/jobdex';
import { CODE_SOURCE, mixShares, OP_CLASSES, reliance } from '../sim/jobcode';
import type * as jobcodeTypes from '../sim/jobcode';
import { Icon } from '@/core/ui/kit/Icons';
import { fmtTicks } from '@/core/ui/logic';
import { JobSprite } from '@/core/ui/kit/Sprite';
import { needIcon } from '@/core/ui/kit/spriteIcons';
import { MIX_NAME, pct, scaleOf } from './almanacState';
import type * as stateTypes from './almanacState';

type State = stateTypes.State;
type Group = jobdexTypes.DexGroup;

/** A ring with a percentage in the middle: how much of the job's work is of one kind. */
function Ring({
  value,
  color,
  icon,
  label,
  title,
}: {
  value: number;
  color: string;
  icon: 'cpu' | 'memory' | 'gauge';
  label: string;
  title: string;
}) {
  const r = 15.9,
    c = 2 * Math.PI * r;
  return (
    <div class="dx-ring" title={title}>
      <svg viewBox="0 0 36 36" role="img" aria-label={`${label} ${pct(value)}`}>
        <circle class="trk" cx="18" cy="18" r={r} />
        <circle
          class="arc"
          cx="18"
          cy="18"
          r={r}
          stroke={color}
          stroke-dasharray={`${Math.max(0.5, value * c)} ${c}`}
          transform="rotate(-90 18 18)"
        />
      </svg>
      <b>
        {Math.round(value * 100)}
        <small>%</small>
      </b>
      <span class="lb" style={{ color }}>
        <Icon name={icon} size={11} /> {label}
      </span>
    </div>
  );
}

function Rings({ rel }: { rel: ReturnType<typeof reliance> }) {
  return (
    <div class="rings">
      <Ring
        value={rel.compute}
        color="#3aa8d9"
        icon="cpu"
        label="Compute"
        title="The ALU and multiplier: CPU clock, width, multiplier"
      />
      <Ring
        value={rel.memory}
        color="#d9a23a"
        icon="memory"
        label="Memory"
        title="Loads and stores: caches, RAM latency and banks"
      />
      <Ring
        value={rel.control}
        color="#d96ad6"
        icon="gauge"
        label="Control"
        title="Branches and jumps: the predictor and the redirect penalty"
      />
    </div>
  );
}

/** The run's numbers, with the switch for the job's scale when it comes in more than one. */
function Metrics({ id, p, bytes }: { id: string; p: jobcodeTypes.CodeProfile; bytes: number }) {
  const scales = CODE_SOURCE[id]?.scales ?? [],
    scale = scaleOf.value[id] ?? scales[0]!;
  return (
    <div class="dx-metrics">
      <span class="dx-nums" title="Instructions run, 256-byte pages touched, bytes moved per instruction">
        {p.steps.toLocaleString('en-US')} instructions · {p.pages} {p.pages === 1 ? 'page' : 'pages'} ·{' '}
        {bytes.toFixed(1)} B each
      </span>
      {scales.length > 1 && (
        <span class="dx-scale" title="The same job, bigger: the numbers and the program below change with it">
          Scale{' '}
          <span class="seg" role="group" aria-label="Scale">
            {scales.map((x) => (
              <button
                type="button"
                key={x}
                class={x === scale ? 'on' : ''}
                onClick={() => {
                  scaleOf.value = { ...scaleOf.value, [id]: x };
                }}
              >
                x{x}
              </button>
            ))}
          </span>
        </span>
      )}
    </div>
  );
}

/** The instruction mix as one coloured bar and its legend. */
function Mix({ p }: { p: jobcodeTypes.CodeProfile }) {
  const sh = mixShares(p);
  return (
    <>
      <div class="alm-bar" role="img" aria-label="Instructions executed by kind">
        {OP_CLASSES.filter((c) => p.mix[c] > 0).map((c) => (
          <span
            key={c}
            class={`seg bg-${c}`}
            style={{ width: `${Math.max(0.5, sh[c] * 100)}%` }}
            title={`${MIX_NAME[c]}: ${p.mix[c]} (${pct(sh[c])})`}
          />
        ))}
      </div>
      <div class="alm-legend">
        {OP_CLASSES.filter((c) => p.mix[c] > 0).map((c) => (
          <span key={c}>
            <i class={`dot bg-${c}`} /> {MIX_NAME[c]}
          </span>
        ))}
      </div>
    </>
  );
}

/** What the job leans on, from the instructions it ran (compute, memory, control) and its mix as one coloured bar. */
function Leans({ e, p }: { e: jobdexTypes.DexEntry; p: jobcodeTypes.CodeProfile }) {
  const rel = reliance(p);
  return (
    <div class="dx-leans">
      <Metrics id={e.id} p={p} bytes={rel.bytesPerInstr} />
      <Rings rel={rel} />
      <Mix p={p} />
    </div>
  );
}

/** What the page says about the job: when clients send one not met yet, or its blurb. */
function Blurb({ e, state, level }: { e: jobdexTypes.DexEntry; state: State; level: number }) {
  const { firstLevel } = dexNeeds(e);
  return (
    <>
      {state === 'unseen' && (
        <p class="dx-blurb mute">
          {level >= firstLevel
            ? 'Clients may send one at any time.'
            : `Clients start sending this at level ${firstLevel}.`}
        </p>
      )}
      {state === 'planned' && (
        <p class="dx-blurb mute">
          {e.blurb} <b>Coming soon.</b>
        </p>
      )}
      {state !== 'unseen' && state !== 'planned' && <p class="dx-blurb">{e.blurb}</p>}
    </>
  );
}

/** The level clients start at, the hardware the job needs, what else helps it and the memory it keeps. */
function Needs({ e, level, hidden }: { e: jobdexTypes.DexEntry; level: number; hidden: boolean }) {
  const { firstLevel } = dexNeeds(e),
    chips = needChips(e),
    reached = level >= firstLevel;
  return (
    <div class="dx-needs">
      <span
        class={`dx-need ${reached ? 'ok' : 'lv'}`}
        title={
          reached
            ? `Level ${firstLevel}: clients can send this now`
            : `Locked until level ${firstLevel}: clients start sending this kind of job then`
        }
      >
        <Icon name={reached ? 'check' : 'lock'} size={11} /> Lv {firstLevel}
      </span>
      {chips.length === 0 ? (
        <span class="dx-need ok" title="Needs nothing special">
          <Icon name="check" size={11} /> any machine
        </span>
      ) : (
        chips.map((n) => (
          <span key={n.kind + n.short} class="dx-need" title={`Needs ${n.long}`}>
            <Icon name={needIcon(n.kind)} size={11} /> {n.short}
          </span>
        ))
      )}
      {e.boost !== undefined && e.boost !== '' && (
        <span class="dx-need boost" title={`Not needed, but it helps: ${e.boost}`}>
          <Icon name="card" size={11} /> {e.boost}
        </span>
      )}
      {!hidden && (
        <span class="dx-need foot" title="The memory the job keeps">
          <Icon name="memory" size={11} /> {e.footprint}
        </span>
      )}
    </div>
  );
}

function RunRecord({ d }: { d: jobdexTypes.DexSnap }) {
  return (
    <div class="dx-record" title="Jobs finished and your fastest run">
      <span class="stars">
        {Array.from({ length: Math.min(5, d.runs) }, (_, i) => (
          <Icon key={i} name="star" size={14} />
        ))}
      </span>{' '}
      x{d.runs} <Icon name="clock" size={12} /> {fmtTicks(d.best)}
    </div>
  );
}

export function Hero({
  e,
  g,
  state,
  d,
  level,
  sandbox,
  p,
}: {
  e: jobdexTypes.DexEntry;
  g: Group | undefined;
  state: State;
  d: jobdexTypes.DexSnap;
  level: number;
  sandbox: boolean;
  p: jobcodeTypes.CodeProfile | null;
}): JSX.Element {
  const hidden = state === 'unseen' || state === 'planned';
  const no = String(dexNumber(e.id)).padStart(2, '0');
  return (
    <div class="dx-hero">
      <div class="dx-pic">
        <JobSprite id={e.id} silhouette={hidden} />
        <span class="no">No. {no}</span>
      </div>
      <div class="dx-info">
        <div class="dx-title">
          <h2>{state === 'unseen' ? '? ? ?' : e.name}</h2>
          {g && (
            <span class="dx-gchip">
              <i class="dot" style={{ background: g.color }} /> {g.name}
            </span>
          )}
        </div>
        <Blurb e={e} state={state} level={level} />
        {!hidden && p && <Leans e={e} p={p} />}
        <Needs e={e} level={level} hidden={hidden} />
        {state === 'done' && !sandbox && <RunRecord d={d} />}
      </div>
    </div>
  );
}
