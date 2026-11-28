import type { JSX } from 'preact';

/** A graphics card: PCB, a shroud with one to three fans by tier, the bracket with its ports and the power plug. */
export function GpuCard({ tier }: { tier: number }): JSX.Element {
  const n = Math.max(1, Math.min(3, tier));
  const w = 76 / n;
  return (
    <>
      <rect x={10} y={22} width={100} height={40} rx={4} class="plate edge" />
      <rect x={4} y={18} width={6} height={48} rx={1} class="ink2" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={0} y={26 + i * 12} width={5} height={7} rx={1} class="jack" />
      ))}
      <rect x={18} y={27} width={84} height={30} rx={3} class="ink" />
      {Array.from({ length: n }, (_, i) => {
        const cx = 22 + w * (i + 0.5);
        return (
          <g key={i}>
            <circle cx={cx} cy={42} r={Math.min(11, w / 2 - 2)} class="fanring" />
            <circle cx={cx} cy={42} r={2.4} class="ink-on" />
          </g>
        );
      })}
      <rect x={88} y={16} width={14} height={7} rx={1.5} class="jack" />
      {tier >= 3 && <rect x={70} y={16} width={14} height={7} rx={1.5} class="jack" />}
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={30 + i * 3.5} y={62} width={2} height={6} class="pin" />
      ))}
    </>
  );
}

/** An AI card: a die made of a grid of multiply-accumulate cells (4 x 4 or 8 x 8), a heatsink on the big one. */
export function NpuCard({ tier }: { tier: number }): JSX.Element {
  const k = tier >= 2 ? 8 : 4,
    size = tier >= 2 ? 34 : 28,
    c = size / k;
  return (
    <>
      <rect x={10} y={22} width={100} height={40} rx={4} class="plate edge" />
      <rect x={4} y={18} width={6} height={48} rx={1} class="ink2" />
      <circle cx={2.5} cy={42} r={1.8} class="led-on" />
      <rect x={20} y={42 - size / 2 - 3} width={size + 6} height={size + 6} rx={3} class="ink" />
      {Array.from({ length: k * k }, (_, i) => (
        <rect
          key={i}
          x={23 + (i % k) * c + 0.5}
          y={42 - size / 2 + Math.floor(i / k) * c + 0.5}
          width={c - 1}
          height={c - 1}
          class="ink-on"
        />
      ))}
      {tier >= 2 &&
        Array.from({ length: 7 }, (_, i) => (
          <rect key={i} x={62 + i * 5} y={30} width={2.6} height={24} rx={0.8} class="fin" />
        ))}
      {tier >= 2 && <rect x={90} y={16} width={14} height={7} rx={1.5} class="jack" />}
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={30 + i * 3.5} y={62} width={2} height={6} class="pin" />
      ))}
    </>
  );
}

/** The secure module: a small board on a pin row, with the secure chip (and a shield on the second). */
export function TpmModule({ tier }: { tier: number }): JSX.Element {
  return (
    <>
      <rect x={28} y={14} width={64} height={46} rx={4} class="plate edge" />
      <rect x={38} y={22} width={30} height={26} rx={2} class="ink" />
      <circle cx={43} cy={27} r={1.6} class="ink-on" />
      {tier >= 2 && <rect x={72} y={22} width={14} height={16} rx={2} class="ink2" />}
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x={35 + i * 9} y={60} width={4} height={8} class="pin" />
      ))}
      <text x={60} y={56} class="gauge-lab" font-size={7}>
        TPM
      </text>
    </>
  );
}

/** The ports on the bracket: two QSFP+ cages from tier 3, else one ethernet jack, each with its two lights. */
function NicPorts({ tier }: { tier: number }): JSX.Element {
  if (tier >= 3) {
    return (
      <>
        {[0, 1].map((i) => (
          <g key={i}>
            <rect x={90} y={22 + i * 19} width={10} height={17} rx={1.2} class="jack" />
            <rect x={92} y={27 + i * 19} width={6} height={7} rx={0.8} class="screen" />
          </g>
        ))}
        <circle cx={92.6} cy={20} r={1.2} class="led-on" />
        <circle cx={97} cy={20} r={1.2} class="led-on dim" />
      </>
    );
  }
  return (
    <>
      <rect x={90} y={26} width={10} height={14} rx={1.2} class="jack" />
      <rect x={92} y={29} width={6} height={8} rx={0.8} class="screen" />
      <circle cx={92.6} cy={45} r={1.3} class="led-on" />
      <circle cx={97} cy={45} r={1.3} class="led-on dim" />
    </>
  );
}

/** Tier 3: a big heatsink with a heat pipe and a small fan. */
function NicBigSink(): JSX.Element {
  return (
    <>
      <rect x={14} y={24} width={44} height={32} rx={2} class="ink2" />
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} x={17 + i * 4.7} y={18} width={2.6} height={38} rx={0.8} class="fin" />
      ))}
      <path d="M58 34 C68 34 68 44 78 44" class="tube" fill="none" stroke-width={2.6} />
      <rect x={66} y={34} width={18} height={20} rx={2} class="ink2" />
      {Array.from({ length: 4 }, (_, i) => (
        <rect key={i} x={68 + i * 4} y={30} width={2} height={24} rx={0.7} class="fin" />
      ))}
      <circle cx={40} cy={40} r={9} class="fanring" />
      <circle cx={40} cy={40} r={2.4} class="ink" />
    </>
  );
}

/** What sits on the card: the bare controller chip (tier 1), a finned heatsink (tier 2) or the big one (tier 3). */
function NicSink({ tier }: { tier: number }): JSX.Element | null {
  if (tier === 1) {
    return (
      <>
        <rect x={28} y={30} width={22} height={20} rx={2} class="ink" />
        <rect x={56} y={34} width={9} height={9} rx={1} class="chipd" />
        <rect x={56} y={46} width={9} height={5} rx={1} class="chipd" />
      </>
    );
  }
  if (tier === 2) {
    return (
      <>
        <rect x={22} y={26} width={36} height={28} rx={2} class="ink2" />
        {Array.from({ length: 7 }, (_, i) => (
          <rect key={i} x={25 + i * 4.8} y={22} width={2.6} height={32} rx={0.8} class="fin" />
        ))}
        <rect x={64} y={32} width={9} height={9} rx={1} class="chipd" />
        <rect x={64} y={44} width={9} height={5} rx={1} class="chipd" />
      </>
    );
  }
  return tier >= 3 ? <NicBigSink /> : null;
}

/**
 * A network card: PCB with its controller chip, gold fingers along the slot edge, a bracket with the ethernet jack and its two
 * LED wells. Tier 1 is bare, tier 2 has a finned heatsink, tier 3 a big heatsink with a heat pipe and a small fan, and two QSFP+ cages
 * (wider than the jack, with a flat mouth) in place of the jack; their lights stand in a block over the first.
 */
export function NicCard({ tier }: { tier: number }): JSX.Element {
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={14 + i * 6.4} y={64} width={3.6} height={7} rx={0.6} class="pin" />
      ))}
      <rect x={8} y={18} width={92} height={46} rx={3} class="plate edge" />
      <rect x={100} y={12} width={6} height={58} rx={1} class="ink2" />
      <NicPorts tier={tier} />
      <NicSink tier={tier} />
    </>
  );
}
