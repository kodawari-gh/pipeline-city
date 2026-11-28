// What case3d.ts builds: the model of a case.
import type * as threeTypes from 'three';
import type * as fans3dTypes from '../fans3d';
import type * as casedetail3dTypes from '../casedetail3d';

export interface CaseModel {
  /** The body, the feet and the front, tagged `case`: always shown. */
  root: threeTypes.Group;
  /** The outer side panel with its window, glass, trim and lights (never a hit target but through `hit`). */
  side: threeTypes.Group;
  /** The panel's pivot on its front edge (x `px`, depth `FRONT`): the opening moves and turns it. */
  door: threeTypes.Group;
  px: number;
  /** The unseen plate over the shut side that a click opens the case by (`case.side`). */
  hit: threeTypes.Mesh;
  /** The Mini's thumbscrews in its panel's rear flange (they turn out before it opens). */
  screws: threeTypes.Object3D[];
  glass: threeTypes.Mesh | null;
  /** The power button (`power`) and the lights on the case: on, error, drive activity. */
  power: threeTypes.Group;
  leds: casedetail3dTypes.Controls['leds'];
  /** The lights that follow the fans (a `Spin` with nothing to turn). */
  spins: fans3dTypes.Spin[];
  /** The accent strip on the front rim: the live frame colours it by the machine's state (`stripModeOf`). */
  strip: threeTypes.MeshStandardMaterial;
  /** Whether the inside has RGB (the case fans' rings, the light strips, the coloured fill). */
  rgb: boolean;
  /** The case's accent colour: its lit trim, and the RGB's one colour. */
  accent: number;
  /** The inside's tone (the tray) and the shroud's (its print's ink). */
  inner: number;
  shroud: { body: number; ink: string };
  /** The kind's rivets and screws, for what goes in the case (the basement). */
  rivet: threeTypes.Material;
  screw: threeTypes.Material;
}
