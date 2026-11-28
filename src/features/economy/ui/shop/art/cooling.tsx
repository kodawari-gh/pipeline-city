import type { JSX } from 'preact';
import type * as boardSim from '@/features/board/sim/specs';

/** The corners of a fan's frame, in half sides from its centre. */
const CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** A fan from its intake: the square frame with four screw bosses, the ring, the blades and the hub. A bigger fan draws bigger; high-airflow has more blades. */
export function Fan({ spec }: { spec: boardSim.FanSpec }): JSX.Element {
  const side = 30 + (spec.size - 40) * 0.46,
    h = side / 2,
    r = side * 0.44,
    cx = 60,
    cy = 42,
    n = spec.tier > 0 ? 9 : 7;
  return (
    <>
      <rect x={cx - h} y={cy - h} width={side} height={side} rx={side * 0.1} class="plate edge" />
      {CORNERS.map(([sx, sy]) => (
        <circle key={`${sx},${sy}`} cx={cx + sx * h * 0.8} cy={cy + sy * h * 0.8} r={side * 0.035} class="ink" />
      ))}
      <circle cx={cx} cy={cy} r={r} class="fanring" />
      {Array.from({ length: n }, (_, i) => {
        const th = (i / n) * Math.PI * 2,
          at = (rad: number, turn: number) => `${cx + Math.cos(th + turn) * rad} ${cy + Math.sin(th + turn) * rad}`;
        return <path key={i} d={`M${at(r * 0.3, 0)}Q${at(r * 0.72, 0.1)} ${at(r * 0.92, 0.62)}`} class="blade" />;
      })}
      <circle cx={cx} cy={cy} r={r * 0.3} class="ink" />
    </>
  );
}

/**
 * A VRM heatsink, bolted over the board's regulator: fins (tier 0), big fins (tier 1), fins and a small fan (tier 2).
 * The base sits on a row of MOSFET blocks so it reads as "on the board's voltage regulators".
 */
export function VrmSink({ tier }: { tier: number }): JSX.Element {
  const mosfets = [0, 1, 2, 3, 4].map((i) => (
    <rect key={i} x={26 + i * 15} y={66} width={10} height={8} rx={1.5} class="chipd" />
  ));
  if (tier === 0) {
    return (
      <>
        {mosfets}
        <rect x={22} y={56} width={76} height={8} rx={2} class="ink2" />
        {Array.from({ length: 6 }, (_, i) => (
          <rect key={i} x={26 + i * 12} y={28} width={4} height={28} rx={1} class="fin" />
        ))}
      </>
    );
  }
  if (tier === 1) {
    return (
      <>
        {mosfets}
        <rect x={18} y={52} width={84} height={12} rx={2} class="ink2" />
        {Array.from({ length: 7 }, (_, i) => (
          <rect key={i} x={22 + i * 11} y={14} width={6} height={38} rx={1.5} class="fin" />
        ))}
      </>
    );
  }
  return (
    <>
      {mosfets}
      <rect x={14} y={54} width={62} height={10} rx={2} class="ink2" />
      {Array.from({ length: 4 }, (_, i) => (
        <rect key={i} x={18 + i * 13} y={26} width={5} height={28} rx={1} class="fin" />
      ))}
      <circle cx={92} cy={38} r={20} class="fanring" />
      <circle cx={92} cy={38} r={5} class="ink" />
      <path d="M92 33a5 5 0 0 1 5 5M97 38a5 5 0 0 1-5 5M92 43a5 5 0 0 1-5-5M87 38a5 5 0 0 1 5-5" class="blade" />
    </>
  );
}
