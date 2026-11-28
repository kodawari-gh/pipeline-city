import type { JSX } from 'preact';
import * as boardSim from '@/features/board/sim/specs';

export function Psu({ spec }: { spec: boardSim.PsuSpec }): JSX.Element {
  const frac = Math.min(1, Math.sqrt(spec.watts / 1000)); // 40 W to 1 kW on one dial
  const arc = 'M28 62 A32 32 0 0 1 92 62';
  return (
    <>
      <rect x={10} y={10} width={100} height={64} rx={6} class="plate edge" />
      <path d={arc} pathLength={100} class="gauge-track" fill="none" stroke-width={7} stroke-linecap="round" />
      <path
        d={arc}
        pathLength={100}
        class="gauge-fill"
        fill="none"
        stroke-width={7}
        stroke-linecap="round"
        stroke-dasharray={`${Math.max(3, frac * 100)} 100`}
      />
      <text x={60} y={60} class="dial-txt" font-size={15}>
        {spec.watts}
      </text>
      <text x={60} y={70} class="dial-lab" font-size={8}>
        watts
      </text>
    </>
  );
}

export function Board({ tier }: { tier: number }): JSX.Element {
  const slots = boardSim.BOARD_TIERS[tier]?.slots ?? {};
  const dimm = slots.dimm ?? 0;
  const pcie = slots.pcie ?? 0;
  const bigAtx = (slots['atx-plus'] ?? 0) > 0;
  return (
    <>
      <rect x={6} y={6} width={108} height={72} rx={6} class="plate edge" />
      <rect x={16} y={18} width={26} height={26} rx={2} class="ink" />
      {Array.from({ length: dimm }, (_, i) => (
        <rect key={i} x={60 + i * 10} y={18} width={5} height={36} rx={1} class="stick" />
      ))}
      {Array.from({ length: pcie }, (_, i) => (
        <rect key={i} x={16} y={52 + i * 9} width={70} height={4} rx={1} class="fin" />
      ))}
      <rect x={100} y={18} width={8} height={bigAtx ? 36 : 22} rx={1} class="pin" />
    </>
  );
}

/** The OS as a disc: one ring for the resident OS, more rings and a scheduler dot for the later tiers. */
export function OsDisc({ tier }: { tier: number }): JSX.Element {
  const rings = Math.max(1, Math.min(3, tier));
  return (
    <>
      <circle cx={60} cy={42} r={34} class="plate edge" />
      {Array.from({ length: rings }, (_, i) => (
        <circle key={i} cx={60} cy={42} r={27 - i * 8} class="fanring" />
      ))}
      <path d="M60 22 L68 42 L60 62 L52 42 Z" class="ink" />
      <circle cx={60} cy={42} r={3} class="ink-on" />
      {tier >= 3 &&
        Array.from({ length: 4 }, (_, i) => {
          const a = (i * Math.PI) / 2;
          return <circle key={i} cx={60 + Math.cos(a) * 20} cy={42 + Math.sin(a) * 20} r={2.2} class="ink-on" />;
        })}
    </>
  );
}

export function Display(): JSX.Element {
  return (
    <>
      <rect x={20} y={12} width={80} height={52} rx={4} class="plate edge" />
      <rect x={26} y={18} width={68} height={40} rx={2} class="screen" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={32} y={24 + i * 8} width={38 - i * 6} height={3} rx={1} class="scrtxt" />
      ))}
      <rect x={52} y={64} width={16} height={6} class="ink2" />
      <rect x={36} y={70} width={48} height={4} rx={2} class="ink2" />
    </>
  );
}
