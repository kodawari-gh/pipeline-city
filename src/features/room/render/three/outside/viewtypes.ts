// What the view out of the window is built and drawn with (`view.ts`).
import type * as threeTypes from 'three';
import type * as detailTypes from './detail';
import type { Crop, ScreenBox } from './windowbox';

export interface ViewOptions {
  /** How much of the city is built (`detail.ts`). */
  detail?: detailTypes.CityDetail;
  cuts?: detailTypes.CityCuts;
  /** Build only the quad; the caller runs `build` (`make` does, a step at a time). */
  defer?: boolean;
}

export interface MakeOptions {
  detail: detailTypes.CityDetail;
  /** Runs before each step, told its name and how far along the city is. */
  between: (label: string, share: number) => Promise<void>;
  /** The buildings build first, in slices with `turn` between, while `until` (the baked textures) loads. */
  early?: { until: Promise<void>; turn: () => Promise<void> } | undefined;
}

/** A draw's room camera, and the multisampling of the frame's scene target. */
export interface Shot {
  camera: threeTypes.PerspectiveCamera;
  samples: number;
}

/** One draw of the picture: the frame's size, whether the eye moved, and the window's box in it. */
export interface Look extends Shot {
  fw: number;
  fh: number;
  moved: boolean;
  box: ScreenBox;
  crop: Crop;
}
