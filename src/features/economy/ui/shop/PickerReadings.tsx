import type { JSX } from 'preact';
import * as vrm from '@/features/board/ui/vrm';
import { describeId } from '@/core/ui/logic';
import { Icon } from '@/core/ui/kit/Icons';
import type { Snapshot } from '@/worker/game/game';
import type * as picker from './picker';
import { clamp01 } from './pickerText';

const VRM_CLASS: Record<vrm.VrmZone, string> = { safe: 'safe', busy: 'throttle', overload: 'unstable' };

/** The load bar with the safe, busy and overload zones. */
function VrmTrack({ v, zone }: { v: vrm.VrmReadout; zone: vrm.VrmZone }): JSX.Element {
  const busyPct = (vrm.VRM_BUSY_RATIO / v.barMax) * 100;
  const overPct = (1 / v.barMax) * 100;
  const fillPct = clamp01(v.loadRatio / v.barMax) * 100;
  return (
    <div
      class="vtrack"
      title={`${v.rail === 'ram' ? 'The memory regulator. ' : ''}${vrm.VRM_ZONE_HELP[zone]} Demand ${v.demandA.toFixed(1)} A of ${v.capacityA} A.`}
    >
      <i class="vz safe" style={{ left: '0%', width: `${busyPct}%` }} />
      <i class="vz busy" style={{ left: `${busyPct}%`, width: `${Math.max(0, overPct - busyPct)}%` }} />
      <i class="vz overload" style={{ left: `${overPct}%`, width: `${Math.max(0, 100 - overPct)}%` }} />
      <i class="vfill" style={{ width: `${fillPct}%` }} />
    </div>
  );
}

/** The regulator's heatsink, or where to put one. */
function SinkChip({ v }: { v: vrm.VrmReadout }): JSX.Element {
  const ram = v.rail === 'ram';
  return (
    <span
      class="chip"
      title={
        v.sink
          ? `${v.sink.name}: cools the regulator. Coolers with a fan blow over it too; liquid ones do not.`
          : `No ${ram ? 'RAM ' : ''}VRM heatsink: drag one onto the board's ${ram ? 'memory ' : ''}heatsink slot.`
      }
    >
      <Icon name="fan" size={12} /> {v.sink ? v.sink.name : 'no heatsink'}
    </span>
  );
}

/** The live numbers as icon chips; `tip` gives a chip's plain line for its id. */
function VrmChips({ v, tip }: { v: vrm.VrmReadout; tip: (id: string) => string }): JSX.Element {
  return (
    <div class="chips">
      <span
        class={`chip ${v.tempLevel}`}
        title={`Temperature. Throttles at ${v.throttleC} C, unstable at ${v.unstableC} C, burns at ${v.damageC} C.`}
      >
        <Icon name="flame" size={12} /> {v.tempC.toFixed(0)} °C
      </span>
      <span class="chip" title={tip('vrm.efficiency')}>
        <Icon name="eff" size={12} /> {Math.round(v.efficiency * 100)}%
      </span>
      <span
        class={`chip ${v.throttle < 1 ? 'warn' : ''}`}
        title={`Throttle: the regulator's heat holds the ${v.rail === 'ram' ? 'memory' : 'processor'} back by this much (100% is none).`}
      >
        <Icon name="clock" size={12} /> {Math.round(v.throttle * 100)}%
      </span>
      <span
        class={`chip ${v.errProb > 0.02 ? 'bad' : ''}`}
        title="Chance per busy tick that voltage droop crashes the machine. Zero while the regulator is safe."
      >
        <Icon name="warn" size={12} /> {(v.errProb * 100).toFixed(1)}%
      </span>
      <span class="chip" title={tip('vrm.heat')}>
        <Icon name="bolt" size={12} /> {v.lossW.toFixed(1)} W
      </span>
      <span class="chip" title={tip('vrm.ripple')}>
        <Icon name="wave" size={12} /> {v.ripple.toFixed(2)}
      </span>
      <SinkChip v={v} />
    </div>
  );
}

/**
 * The VRM readout: a load bar with the safe, busy and overload zones (demand over the phases' rating), then the live
 * numbers as icon chips. Each chip explains itself on hover (describeId's plain line for its id).
 */
export function VrmBlock({ v, s }: { v: vrm.VrmReadout; s: Snapshot }): JSX.Element {
  const zone = v.burnt ? 'overload' : vrm.vrmZone(v.loadRatio);
  const tip = (id: string): string => describeId(id, s)?.plain ?? '';
  return (
    <section class="pblock vrm-sec" aria-label="VRM">
      <h3>
        <Icon name="bolt" size={11} /> {v.rail === 'ram' ? 'Memory VRM' : 'VRM'}{' '}
        <span class={`zchip ${VRM_CLASS[zone]}`}>{v.burnt ? 'Burnt' : vrm.VRM_ZONE_WORD[zone]}</span>
      </h3>
      <VrmTrack v={v} zone={zone} />
      <div class="vrow mute">
        <span title={tip('vrm.load')}>
          <Icon name="gauge" size={11} /> {v.demandA.toFixed(1)} of {v.capacityA} A
        </span>
        <span title={tip('vrm.phases')}>
          <Icon name="slot" size={11} /> {v.phases} x {v.ampsPerPhase} A
        </span>
      </div>
      <VrmChips v={v} tip={tip} />
    </section>
  );
}

/** Live readings of an installed part as small icon chips. */
export function Readings({ dev }: { dev: NonNullable<picker.PickerModel['device']> }): JSX.Element {
  if (dev.burnt) {
    return (
      <div class="chips">
        <span class="chip bad">
          <Icon name="warn" size={12} /> burnt out
        </span>
      </div>
    );
  }
  return (
    <div class="chips">
      <span
        class="chip"
        title="Temperature right now, in degrees Celsius. Too hot and the part slows down (throttles), then becomes unstable."
      >
        <Icon name="flame" size={12} /> {dev.tempC.toFixed(0)} °C
      </span>
      <span
        class="chip"
        title="Power it is drawing right now, in watts. All parts together must stay under the power supply's capacity."
      >
        <Icon name="bolt" size={12} /> {dev.powerW.toFixed(1)} W
      </span>
      <span
        class="chip"
        title="Speed it is really running at compared with its stock clock (1.00x). Above 1 is overclocked, below 1 is throttled by heat."
      >
        <Icon name="clock" size={12} /> {dev.effectiveClock.toFixed(2)}x clock
      </span>
      {dev.throttle < 1 && (
        <span class="chip warn" title="Throttled: too hot, running slower than asked">
          <Icon name="warn" size={12} /> slow
        </span>
      )}
      {dev.unstable && (
        <span class="chip bad" title="Unstable: errors restart the job">
          <Icon name="warn" size={12} /> unstable
        </span>
      )}
    </div>
  );
}
