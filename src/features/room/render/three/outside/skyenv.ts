// The sky as the city's environment (`view.ts`): its small copy drawn into a cube, then filtered for the materials' sky light and reflections.
import { CubeCamera, HalfFloatType, PMREMGenerator, Scene, WebGLCubeRenderTarget } from 'three';
import type * as threeTypes from 'three';

export class SkyEnv {
  /** The sky's cube: also what the window shows another camera. */
  readonly cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType });
  private readonly cubeCam = new CubeCamera(0.5, 1000, this.cube);
  /** The sky alone, which the cube sees. */
  readonly scene = new Scene();
  /** (the sky's environment, filtered: made here and freed in `dispose`; a scene's own cube target would keep its filtered copy for good) */
  private pmrem: PMREMGenerator | null = null;
  private map: threeTypes.WebGLCubeRenderTarget | null = null;

  /**
   * The sky's filtered environment on the city's scene, as a draw keeps it (its first draw fills it with the sky). Three keys every lit program
   * by it (`envMapMode`, its size): programs started with none were made again, each at its first draw, and those links held the page for
   * 3 s (docs/render/load.md). The PMREM's own programs link here, before the batch: a wait for one program is a wait for all before it.
   */
  stand(r: threeTypes.WebGLRenderer, city: Scene): void {
    if (!this.map) {
      this.refilter(r, city);
    }
  }

  /** Draws the changed sky into the cube and filters it again. */
  update(r: threeTypes.WebGLRenderer, city: Scene): void {
    this.cubeCam.update(r, this.scene);
    this.refilter(r, city);
  }

  /** (the filtered copy reuses its target: `fromCubemap` fills `map` in place) */
  private refilter(r: threeTypes.WebGLRenderer, city: Scene): void {
    this.pmrem ??= new PMREMGenerator(r);
    this.map = this.pmrem.fromCubemap(this.cube.texture, this.map);
    city.environment = this.map.texture;
  }

  dispose(): void {
    this.map?.dispose();
    this.pmrem?.dispose();
    this.cube.dispose();
  }
}
