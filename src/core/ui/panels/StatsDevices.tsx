import type { VNode } from 'preact';
import type { DeviceSnap } from '@/worker/game/game';
import { getSpec } from '@/features/board/sim/specs';
import { splitName } from '@/features/economy/ui/shop/shopdata';
import { tempLevel } from '../logic';
import { Meter } from '../kit/Meter';

// The Devices section of the Stats drawer: one block per part, with its clock, temperature and power.

function Device({ d }: { d: DeviceSnap }) {
  const spec = getSpec(d.spec);
  const max = spec ? spec.thermal.damageC : 100;
  const name = splitName(d.name);
  return (
    <div class="dev">
      <div class="kv">
        <span title={name.detail || undefined}>{name.title}</span>
        <b>{d.burnt ? 'burnt' : `${d.effectiveClock.toFixed(2)}x`}</b>
      </div>
      <div
        class="bar-row"
        title={
          spec
            ? `Throttles at ${spec.thermal.throttleC} C, unstable at ${spec.thermal.unstableC} C, burns at ${spec.thermal.damageC} C`
            : ''
        }
      >
        <span>temp</span>
        <Meter
          value={d.tempC}
          max={max}
          mark={spec?.thermal.throttleC}
          level={d.burnt ? 'bad' : tempLevel(d.tempC, spec)}
          label={`${d.name} temperature`}
          text={`${d.tempC.toFixed(0)} °C`}
        />
        <b>{d.tempC.toFixed(0)} °C</b>
      </div>
      <div class="kv sub">
        <span>power</span>
        <b>{d.powerW.toFixed(1)} W</b>
      </div>
    </div>
  );
}

export function Devices({ devices }: { devices: DeviceSnap[] }): VNode {
  return (
    <section>
      <h3>Devices</h3>
      {devices
        .filter((d) => d.kind !== 'cooler' && d.kind !== 'psu')
        .map((d) => (
          <Device key={d.id} d={d} />
        ))}
    </section>
  );
}
