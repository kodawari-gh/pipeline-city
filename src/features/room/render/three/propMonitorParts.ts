// The monitor's hardware round its picture (`propMonitor.ts`): the body, the bias light, the LED and the glass.
import { AdditiveBlending, CylinderGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, RectAreaLight } from 'three';
import type * as threeTypes from 'three';
import { lowDetail } from '@/core/render/three/detail';
import { SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mergeWithin } from '@/core/render/three/merge';
import { seeThrough } from '@/core/render/three/pick';
import { monitorBody } from './monitor3d';
import { NEON_WASH } from './palette';
import { MM } from './propUnits';

/** Where the monitor stands: the desk top's height (2D y down) and the depth of its back. */
export interface MonitorMount {
  deskY: number;
  z0: number;
}

/** The body: the panel, the back housing, the bracket, the stand, the ports (monitor3d.ts). */
export function addBody(
  root: threeTypes.Group,
  [m, screen]: readonly [geometryTypes.RectLike, geometryTypes.RectLike],
  mount: MonitorMount,
): void {
  // (its baked occlusion: the column into the back, the foot on the desk; `vertexao.ts`)
  root.userData['ao'] = 40 * MM;
  const body = monitorBody(m, screen, mount);
  if (lowDetail()) {
    mergeWithin(body); // (Low: the housing, bracket and stand in a few draws)
  }
  root.add(body);
}

/** The bias light behind the back, facing the wall. */
export function biasLight(m: geometryTypes.RectLike, z0: number): RectAreaLight {
  const bias = new RectAreaLight(NEON_WASH, 0, m.w - 400, m.h - 400);
  // (behind the housing's hump and its mount boss, not inside them: the game's area light casts no shadow, but the light bake's does, and a
  // strip shut in the housing gave the wall no baked light)
  bias.position.set(m.x + m.w / 2, -(m.y + m.h / 2), z0 - 40 * MM);
  return bias;
}

/** The power LED at the panel's lower right. */
export function powerLed(m: geometryTypes.RectLike, z0: number, lit: threeTypes.Material): threeTypes.Object3D {
  const led = new Mesh(new CylinderGeometry(28, 28, 20, SEG.midRound), lit);
  led.rotation.x = Math.PI / 2;
  led.position.set(m.x + m.w - 260, -(m.y + m.h - 70), z0 + 186);
  return seeThrough(led);
}

/**
 * The panel's glass: no colour of its own, only what it mirrors (the window, the lamp, the room), added over the picture. The lights' own
 * glints are left out: the screen's light stands just in front of it and would shine back as a white spot in its middle.
 */
function screenGlass(): MeshStandardMaterial {
  const glassM = new MeshStandardMaterial({
    color: 0x00_00_00,
    roughness: 0.12,
    metalness: 0,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  glassM.onBeforeCompile = (sh): void => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);',
    );
  };
  return glassM;
}

/** The glass pane over the screen. */
export function glassPane(screen: geometryTypes.RectLike, z0: number): threeTypes.Object3D {
  const glass = new Mesh(new PlaneGeometry(screen.w, screen.h), screenGlass());
  glass.position.set(screen.x + screen.w / 2, -(screen.y + screen.h / 2), z0 + 186);
  return seeThrough(glass);
}
