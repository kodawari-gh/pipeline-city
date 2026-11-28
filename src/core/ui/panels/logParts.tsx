// The job log's drawn pieces: the coloured tag, the time bars, the almanac link and the cycle bars.
import { Icon } from '../kit/Icons';
import { fmtNum, fmtTicks } from '../logic';
import { hasPage, joblog, KIND_ICON, nameOf, openAlmanacFor, pct, PHASES, phaseText, stallKind } from './logData';
import { closeLog } from './logState';

/** One coloured tag for what held a job up; its tooltip is the sentence and what to try. `quiet`: the colour and the icon only, no pill (the rows of a list). */
export function Tag({ v, quiet = false }: { v: joblog.Verdict; quiet?: boolean }): preact.JSX.Element {
  const hint = v.hint ? ` ${v.hint}` : '';
  return (
    <span class={`jl-tag k-${v.kind}${quiet ? ' quiet' : ''}`} title={`${v.text}${hint}`}>
      <Icon name={KIND_ICON[v.kind]} size={11} /> {v.tag}
    </span>
  );
}

/** A bar of parts, read out as one picture. */
export function Bar({
  cls,
  label,
  children,
}: {
  cls: string;
  label: string;
  children: preact.ComponentChildren;
}): preact.JSX.Element {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- spans drawn as one picture: no native tag does that
    <span class={cls} role="img" aria-label={label}>
      {children}
    </span>
  );
}

/** A job's time in three parts as one bar, scaled against `max` so bars compare. */
export function PhaseBar({ p, max }: { p: joblog.Phases; max: number }): preact.JSX.Element {
  const w = (n: number): string => `${(n / Math.max(1, max)) * 100}%`;
  return (
    <Bar cls="jl-bar" label={phaseText(p)}>
      {PHASES.map(([k]) => p[k] > 0 && <i key={k} class={`jl-${k}`} style={{ width: w(p[k]) }} />)}
    </Bar>
  );
}

/** A job's time as one bar with what each part is under it: a share and a time. One picture, in place of a ring and four boxes. */
export function PhaseSummary({ p }: { p: joblog.Phases }): preact.JSX.Element {
  const tot = Math.max(1, p.total);
  return (
    <div class="jl-sum">
      <Bar cls="jl-bar jl-big" label={phaseText(p)}>
        {PHASES.map(([k]) => p[k] > 0 && <i key={k} class={`jl-${k}`} style={{ width: `${(p[k] / tot) * 100}%` }} />)}
      </Bar>
      <div class="jl-legend">
        {PHASES.map(([k, name, , hint]) => (
          <span key={k} class="jl-lg" title={hint}>
            <i class={`dot jl-${k}`} /> {name} <b>{Math.round((p[k] / tot) * 100)}%</b>{' '}
            <span class="tm">{fmtTicks(p[k])}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Go to the almanac page of a kind of job: an icon in a row, a labelled button in a header. */
export function AlmanacLink({ type, label = false }: { type: string; label?: boolean }): preact.JSX.Element | null {
  if (!hasPage(type)) {
    return null;
  }
  const tip = `Open the almanac page for ${nameOf(type)}: what it leans on and how to do it better`;
  return (
    <button
      type="button"
      class={`jl-alm${label ? '' : ' ghost'}`}
      title={tip}
      aria-label={tip}
      onClick={(ev) => {
        ev.stopPropagation();
        closeLog();
        openAlmanacFor(type);
      }}
    >
      <Icon name="layers" size={12} />
      {label && ' Almanac'}
    </button>
  );
}

/** What the cycles of the runs were spent on, as coloured bars; the last bar is how many instructions finished per cycle. */
function Stalls({ a }: { a: joblog.Agg }): preact.JSX.Element | null {
  if (!a.win || a.win.cycles <= 0) {
    return null;
  }
  const sh = joblog.stallShares(a.win),
    ipc = a.win.retired / a.win.cycles;
  return (
    <div class="jl-stalls">
      {sh.map((c) => (
        <div key={c.key} class={`row k-${stallKind(c.key)}`} title={c.label}>
          <span class="ic">
            <Icon name={KIND_ICON[stallKind(c.key)]} size={12} />
          </span>
          <span class="n">{c.label}</span>
          <span class="b">
            <i style={{ width: pct(c.share) }} />
          </span>
          <span class="v">{pct(c.share)}</span>
        </div>
      ))}
      <div class="row k-ipc" title="Instructions finished per cycle (1.0 is the most a simple pipeline can do)">
        <span class="ic">
          <Icon name="check" size={12} />
        </span>
        <span class="n">Instructions per cycle</span>
        <span class="b">
          <i style={{ width: pct(Math.min(1, ipc)) }} />
        </span>
        <span class="v">{fmtNum(ipc, 2)}</span>
      </div>
    </div>
  );
}

/** The bars of the runs behind a fold: shut, it says in one line what took the cycles the most. */
export function Inside({ a, open }: { a: joblog.Agg; open?: boolean }): preact.JSX.Element | null {
  if (!a.win || a.win.cycles <= 0) {
    return null;
  }
  // (the shares come largest first)
  const [top] = joblog.stallShares(a.win),
    ipc = a.win.retired / a.win.cycles;
  return (
    <details class="jl-inside" open={open}>
      <summary>
        <span>Inside the runs</span>
        <span class="mute">
          {top && top.share >= 0.05 ? `${top.label} ${pct(top.share)}` : 'no stalls'} · {fmtNum(ipc, 2)} per cycle
        </span>
      </summary>
      <Stalls a={a} />
    </details>
  );
}
