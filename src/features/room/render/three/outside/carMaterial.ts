// The cars' one material (`cars.ts`): each part of a model (`carModel.ts`) painted by its code.
import { MeshPhysicalMaterial } from 'three';

/** The cars' light by the hour: 0 by day, 1 at full night. */
export interface CarLight {
  night: { value: number };
}

/** The cars' one material: each part painted by its vertices' `part`, the paint from the instance's colour, the lamps lit by its `lit` (head lamps, brake). `coat` false (Low): no clearcoat, the paint is matt. */
export function carMaterial(u: CarLight, coat = true): MeshPhysicalMaterial {
  const mat = new MeshPhysicalMaterial({
    color: 0xff_ff_ff,
    roughness: 0.4,
    metalness: 0.3,
    clearcoat: coat ? 1 : 0,
    clearcoatRoughness: 0.12,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms['cNight'] = u.night;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float part;\nattribute vec2 lit;\nvarying float vPart;\nvarying vec2 vLit;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vLit = lit;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float cNight;\nvarying float vPart;\nvarying vec2 vLit;',
      )
      .replace(
        '#include <color_fragment>',
        `
int cp = int(vPart + 0.5);
float cR = 0.5, cM = 0.0, cCoat = 0.0;
vec3 cGlow = vec3(0.0);
if (cp == 0) { diffuseColor.rgb = vColor.rgb; cR = 0.36; cM = 0.45; cCoat = 1.0; }
else if (cp == 1) { diffuseColor.rgb = vec3(0.01, 0.012, 0.016); cR = 0.05; cM = 0.6; }
else if (cp == 2) { diffuseColor.rgb = vec3(0.018); cR = 0.92; }
else if (cp == 3) { diffuseColor.rgb = vec3(0.55, 0.56, 0.58); cR = 0.3; cM = 0.9; }
else if (cp == 4) { diffuseColor.rgb = vec3(0.8, 0.82, 0.85); cR = 0.1; cM = 0.3; cGlow = vec3(1.0, 0.95, 0.86) * vLit.x * (0.5 + cNight * 16.0); }
else if (cp == 5) { diffuseColor.rgb = vec3(0.3, 0.02, 0.02); cR = 0.25; cGlow = vec3(1.0, 0.05, 0.02) * (vLit.x * cNight * 3.5 + vLit.y * (1.5 + cNight * 7.0)); }
else if (cp == 6) { diffuseColor.rgb = vec3(0.85); cR = 0.5; }
else { diffuseColor.rgb = vec3(0.015); cR = 0.6; }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = cR;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = cM;')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= cCoat;\n#endif',
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cGlow;');
  };
  mat.customProgramCacheKey = () => 'outside-car';
  return mat;
}
