import type { JSX } from 'preact';
import * as boardSim from '@/features/board/sim/specs';
import { getOsSpec } from '@/features/os/sim';
import { getIspSpec, getRouterSpec } from '@/features/network/sim/specs';
import { rem } from '@/core/ui/kit/units';
import { thumbOf, thumbsVersion } from '@/features/board/render/thumbs';
import { PlanPlate, RouterArt } from './art/network';
import { specArt } from './art/specArt';
import { Board, OsDisc } from './art/system';

// Inline SVG illustrations of each part, drawn from its spec: a CPU die with its pipeline per tier, RAM sticks (count
// and size) with a latency gauge, a cooler with fins/fan/tubes, a PSU wattage dial, a board with its slot counts.
// The drawings are in `art/`. Colours come from the theme classes in ui.css (`.art .ink` etc.), so light and dark both work.

const VB = { w: 120, h: 84 };

/** The drawing for an id (a board tier, an OS, a router, an ISP plan or a device); null for an unknown one. */
function bodyOf(id: string): JSX.Element | null {
  const bm = /^board(?<tier>\d+)$/u.exec(id);
  if (bm !== null) {
    return <Board tier={Number(bm[1])} />;
  }
  const os = getOsSpec(id);
  if (os !== undefined) {
    return <OsDisc tier={os.tier} />;
  }
  const router = getRouterSpec(id);
  if (router !== undefined) {
    return <RouterArt tier={router.tier} />;
  }
  const isp = getIspSpec(id);
  if (isp !== undefined) {
    return <PlanPlate tier={isp.tier} down={isp.downMbps} />;
  }
  const spec = boardSim.getSpec(id);
  return spec === undefined ? null : specArt(spec);
}

/** Illustration for a spec id or a board tier id (`board1`). Unknown ids draw nothing. */
export function PartArt({
  id,
  size = 64,
  label,
  fill,
}: {
  id: string;
  size?: number;
  label?: string;
  fill?: boolean;
}): JSX.Element | null {
  // the real thing first: the picture the board's own art renders (reading the version re-renders this when it arrives)
  void thumbsVersion.value;
  const url = thumbOf(id);
  // (`fill`: as wide as its box, whatever that is; else `size` design units)
  const width = fill === true ? '100%' : rem(size);
  const style = { width, aspectRatio: `${VB.w} / ${VB.h}` };
  if (url !== null && url !== '') {
    return <img class="art art-img" src={url} alt={label ?? id} draggable={false} decoding="async" style={style} />;
  }
  const body = bodyOf(id);
  if (body === null) {
    return null;
  }
  return (
    <svg class="art" style={style} viewBox={`0 0 ${VB.w} ${VB.h}`} role="img" aria-label={label ?? id}>
      {body}
    </svg>
  );
}
