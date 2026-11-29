import type { VNode } from 'preact';
import type { Snapshot } from '@/worker/game/game';
import { VRM_ZONE_HELP, vrmReadout, vrmZone } from '@/features/board/ui/vrm';
import { describeId } from '../logic';
import { Meter } from '../kit/Meter';
import { Fold } from './StatsFold';

// The VRM section of the Stats drawer: the load and temperature bars, then the regulator's numbers.

type Vrm = NonNullable<ReturnType<typeof vrmReadout>>;

const VRM_LEVEL: Record<ReturnType<typeof vrmZone>, 'bad' | 'warn' | 'ok'> = {
  overload: 'bad',
  busy: 'warn',
  safe: 'ok',
};

function VrmBars({ vrm }: { vrm: Vrm }) {
  return (
    <>
      <div
        class="bar-row"
        title={`Demand ${vrm.demandA.toFixed(1)} A of ${vrm.capacityA} A. ${VRM_ZONE_HELP[vrmZone(vrm.loadRatio)]}`}
      >
        <span>load</span>
        <Meter
          value={vrm.loadRatio}
          max={vrm.barMax}
          mark={1}
          level={VRM_LEVEL[vrm.zone]}
          label="VRM load against its rating"
          text={`${Math.round(vrm.loadRatio * 100)} percent of rating`}
        />
        <b>{Math.round(vrm.loadRatio * 100)}%</b>
      </div>
      <div
        class="bar-row"
        title={`Temperature. Throttles at ${vrm.throttleC} C, unstable at ${vrm.unstableC} C, burns at ${vrm.damageC} C.`}
      >
        <span>temp</span>
        <Meter
          value={vrm.tempC}
          max={vrm.damageC}
          mark={vrm.throttleC}
          level={vrm.tempLevel}
          label="VRM temperature"
          text={`${vrm.tempC.toFixed(0)} °C`}
        />
        <b>{vrm.tempC.toFixed(0)} °C</b>
      </div>
    </>
  );
}

function VrmNumbers({ vrm, s }: { vrm: Vrm; s: Snapshot }) {
  return (
    <>
      <div class="kv" title={describeId('vrm.efficiency', s)?.plain}>
        <span>efficiency</span>
        <b>{Math.round(vrm.efficiency * 100)}%</b>
      </div>
      <div class="kv" title="Throttle: the regulator's heat holds the processor back by this much (100% is none).">
        <span>throttle</span>
        <b>{Math.round(vrm.throttle * 100)}%</b>
      </div>
      <div class="kv" title="Chance per busy tick that voltage droop crashes the machine.">
        <span>crash chance</span>
        <b>{(vrm.errProb * 100).toFixed(1)}%</b>
      </div>
      <div class="kv" title={describeId('vrm.heat', s)?.plain}>
        <span>heat</span>
        <b>{vrm.lossW.toFixed(1)} W</b>
      </div>
      <div class="kv" title={describeId('vrm.ripple', s)?.plain}>
        <span>ripple</span>
        <b>{vrm.ripple.toFixed(2)}</b>
      </div>
      {vrm.burnt && (
        <div class="kv bad">
          <span>state</span>
          <b>burnt out</b>
        </div>
      )}
    </>
  );
}

export function VrmFold({ s }: { s: Snapshot }): VNode | null {
  const vrm = vrmReadout(s);
  if (!vrm) {
    return null;
  }
  return (
    <Fold
      title={vrm.sink ? 'VRM (heatsink)' : 'VRM'}
      hint={VRM_ZONE_HELP[vrmZone(vrm.loadRatio)]}
      note={vrm.burnt ? 'burnt out' : `${Math.round(vrm.loadRatio * 100)}% load`}
      open={vrm.zone !== 'safe' || vrm.burnt}
    >
      <VrmBars vrm={vrm} />
      <VrmNumbers vrm={vrm} s={s} />
    </Fold>
  );
}
