/* oxlint-disable typescript/no-non-null-assertion -- every job shown has its scales and sources */
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the role names the group; another tag would change the look */
// The almanac's code window: a job's program as a listing or as source (assembly, GPU kernel, C++, Python).
import type { JSX } from 'preact';
import { CODE_SOURCE, HIGH_LEVEL, OP_CLASSES, profileOf } from '../sim/jobcode';
import type * as jobcodeTypes from '../sim/jobcode';
import type * as jobdexTypes from '../sim/jobdex';
import { gpuKernelOf, gpuKernelProfile } from '../../gpu/sim/gpucode';
import type * as gpucodeTypes from '../../gpu/sim/gpucode';
import { GPU_GROUP_NAME, GPU_GROUP_ORDER, GPU_OP_DOC } from '../../gpu/sim/isa/isadoc';
import { Icon } from '@/core/ui/kit/Icons';
import { asmText, gpuLanes, MIX_NAME, scaleOf, tab } from './almanacState';
import type * as stateTypes from './almanacState';
import { Listing, Source } from './AlmanacListing';

type Tab = stateTypes.Tab;

/** The lane counts a kernel is assembled for, each with the card that has that many. */
const LANE_CARDS = [
  [8, 'gpu1'],
  [16, 'gpu2'],
  [32, 'gpu3'],
] as const;

/** What a graphics job's kernel does, from the reference card running its first frame: the lanes it is assembled for, how much of the card it keeps busy, and the colours of its instructions. */
function KernelStats({ k }: { k: gpucodeTypes.GpuKernelProfile }) {
  const sh = OP_CLASSES.map((c) => ({ c, n: k.mix[c] })).filter((x) => x.n > 0);
  return (
    <div class="dx-kstats">
      <span class="seg" role="group" aria-label="Lanes">
        {LANE_CARDS.map(([n, card]) => (
          <button
            type="button"
            key={n}
            class={n === k.lanes ? 'on' : ''}
            title={`The kernel as the ${n}-lane card runs it (${card}): the loop steps ${n} pixels at a time`}
            onClick={() => {
              gpuLanes.value = n;
            }}
          >
            {n} lanes
          </button>
        ))}
      </span>
      <span
        class="dx-nums"
        title="Instructions one lane group runs for the first frame of the picture, and the share of lane slots that did work (below 100% where lanes sat out a branch)"
      >
        <Icon name="clock" size={11} /> {k.instructions.toLocaleString('en-US')} <Icon name="gauge" size={11} />{' '}
        {Math.round(k.laneUse * 100)}% lanes busy
      </span>
      <div class="alm-bar" role="img" aria-label="Instructions executed by kind">
        {sh.map(({ c, n }) => (
          <span
            key={c}
            class={`seg bg-${c}`}
            style={{ width: `${Math.max(0.5, (n / k.instructions) * 100)}%` }}
            title={`${MIX_NAME[c]}: ${n}`}
          />
        ))}
      </div>
    </div>
  );
}

/** The GPU instruction set: each instruction as written, with what it does, in its group. */
function GpuIsa() {
  return (
    <details class="dx-isa">
      <summary>GPU instruction set</summary>
      <p class="mute">
        Every instruction acts on all the lanes the execution mask has on. Registers v0..v7 hold one value per lane; the
        mask stack is 8 deep.
      </p>
      {GPU_GROUP_ORDER.map((g) => (
        <div key={g} class="isa-group">
          <h4>{GPU_GROUP_NAME[g]}</h4>
          {Object.values(GPU_OP_DOC)
            .filter((d) => d.group === g)
            .map((d) => (
              <div key={d.form} class="isa-op">
                <code>{d.form}</code>
                <span>{d.text}</span>
              </div>
            ))}
        </div>
      ))}
    </details>
  );
}

/** The kernel a graphics job copies into the card: its listing (each word, how often it ran in a frame) or its assembler text, and the instruction set to read it with. */
function KernelView({ template }: { template: string }) {
  const k = gpuKernelProfile(template, gpuLanes.value);
  if (!k) {
    return null;
  }
  return (
    <>
      <KernelStats k={k} />
      {asmText.value ? <Source lang="gpu" text={k.asm} /> : <Listing lines={k.lines} lang="gpu" />}
      <GpuIsa />
    </>
  );
}

