// Performance tiers: what the device can run, never what its input is.
import { PRESETS } from './graphicsOptions';
import type { DeviceInfo, Graphics, Tier } from './graphicsTypes';

export const TIERS: readonly [Tier, Tier, Tier] = ['low', 'medium', 'high'];
export const isTier = (v: unknown): v is Tier => TIERS.some((t) => t === v);
export const TIER_NAMES: readonly (readonly [Tier, string])[] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];
export const tierName = (t: Tier): string => TIER_NAMES.find(([id]) => id === t)?.[1] ?? t;

/** A tier is its preset, at 60 fps. The Low preset is the Low tier's picture too. */
export function tierGraphics(tier: Tier, base: Graphics): Graphics {
  return { ...base, ...PRESETS[tier], fps: 60 };
}

/** An index into `TIERS`. */
type Rank = 0 | 1 | 2;

/** The class of the GPU named by the (lower case) renderer string; `small`: a phone-sized screen. */
function gpuClass(r: string, small: boolean): { rank: Rank; why: string } {
  if (/swiftshader|llvmpipe|softpipe|basic render|software/u.test(r)) {
    return { rank: 0, why: 'software rendering' };
  }
  if (/adreno|mali|powervr|immortalis|videocore|xclipse/u.test(r)) {
    return { rank: 0, why: 'mobile GPU' };
  }
  if (/apple m\d/u.test(r)) {
    return { rank: 2, why: 'Apple M GPU' };
  }
  if (r.includes('apple')) {
    return small ? { rank: 0, why: 'phone GPU' } : { rank: 1, why: 'Apple GPU' };
  }
  if (/nvidia|geforce|rtx|gtx|radeon (?:rx|pro)|radeon\(tm\) (?:rx|pro)/u.test(r)) {
    return { rank: 2, why: 'discrete GPU' };
  }
  if (/intel|uhd|iris|radeon|vega|integrated/u.test(r)) {
    return { rank: 1, why: 'integrated GPU' };
  }
  return { rank: 1, why: 'unknown GPU' };
}

/** The highest rank the device's cores or memory allow, with the note for the reason, or null. A hidden field (0) caps nothing. */
function hardwareCap({ cores, memoryGb }: DeviceInfo): { max: Rank; note: string } | null {
  if (cores > 0 && cores <= 2) {
    return { max: 0, note: `${cores} cores` };
  }
  if (memoryGb > 0 && memoryGb <= 2) {
    return { max: 0, note: `${memoryGb} GB` };
  }
  if (cores > 0 && cores <= 4) {
    return { max: 1, note: `${cores} cores` };
  }
  if (memoryGb > 0 && memoryGb <= 4) {
    return { max: 1, note: `${memoryGb} GB` };
  }
  return null;
}

/**
 * Rules, in order. 1) The GPU class from the renderer string: software GL (SwiftShader, llvmpipe, Basic Render) and mobile GPUs (Adreno, Mali, PowerVR...)
 * -> low; an Apple GPU on a small screen -> low; NVIDIA GeForce/RTX/GTX, AMD Radeon RX/Pro, Apple M* -> high; Intel and other integrated -> medium;
 * unknown -> medium. 2) Caps: <= 2 cores or <= 2 GB -> low; <= 4 cores or <= 4 GB -> at most medium; a short screen side under 500 CSS px -> at most medium.
 */
export function pickTier(d: DeviceInfo): { tier: Tier; reason: string } {
  const short = Math.min(d.width, d.height),
    small = short > 0 && short < 500;
  const gpu = gpuClass(d.renderer.toLowerCase(), small);
  let { rank } = gpu;
  const caps: string[] = [];
  const cap = (max: Rank, note: string): void => {
    if (rank > max) {
      rank = max;
      caps.push(note);
    }
  };
  const hardware = hardwareCap(d);
  if (hardware) {
    cap(hardware.max, hardware.note);
  }
  if (small) {
    cap(1, 'small screen');
  }
  return { tier: TIERS[rank], reason: [gpu.why, ...caps].join(', ') };
}

/** The part of `navigator` that `readDeviceInfo` reads. */
interface NavigatorLike {
  hardwareConcurrency?: number;
  deviceMemory?: number;
}

/** Gathers the inputs of `pickTier`. A throwaway WebGL context reads the renderer; it is freed at once. */
export function readDeviceInfo(): DeviceInfo {
  let renderer = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    /* no WebGL: unknown */
  }
  const nav: NavigatorLike = typeof navigator === 'undefined' ? {} : navigator;
  const scr = typeof screen === 'undefined' ? { width: 0, height: 0 } : screen;
  return {
    renderer,
    cores: nav.hardwareConcurrency ?? 0,
    memoryGb: nav.deviceMemory ?? 0,
    width: scr.width,
    height: scr.height,
    dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1,
  };
}

let info: DeviceInfo | null = null;
/** This device's `readDeviceInfo`; read once. */
export const device = (): DeviceInfo => (info ??= readDeviceInfo());
let detected: { tier: Tier; reason: string } | null = null;
/** The tier this device gets from `pickTier`; read once. */
export const detect = (): { tier: Tier; reason: string } => (detected ??= pickTier(device()));
