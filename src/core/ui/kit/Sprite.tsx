// A job's picture: its program drawn as a grid of cells, one per instruction word, coloured by what the instruction does and as bright as it was busy
// (docs/JOBS.md "The sprite"). The almanac and the log use it as the job's face; a job that is not met yet is a dark silhouette of the same shape.
import * as jobcode from '@/features/jobs/sim/jobcode';
import type { VNode } from 'preact';
import { must } from '@/core/sim/must';

const cache = new Map<string, jobcode.Sprite | null>();

/** The sprite of an almanac entry at its first scale, or null for one that has no program yet. */
function spriteFor(id: string): jobcode.Sprite | null {
  const hit = cache.get(id);
  if (hit !== undefined) {
    return hit;
  }
  const src = jobcode.CODE_SOURCE[id];
  const sp = src ? jobcode.spriteOf(jobcode.profileOf(src.template, must(src.scales[0], `scale of job ${id}`))) : null;
  cache.set(id, sp);
  return sp;
}

/** A fixed pattern for a job with no program: the shape of something not known yet. */
const MYSTERY: jobcode.Sprite = {
  cols: 10,
  rows: 4,
  cells: Array.from({ length: 34 }, (_, i) => ({ cls: 'alu' as const, heat: 0.4 + ((i * 7) % 5) / 10 })),
};

export function JobSprite({ id, silhouette, class: cls }: { id: string; silhouette?: boolean; class?: string }): VNode {
  const sp = spriteFor(id) ?? MYSTERY;
  const pad = 0.12;
  return (
    <svg
      class={`spr ${silhouette === true ? 'sil' : ''} ${cls ?? ''}`}
      viewBox={`0 0 ${sp.cols} ${sp.rows}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={silhouette === true ? 'A job you have not met' : 'The job as a picture of its program'}
    >
      {sp.cells.map((c, i) => (
        <rect
          // oxlint-disable-next-line react/no-array-index-key -- a cell is its place in the grid: the list never reorders
          key={i}
          class={`c-${c.cls}`}
          x={(i % sp.cols) + pad}
          y={Math.floor(i / sp.cols) + pad}
          width={1 - 2 * pad}
          height={1 - 2 * pad}
          rx={0.18}
          style={silhouette === true ? undefined : { opacity: 0.3 + 0.7 * c.heat }}
        />
      ))}
    </svg>
  );
}
