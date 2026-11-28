/* oxlint-disable import/max-dependencies -- the card joins the selection, the clock commands, the sim's heat model and the popup's own pieces */
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { selected } from '@/app/hover';
import { setCpuClock, setRamClock, snapshot } from '@/app/store';
import * as boardSim from '@/features/board/sim/specs';
import type { Snapshot } from '@/worker/game/game';
import { fmtClock } from '@/core/ui/logic';
import * as picker from './picker';
import * as vrm from '@/features/board/ui/vrm';
import { Icon } from '@/core/ui/kit/Icons';
import { PickerBody } from './PickerBody';
import { usePopupPlacement } from './pickerPlace';
import { clamp01, shortName } from './pickerText';

const ZONE_WORD: Record<picker.ZoneName, string> = { safe: 'Safe', throttle: 'Throttle', unstable: 'Unstable' };
const ZONE_HELP: Record<picker.ZoneName, string> = {
  safe: 'Runs at full speed with this cooler.',
  throttle: 'Too hot: the chip slows itself down, so it runs slower than you asked.',
  unstable: 'Too hot: errors restart the job. Cool it down or slow the clock.',
};

/** Overclock dial: the track is coloured by zone (safe, throttle, unstable) from the sim's heat model. */
function ClockDial({ s, cpu }: { s: Snapshot; cpu: NonNullable<picker.PickerModel['device']> }) {
  const c = s.cpuClock;
  const spec = boardSim.getSpec(cpu.spec);
  if (!c || spec?.kind !== 'cpu') {
    return null;
  }
  const cooler = picker.installedCooler(s);
  const z = picker.clockZones(spec, cooler);
  const span = c.max - c.min || 1;
  const pos = (x: number) => clamp01((x - c.min) / span) * 100;
  const thrPct = pos(z.throttleAt);
  const badPct = pos(z.unstableAt);
  const zone = picker.zoneOf(z, c.value);
  const est = picker.estTempC(spec, cooler, c.value);
  return (
    <div
      class="dial"
      title={`${ZONE_HELP[zone]} Estimated steady temperature with ${cooler ? shortName(cooler.name) : 'no cooler'}.`}
    >
      <div class="dtrack" aria-hidden="true">
        <i class="z safe" style={{ left: '0%', width: `${thrPct}%` }} />
        <i class="z throttle" style={{ left: `${thrPct}%`, width: `${Math.max(0, badPct - thrPct)}%` }} />
        <i class="z unstable" style={{ left: `${badPct}%`, width: `${Math.max(0, 100 - badPct)}%` }} />
        <i class="dbase" style={{ left: `${pos(spec.clock.base)}%` }} title="Stock clock" />
        <i class={`knob ${zone}`} style={{ left: `${pos(c.value)}%` }} />
      </div>
      <input
        type="range"
        data-cue="ui_slider_tick"
        class="dinput"
        min={c.min}
        max={c.max}
        step={0.05}
        value={c.value}
        aria-label="CPU clock"
        onInput={(e) => {
          setCpuClock(Number(e.currentTarget.value));
        }}
      />
      <div class="drow">
        <span class={`zchip ${zone}`}>{ZONE_WORD[zone]}</span>
        <span class="readout" title="Estimated steady temperature">
          <Icon name="flame" size={12} /> ~{est.toFixed(0)} °C
        </span>
        <span class="value">{fmtClock(c.value)}</span>
      </div>
    </div>
  );
}

/** The zone of a memory clock: the regulator's rating limits it as the heat does. */
function ramZone(z: { throttleAt: number; unstableAt: number; overloadAt: number }, value: number): picker.ZoneName {
  if (value >= Math.min(z.unstableAt, z.overloadAt)) {
    return 'unstable';
  }
  return value >= z.throttleAt ? 'throttle' : 'safe';
}

