// The eye on the window (`view.ts`): whether it has moved, and whether it sees the window at all (`sight.ts`).
import { Matrix4 } from 'three';
import type * as threeTypes from 'three';
import { Sight } from './sight';
import type * as sightTypes from './sight';
import { nearly } from './windowbox';

/** The calls `sight` queries with. */
const queryGl = (renderer: threeTypes.WebGLRenderer): sightTypes.QueryGL =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- three renders on WebGL2 only, so its context has the query calls
  renderer.getContext() as sightTypes.QueryGL;

export class EyeWatch {
  /** Whether the eye sees the window; the eye (its whole view and the frame's size) at the last draw. */
  private readonly sight = new Sight();
  /** The canvas whose context loss `sight` hears, and that context. The handlers are fields so `dispose` can take them off the canvas: it outlives the view. */
  private canvas: HTMLCanvasElement | null = null;
  private gl: sightTypes.QueryGL | null = null;
  private readonly onLost = (): void => {
    this.sight.lose();
  };
  private readonly onRestored = (): void => {
    this.sight.restore();
  };
  private readonly eye = new Matrix4();
  private readonly eyeNow = new Matrix4();
  private eyeFrame = '';

  get hidden(): boolean {
    return this.sight.hidden;
  }

  begin(renderer: threeTypes.WebGLRenderer): void {
    this.sight.begin(queryGl(renderer));
  }

  end(renderer: threeTypes.WebGLRenderer): void {
    this.sight.end(queryGl(renderer));
  }

  /** The eye of this frame (`frame`: its size and samples). True when it or the frame has changed. */
  look(renderer: threeTypes.WebGLRenderer, camera: threeTypes.PerspectiveCamera, frame: string): boolean {
    this.eyeNow.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = frame !== this.eyeFrame || !nearly(this.eyeNow, this.eye);
    if (moved) {
      this.eye.copy(this.eyeNow);
      this.eyeFrame = frame;
    }
    if (this.canvas !== renderer.domElement) {
      // a lost context takes the query with it (see `Sight.lose`)
      this.unwatch();
      const el = renderer.domElement;
      this.canvas = el;
      this.gl = queryGl(renderer);
      el.addEventListener('webglcontextlost', this.onLost);
      el.addEventListener('webglcontextrestored', this.onRestored);
    }
    this.sight.frame(queryGl(renderer), moved);
    return moved;
  }

  /** Takes `sight`'s handlers off the canvas. A handler left there keeps the whole view alive (its city, its textures) for as long as the page lives. */
  private unwatch(): void {
    this.canvas?.removeEventListener('webglcontextlost', this.onLost);
    this.canvas?.removeEventListener('webglcontextrestored', this.onRestored);
    this.canvas = null;
  }

  dispose(): void {
    if (this.gl) {
      this.sight.dispose(this.gl);
    }
    this.gl = null;
    this.unwatch();
  }
}
