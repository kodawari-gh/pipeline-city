/* oxlint-disable typescript/no-non-null-assertion -- the frame index is within the pictures */
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the canvas is the picture; another tag would change the look */
// The picture a graphics job draws, as the display shows it.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { gpuPicture } from '../sim/gen';
import { frameColor, pictureOf } from '../../room/render/desk/screenmodel';
import type * as jobdexTypes from '../sim/jobdex';
import { CODE_SOURCE } from '../sim/jobcode';
import { Icon } from '@/core/ui/kit/Icons';
import { scaleOf } from './almanacState';

/** The frame to show of an animation of `n` frames: it plays in a loop, as the display shows the card's frames one after the other. */
function useFrameLoop(n: number): number {
  const [k, setK] = useState(0);
  useEffect(() => {
    const t =
      n < 2
        ? undefined
        : setInterval(() => {
            setK((x) => (x + 1) % n);
          }, 150);
    return () => {
      clearInterval(t);
    };
  }, [n]);
  return k % n;
}

/** One canvas pixel per cell of the picture, in the display's colours. */
function drawPicture(cv: HTMLCanvasElement, m: ReturnType<typeof pictureOf>): void {
  cv.width = m.cols;
  cv.height = m.rows;
  const c = cv.getContext('2d');
  if (!c) {
    return;
  }
  const img = c.createImageData(m.cols, m.rows);
  for (const [i, v] of m.cells.entries()) {
    const color = frameColor(v);
    img.data[i * 4] = Number.parseInt(color.slice(1, 3), 16);
    img.data[i * 4 + 1] = Number.parseInt(color.slice(3, 5), 16);
    img.data[i * 4 + 2] = Number.parseInt(color.slice(5, 7), 16);
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

/** What the job leaves on a graphics display: its output words as the display shows them, one cell per word, on the same heat scale. Only for a job a GPU draws. */
export function Preview({ e }: { e: jobdexTypes.DexEntry }): JSX.Element | null {
  const src = CODE_SOURCE[e.id];
  const scale = scaleOf.value[e.id] ?? src?.scales[0] ?? 1;
  const pics = src ? gpuPicture(src.template, 7, scale) : null;
  const ref = useRef<HTMLCanvasElement>(null);
  const n = pics?.length ?? 1;
  const k = useFrameLoop(n);
  const m = pics ? pictureOf(pics[k]!) : null;
  useEffect(() => {
    if (ref.current && m) {
      drawPicture(ref.current, m);
    }
  });
  if (!m) {
    return null;
  }
  return (
    <div class="dx-code dx-preview">
      <div class="dx-codebar">
        <span class="dx-win">
          <Icon name="screen" size={12} /> Output
        </span>
        <span class="mute">
          {m.cols} x {m.rows} on a graphics display{n > 1 ? `, ${n} frames` : ''}
        </span>
      </div>
      <canvas
        ref={ref}
        class="dx-shot"
        style={{ aspectRatio: `${m.cols} / ${m.rows}` }}
        role="img"
        aria-label="The picture this job draws"
      />
    </div>
  );
}