/** Memory overclock dial: like the processor's, with a second marker where the memory regulator runs out of rating. */
function RamClockDial({ s, dev }: { s: Snapshot; dev: NonNullable<picker.PickerModel['device']> }) {
  const spec = boardSim.getSpec(dev.spec);
  const z = vrm.ramZones(s, dev.id);
  if (spec?.kind !== 'ram' || !z) {
    return null;
  }
  const value = dev.requestedClock ?? spec.clock.base;
  const span = z.max - z.min || 1;
  const pos = (x: number) => clamp01((x - z.min) / span) * 100;
  const thrPct = pos(Math.min(z.throttleAt, z.overloadAt)),
    badPct = pos(Math.min(z.unstableAt, z.overloadAt));
  const zone = ramZone(z, value);
  const est = 25 + (spec.loadW * spec.heatFactor * (value / spec.clock.base) ** 3) / spec.thermal.passive;
  return (
    <div
      class="dial"
      title={`Memory clock. ${ZONE_HELP[zone]} The memory regulator ${Number.isFinite(z.overloadAt) ? `runs out of rating near ${z.overloadAt.toFixed(2)}x` : 'can feed any clock here'} with the other sticks as they are now.`}
    >
      <div class="dtrack" aria-hidden="true">
        <i class="z safe" style={{ left: '0%', width: `${thrPct}%` }} />
        <i class="z throttle" style={{ left: `${thrPct}%`, width: `${Math.max(0, badPct - thrPct)}%` }} />
        <i class="z unstable" style={{ left: `${badPct}%`, width: `${Math.max(0, 100 - badPct)}%` }} />
        <i class="dbase" style={{ left: `${pos(z.base)}%` }} title="Stock clock" />
        <i class={`knob ${zone}`} style={{ left: `${pos(value)}%` }} />
      </div>
      <input
        type="range"
        data-cue="ui_slider_tick"
        class="dinput"
        min={z.min}
        max={z.max}
        step={0.05}
        value={value}
        aria-label="Memory clock"
        onInput={(e) => {
          setRamClock(dev.id, Number(e.currentTarget.value));
        }}
      />
      <div class="drow">
        <span class={`zchip ${zone}`}>{ZONE_WORD[zone]}</span>
        <span class="readout" title="Estimated steady temperature of the stick">
          <Icon name="flame" size={12} /> ~{est.toFixed(0)} °C
        </span>
        <span class="value">{fmtClock(value)}</span>
      </div>
    </div>
  );
}

/** The clock dial of a processor or a memory stick that has one. */
function ClockDials({ m, s }: { m: picker.PickerModel; s: Snapshot }) {
  if (!m.clock || !m.device) {
    return null;
  }
  if (m.kind === 'cpu' && s.cpuClock) {
    return <ClockDial s={s} cpu={m.device} />;
  }
  return m.kind === 'ram' ? <RamClockDial s={s} dev={m.device} /> : null;
}

/**
 * The contextual card for the selected id: a part (with upgrades), a key, the power button or the USB port. It is a popup
 * next to the object (`anchorOf`, recomputed on `cameraRev`): right, then left, below, above; flipped and clamped inside
 * the free area, with a tail pointing at the object. The shell persists across selections, so position and height glide.
 * Ids without a world rect (hidden at far zoom, off screen) dock at the bottom right of the free area, next to the
 * inventory shelf; `inv:<id>` tiles anchor to their DOM tile, above it.
 */
export function PickerCard(): JSX.Element | null {
  const id = selected.value;
  const s = snapshot.value;
  const shell = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  // Escape closes the card. Registered while a card is open only.
  useEffect(() => {
    if (id === null || id === '') {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- noImplicitReturns needs the value
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        selected.value = null;
      }
    };
    globalThis.addEventListener('keydown', onKey);
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [id]);

  // A spare part in the inventory shows its stats in the shelf's own side card, not here.
  const m = id !== null && id !== '' && s && !id.startsWith('inv:') ? picker.pickerFor(id, s) : null;
  usePopupPlacement({ shell, content, open: m !== null, id });

  if (id === null || id === '' || !s || !m) {
    return null;
  }
  // The shell is not keyed (position and height glide); the content is (a different selection starts with the default comparison).
  return (
    <aside class="card picker part-picker" ref={shell} data-side="dock" aria-label={m.title}>
      <i class="tail" aria-hidden="true" />
      <div class="pk-body">
        <PickerBody key={id} m={m} s={s} content={content} dials={<ClockDials m={m} s={s} />} />
      </div>
    </aside>
  );
}
