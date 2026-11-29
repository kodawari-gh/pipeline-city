import type { JSX } from 'preact';

const led = (x: number, y: number, on: boolean): JSX.Element => (
  <circle key={`l${x}`} cx={x} cy={y} r={1.5} class={on ? 'led-on' : 'led-on dim'} />
);

/** A small home box with antennas. */
function HomeRouter(): JSX.Element {
  return (
    <>
      <path d="M34 42 28 14M86 42 92 14" class="antenna" />
      <rect x={20} y={40} width={80} height={26} rx={6} class="plate edge" />
      {[0, 1, 2].map((i) => led(32 + i * 8, 49, i < 2))}
      <rect x={34} y={58} width={8} height={5} rx={1} class="jack" />
      {[0, 1].map((i) => (
        <rect key={i} x={70 + i * 12} y={58} width={8} height={5} rx={1} class="jack" />
      ))}
      <rect x={52} y={46} width={30} height={4} rx={2} class="vent" />
    </>
  );
}

/** A dark gigabit box. */
function GigabitRouter(): JSX.Element {
  return (
    <>
      <path d="M32 40 26 22M88 40 94 22" class="antenna" />
      <rect x={12} y={38} width={96} height={30} rx={5} class="plate accent-edge" />
      <rect x={12} y={38} width={96} height={4} rx={2} class="accent-bar" />
      {[0, 1, 2, 3].map((i) => led(24 + i * 8, 50, i !== 3))}
      <rect x={22} y={58} width={9} height={6} rx={1} class="jack" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={50 + i * 12} y={58} width={9} height={6} rx={1} class="jack" />
      ))}
      <rect x={72} y={46} width={28} height={4} rx={2} class="vent" />
    </>
  );
}

/** A brushed 10G box with its row of jacks. */
function TenGigRouter(): JSX.Element {
  return (
    <>
      <rect x={8} y={32} width={104} height={38} rx={4} class="plate edge" />
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x={14 + i * 9} y={37} width={6} height={2} rx={1} class="vent" />
      ))}
      <rect x={72} y={36} width={32} height={12} rx={1.5} class="ink2" />
      <rect x={76} y={40} width={24} height={4} class="screen" />
      {[0, 1, 2, 3].map((i) => led(16 + i * 7, 48, i < 3))}
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={14 + i * 11} y={56} width={8} height={7} rx={1} class="jack" />
      ))}
    </>
  );
}

/** A 1U rack unit with five QSFP+ cages. */
function RackRouter(): JSX.Element {
  return (
    <>
      <rect x={4} y={34} width={112} height={34} rx={2} class="plate edge" />
      <rect x={4} y={34} width={9} height={34} class="ink2" />
      <rect x={107} y={34} width={9} height={34} class="ink2" />
      {[40, 60].map((y) => (
        <circle key={`a${y}`} cx={8.5} cy={y} r={1.6} class="screw" />
      ))}
      {[40, 60].map((y) => (
        <circle key={`b${y}`} cx={111.5} cy={y} r={1.6} class="screw" />
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={18 + i * 5} y={38} width={2.4} height={10} rx={1} class="vent" />
      ))}
      {[0, 1, 2, 3, 4].map((i) => led(76 + i * 6, 42, i !== 4))}
      <rect x={18} y={52} width={84} height={13} rx={1} class="ink2" />
      {/* five QSFP+ cages in one row, the WAN port and the four LAN ports: a wide flat mouth each */}
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i}>
          <rect x={20 + i * 16.4} y={54} width={15} height={9} rx={0.9} class="jack" />
          <rect x={22 + i * 16.4} y={57.5} width={11} height={2} rx={0.5} class="screen" />
        </g>
      ))}
    </>
  );
}

/** The four routers, by tier. */
export function RouterArt({ tier }: { tier: number }): JSX.Element {
  if (tier <= 1) {
    return <HomeRouter />;
  }
  if (tier === 2) {
    return <GigabitRouter />;
  }
  return tier === 3 ? <TenGigRouter /> : <RackRouter />;
}

/** Short speed for a plate: 50 Mb, 1 Gb, 20 Gb. */
const plateSpeed = (mbps: number): string => (mbps >= 1000 ? `${mbps / 1000} Gb` : `${mbps} Mb`);

/** An internet plan as a wall plate: a speed dial (log scale), the speed, five tier pips and the jack. */
export function PlanPlate({ tier, down }: { tier: number; down: number }): JSX.Element {
  const arc = 'M34 60 A26 26 0 0 1 86 60';
  const frac = Math.min(1, Math.max(0.06, Math.log10(down / 25) / Math.log10(20_000 / 25)));
  return (
    <>
      <rect x={14} y={6} width={92} height={72} rx={9} class="plate edge" />
      {Array.from({ length: 5 }, (_, i) => (
        <circle key={i} cx={36 + i * 12} cy={16} r={2.4} class={i < tier ? 'pip-on' : 'pip'} />
      ))}
      <path d={arc} pathLength={100} class="gauge-track" fill="none" stroke-width={6} stroke-linecap="round" />
      <path
        d={arc}
        pathLength={100}
        class="gauge-fill"
        fill="none"
        stroke-width={6}
        stroke-linecap="round"
        stroke-dasharray={`${frac * 100} 100`}
      />
      <text x={60} y={55} class="dial-txt" font-size={13}>
        {plateSpeed(down)}
      </text>
      <rect x={50} y={64} width={20} height={9} rx={2} class="jack" />
      <rect x={54} y={66} width={12} height={5} rx={1} class="screen" />
    </>
  );
}
