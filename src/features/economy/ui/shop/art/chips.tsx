import type { JSX } from 'preact';
import type * as boardSim from '@/features/board/sim/specs';
import { goodness } from '../picker';

export function Cpu({ spec }: { spec: boardSim.CpuSpec }): JSX.Element {
  const e = spec.engine;
  const pins = Array.from({ length: 7 }, (_, i) => 26 + i * 11);
  return (
    <>
      {pins.map((x) => (
        <rect key={`t${x}`} x={x} y={6} width={4} height={6} class="pin" />
      ))}
      {pins.map((x) => (
        <rect key={`b${x}`} x={x} y={72} width={4} height={6} class="pin" />
      ))}
      <rect x={14} y={12} width={92} height={60} rx={6} class="plate edge" />
      <rect x={24} y={20} width={72} height={44} rx={3} class="die" />
      {e.kind === 'unpipelined' ? (
        <>
          <rect x={32} y={30} width={56} height={24} rx={2} class="ink" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x={36 + i * 10} y={36} width={6} height={12} rx={1} class="ink-on" />
          ))}
        </>
      ) : (
        <>
          {(e.kind === 'inorder' || e.kind === 'inorder2') && e.forwarding === true && (
            <path d="M34 28 Q60 12 86 28" class="fwd" fill="none" stroke-width={1.6} />
          )}
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x={28 + i * 14} y={34} width={11} height={14} rx={2} class={i === 2 ? 'ink' : 'ink2'} />
          ))}
          {e.kind !== 'ref' && (e.cacheLines ?? 0) > 0 ? (
            <>
              {Array.from({ length: 8 }, (_, i) => (
                <rect key={i} x={30 + i * 8} y={53} width={6} height={6} rx={1} class="cache" />
              ))}
            </>
          ) : null}
        </>
      )}
    </>
  );
}

export function Ram({ spec }: { spec: boardSim.RamSpec }): JSX.Element {
  const sticks = Math.max(1, Math.min(4, Math.round(spec.sizeBytes / (16 * 1024))));
  const g = goodness('ram', { key: 'latency', value: spec.latency, higherIsBetter: false });
  const x0 = 18;
  const gap = 4;
  const w = 9;
  const h = 46;
  const arc = 'M80 62 A18 18 0 0 1 116 62';
  return (
    <>
      {Array.from({ length: sticks }, (_, i) => (
        <g key={i}>
          <rect x={x0 + i * (w + gap)} y={16} width={w} height={h} rx={1.5} class="stick" />
          <rect x={x0 + i * (w + gap)} y={16} width={w} height={6} rx={1.5} class="ink" />
          <rect x={x0 + i * (w + gap) + 2} y={28} width={w - 4} height={5} class="chipd" />
        </g>
      ))}
      <path d={arc} pathLength={100} class="gauge-track" fill="none" stroke-width={5} stroke-linecap="round" />
      <path
        d={arc}
        pathLength={100}
        class="gauge-fill"
        fill="none"
        stroke-width={5}
        stroke-linecap="round"
        stroke-dasharray={`${Math.max(2, g * 100)} 100`}
      />
      <text x={98} y={70} class="gauge-txt" font-size={12}>
        {spec.latency}
      </text>
      <text x={98} y={52} class="gauge-lab" font-size={7}>
        lat
      </text>
    </>
  );
}
