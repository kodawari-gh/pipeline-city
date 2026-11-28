// The showcase viewer's graphics settings (`viewrig.ts`).
import type { DirectionalLight, Scene, WebGLRenderer } from 'three';
import { effect } from '@preact/signals';
import { effective, pixelRatio } from '@/app/graphics';
import { anisotropy, refilter } from './geometry';

/** The shadow map's side by the shadow quality (Off, Low, Med, High, Ultra). */
const SHADOW_PX = [1, 512, 1024, 2048, 4096];

/**
 * Follow the graphics settings (`app/graphics.ts`): the pixels drawn, the brightness, the shadows and the texture filtering. `resize` runs after
 * each change. Returns the stop.
 */
export function followSettings(
  { renderer, scene, key }: { renderer: WebGLRenderer; scene: Scene; key: DirectionalLight },
  resize: () => void,
): () => void {
  return effect(() => {
    const g = effective.value;
    renderer.setPixelRatio(pixelRatio(g.scale));
    renderer.toneMappingExposure = 1.6 * g.brightness;
    renderer.shadowMap.enabled = g.shadows > 0;
    const px = SHADOW_PX[g.shadows] ?? 1024;
    if (key.shadow.mapSize.x !== px) {
      key.shadow.mapSize.set(px, px);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    if (g.filtering !== anisotropy()) {
      refilter(scene, g.filtering);
    }
    resize();
  });
}
