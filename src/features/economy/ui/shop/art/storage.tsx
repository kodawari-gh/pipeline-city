import type { JSX } from 'preact';
import type * as boardSim from '@/features/board/sim/specs';

/** HDD: a spinning platter with an actuator arm (slow and cheap). */
function Hdd(): JSX.Element {
  return (
    <>
      <rect x={14} y={10} width={92} height={64} rx={6} class="plate edge" />
      <circle cx={52} cy={42} r={27} class="die" />
      <circle cx={52} cy={42} r={19} class="fanring" />
      <circle cx={52} cy={42} r={11} class="fanring" />
      <circle cx={52} cy={42} r={3.5} class="ink" />
      <path d="M92 20 L84 52" class="blade" />
      <rect x={80} y={50} width={10} height={6} rx={1.5} class="ink" />
      <rect x={18} y={66} width={14} height={5} rx={1} class="pin" />
    </>
  );
}

/** SATA SSD: a flat 2.5-inch board with memory chips and the SATA connector (fast, but on the old bus). */
function SsdSata(): JSX.Element {
  return (
    <>
      <rect x={18} y={14} width={84} height={56} rx={4} class="plate edge" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={28 + i * 17} y={24} width={12} height={16} rx={1.5} class="stick" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={28 + i * 17} y={46} width={12} height={5} rx={1} class="chipd" />
      ))}
      <rect x={22} y={60} width={62} height={6} rx={1} class="ink2" />
      <rect x={86} y={62} width={14} height={8} rx={1.5} class="pin" />
    </>
  );
}

/** NVMe stick: a long thin M.2 card with a notch and a row of chips (the fastest). */
function SsdNvme(): JSX.Element {
  return (
    <>
      <rect x={10} y={34} width={100} height={18} rx={2} class="plate edge" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={22 + i * 15} y={39} width={10} height={8} rx={1} class="chipd" />
      ))}
      <rect x={98} y={34} width={12} height={18} rx={1} class="ink2" />
      <rect x={10} y={52} width={100} height={3} rx={1} class="pin" />
    </>
  );
}

/** The drive for a storage part's look. */
export function Drive({ visual }: { visual: boardSim.StorageSpec['visual'] }): JSX.Element {
  if (visual === 'hdd') {
    return <Hdd />;
  }
  return visual === 'ssd-nvme' ? <SsdNvme /> : <SsdSata />;
}
