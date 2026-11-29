// The room in the window's glass (`view.ts`): when its picture is drawn (`mirror.ts`), and the quad's uniforms for it.
import { Vector3 } from 'three';
import type * as threeTypes from 'three';
import { GlassMirror } from './mirror';
import type * as quadTypes from './quad';
import type * as compileTypes from '@/core/render/three/compile';

/** With the eye still, that picture is drawn each this many frames: its LEDs and its screen a few frames late do not show in so faint a ghost. */
const MIRROR_EVERY = 4;

export interface GlassFrame {
  /** How much the room shows in the glass at this hour. */
  at: number;
  camera: threeTypes.PerspectiveCamera;
  /** The window's quad and its material. */
  mesh: threeTypes.Mesh;
  quad: quadTypes.QuadMaterial;
  fw: number;
  fh: number;
  moved: boolean;
}

export class RoomInGlass {
  private readonly mirror = new GlassMirror();
  /** Frames since the room's picture in the glass was drawn, and whether it shows. */
  private age = 0;
  private shown = false;

  /** The room in the glass (it does not see the window's own quad, whose back is to it); the eye still, only each few frames: it is a faint ghost. */
  draw(renderer: threeTypes.WebGLRenderer, room: threeTypes.Scene, frame: GlassFrame): void {
    const qu = frame.quad.uniforms;
    if (frame.at <= 0) {
      this.shown = false;
    } else if (frame.moved || !this.shown || ++this.age >= MIRROR_EVERY) {
      this.redraw(renderer, room, frame);
    }
    qu.mirrorK.value = this.shown ? frame.at : 0;
  }

  private redraw(
    renderer: threeTypes.WebGLRenderer,
    room: threeTypes.Scene,
    { camera, mesh, quad, fw, fh }: GlassFrame,
  ): void {
    const qu = quad.uniforms;
    this.age = 0;
    const n = qu.glassN.value.set(0, 0, 1).transformDirection(mesh.matrixWorld);
    // the window itself out of that picture: it samples the picture, and the glass does not mirror what lies past it
    mesh.visible = false;
    this.shown = this.mirror.draw(renderer, room, { camera, at: mesh.getWorldPosition(new Vector3()), n, fw, fh });
    mesh.visible = true;
    const { target, uvOf } = this.mirror;
    if (this.shown && target) {
      qu.tMirror.value = target.texture;
      qu.mirrorOf.value.copy(uvOf);
      qu.mirrorPx.value.set(1 / target.width, 1 / target.height);
    }
  }

  startPrograms(r: threeTypes.WebGLRenderer, room: threeTypes.Scene): compileTypes.Program[] {
    return this.mirror.startPrograms(r, room);
  }

  dispose(): void {
    this.mirror.dispose();
  }
}
