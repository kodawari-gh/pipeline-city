import type { JSX } from 'preact';

/** A fan seen from above: the ring, the hub and four blade arcs. */
function Vanes({ cx, cy, r }: { cx: number; cy: number; r: number }): JSX.Element {
  const k = r * 0.3;
  return (
    <>
      <circle cx={cx} cy={cy} r={r} class="fanring" />
      <circle cx={cx} cy={cy} r={k} class="ink" />
      <path
        d={`M${cx} ${cy - k}a${k} ${k} 0 0 1 ${k} ${k}M${cx + k} ${cy}a${k} ${k} 0 0 1-${k} ${k}M${cx} ${cy + k}a${k} ${k} 0 0 1-${k}-${k}M${cx - k} ${cy}a${k} ${k} 0 0 1 ${k}-${k}`}
        class="blade"
      />
    </>
  );
}

function FinStack({ x }: { x: number }): JSX.Element {
  return (
    <>
      <rect x={x} y={14} width={14} height={56} rx={2} class="plate edge" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} x={x + 1.5} y={17 + i * 7.5} width={11} height={2} rx={1} class="fin" />
      ))}
    </>
  );
}

/** A plate with a radial-vaned fan. */
function PlateCooler(): JSX.Element {
  return (
    <>
      <rect x={20} y={10} width={80} height={64} rx={5} class="plate edge" />
      {Array.from({ length: 12 }, (_, i) => {
        const th = (i / 12) * Math.PI * 2;
        return (
          <path
            key={i}
            d={`M${60 + Math.cos(th) * 18} ${42 + Math.sin(th) * 18}L${60 + Math.cos(th) * 28} ${42 + Math.sin(th) * 28}`}
            class="fin"
            stroke-width={2}
            fill="none"
          />
        );
      })}
      <Vanes cx={60} cy={42} r={17} />
    </>
  );
}

/** Two fin stacks, copper pipes between them, a frame fan. */
function TowerCooler(): JSX.Element {
  return (
    <>
      <FinStack x={14} />
      <FinStack x={92} />
      <path d="M21 26H99M21 42H99M21 58H99" class="tube" fill="none" stroke-width={3} />
      <rect x={34} y={14} width={52} height={56} rx={4} class="plate edge" />
      <Vanes cx={60} cy={42} r={20} />
    </>
  );
}

/** An all-in-one: the pump on the CPU, two tubes up to a radiator with a fan. */
function LiquidCooler(): JSX.Element {
  return (
    <>
      <rect x={14} y={58} width={34} height={20} rx={5} class="ink2" />
      <circle cx={31} cy={68} r={7} class="fanring" />
      <path d="M22 58V36C22 22 34 22 34 14M40 58V44C40 26 52 26 52 14" class="tube" fill="none" stroke-width={3} />
      <rect x={28} y={6} width={84} height={12} rx={3} class="plate edge" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={46 + i * 6} y={8} width={2} height={8} class="fin" />
      ))}
      <Vanes cx={96} cy={12} r={5} />
    </>
  );
}

export function Cooler({ tier }: { tier: number }): JSX.Element {
  if (tier === 0) {
    return <PlateCooler />;
  }
  return tier === 1 ? <TowerCooler /> : <LiquidCooler />;
}
