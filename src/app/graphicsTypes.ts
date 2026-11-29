// The types of the graphics settings (docs/UI.md "Graphics panel"). The values sit in the other `graphics*.ts` files; `graphics.ts` re-exports both.

export interface Graphics {
  /** Share of the screen's pixels the picture draws at, 0.5 to 1.5. */
  scale: number;
  /** Multisampling, in samples. */
  msaa: number;
  /** Ambient occlusion level. */
  ao: number;
  bloom: number;
  shadows: number;
  /** The cap on real-time room lamps; 0: no cap. */
  lights: number;
  /** Do the room's lamps cast shadows (0 or 1). The sun, moon and key light use `shadows`. */
  lightShadows: number;
  /** How dense the baked art is, as a level. */
  textures: number;
  /** Anisotropic filtering, in samples. */
  filtering: number;
  /** How often and how sharply the live dies draw, as a level. */
  live: number;
  particles: number;
  /** Frames per second at most; 0: no limit but the screen's. */
  fps: number;
  /** Brightness of the 3D picture, 0.7 to 1.3. */
  brightness: number;
  /** Lower the picture by steps while the frames stay slow. */
  auto: boolean;
}

export type Choice =
  | 'msaa'
  | 'ao'
  | 'bloom'
  | 'shadows'
  | 'lights'
  | 'lightShadows'
  | 'textures'
  | 'filtering'
  | 'live'
  | 'particles'
  | 'fps';

/** What a preset sets. The frame limit, the brightness and auto-adjust are the player's alone: a preset leaves them where they are. */
export type PresetOptions = Omit<Graphics, 'fps' | 'brightness' | 'auto'>;
export type Preset = 'low' | 'medium' | 'high' | 'ultra';

/** A performance tier. */
export type Tier = 'low' | 'medium' | 'high';

/** What `pickTier` reads. A field the browser hides is 0 or ''. */
export interface DeviceInfo {
  /** The WebGL renderer string (unmasked when the browser gives it). */
  renderer: string;
  cores: number;
  /** `navigator.deviceMemory` in GB (Chrome only, at most 8). */
  memoryGb: number;
  /** Screen size in CSS pixels. */
  width: number;
  height: number;
  /** Device pixel ratio (kept for the report; the rules use the CSS size). */
  dpr: number;
}

export interface TierRecord {
  mode: 'auto' | 'manual';
  tier: Tier;
  reason: string;
  /** Set by a step down: auto never goes up past this tier again. */
  maxUp?: Tier;
  /** When `maxUp` was set (ms), and the device it was set on (`fingerprint`). It expires after `MAX_UP_MS` or on another device. */
  maxUpAt?: number;
  maxUpFp?: string;
}