/** What the player may read: the assembly once a job is met, C++ and Python once one is finished. */
interface Access {
  asm: boolean;
  high: boolean;
}

const isAsm = (t: Tab) => t === 'asm' || t === 'gpu';
const mayRead = (t: Tab, access: Access) => (isAsm(t) ? access.asm : access.high);

function CodeTab({ id, label, on, ok }: { id: Tab; label: string; on: boolean; ok: boolean }) {
  const lockedTitle = isAsm(id)
    ? 'Meet this job to read its assembly'
    : 'Finish one of these jobs to read it in C++ and Python';
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      class={`${on ? 'on' : ''}${ok ? '' : ' off'}`}
      disabled={!ok}
      title={ok ? '' : lockedTitle}
      onClick={() => {
        tab.value = id;
      }}
    >
      {!ok && <Icon name="lock" size={10} />} {label}
    </button>
  );
}

/** The switch between the listing and the assembler text. */
function ViewToggle() {
  return (
    <span class="seg dx-view" role="group" aria-label="Assembly view">
      <button
        type="button"
        class={asmText.value ? '' : 'on'}
        title="Each word of the program with its bytes and how often it ran"
        onClick={() => {
          asmText.value = false;
        }}
      >
        Listing
      </button>
      <button
        type="button"
        class={asmText.value ? 'on' : ''}
        title="The assembler text with its labels and comments"
        onClick={() => {
          asmText.value = true;
        }}
      >
        Text
      </button>
    </span>
  );
}

function CodeBar({ t, hasKernel, access }: { t: Tab; hasKernel: boolean; access: Access }) {
  const btn = (id: Tab, label: string) => (
    <CodeTab key={id} id={id} label={label} on={t === id} ok={mayRead(id, access)} />
  );
  return (
    <div class="dx-codebar">
      <span class="dx-win">
        <Icon name="cpu" size={12} /> Code
      </span>
      <span class="seg" role="tablist" aria-label="Language">
        {hasKernel && btn('gpu', 'GPU kernel')}
        {btn('asm', hasKernel ? 'CPU ASM' : 'ASM')}
        {btn('cpp', 'C++')}
        {btn('python', 'Python')}
      </span>
      {isAsm(t) && access.asm && <ViewToggle />}
    </div>
  );
}

function CodeBody({
  id,
  template,
  t,
  access,
  p,
}: {
  id: string;
  template: string;
  t: Tab;
  access: Access;
  p: jobcodeTypes.CodeProfile | null;
}) {
  return (
    <>
      {t === 'asm' && p && (asmText.value ? <Source lang="asm" text={p.asm} /> : <Listing lines={p.lines} />)}
      {t === 'gpu' && access.asm && <KernelView template={template} />}
      {t === 'cpp' && access.high && <Source lang="cpp" text={HIGH_LEVEL[id]!.cpp} />}
      {t === 'python' && access.high && <Source lang="python" text={HIGH_LEVEL[id]!.python} />}
      {!mayRead(t, access) && (
        <div class="dx-lock">
          <Icon name="lock" size={22} />
        </div>
      )}
    </>
  );
}

/** The program on the main page, in a window of its own: a toggle for the language (assembly, C++, Python) in its title bar, and for assembly the listing or the assembler text. */
export function CodePanel({
  e,
  rank,
  open,
}: {
  e: jobdexTypes.DexEntry;
  rank: number;
  open: boolean;
}): JSX.Element | null {
  const src = CODE_SOURCE[e.id];
  if (!src) {
    return null;
  }
  const scale = scaleOf.value[e.id] ?? src.scales[0]!,
    hasKernel = gpuKernelOf(src.template) !== null,
    t: Tab = tab.value === 'gpu' && !hasKernel ? 'asm' : tab.value;
  const access: Access = { asm: open || rank >= 1, high: open || rank >= 2 };
  const p = access.asm ? profileOf(src.template, scale) : null;
  return (
    <div class="dx-code">
      <CodeBar t={t} hasKernel={hasKernel} access={access} />
      <CodeBody id={e.id} template={src.template} t={t} access={access} p={p} />
    </div>
  );
}
