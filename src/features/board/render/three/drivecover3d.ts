// The cover a SATA drive (drive3d.ts) takes off as the camera comes in.
import type { Group } from 'three';
import { smooth } from '@/core/render/lod/lod';
import { fadeTree, ownMaterials } from '@/core/render/three/artlod';
import { COVER_BAND } from './chipdie3d';
import type * as driveinner3dTypes from './driveinner3d';

/**
 * Fade the `lid` of a drive over `COVER_BAND` as the camera comes in and show `inside` under it; the inside is hidden while the lid is whole. A drive is far larger than the view
 * up close, so it asks for its zoom at several places `at` (the drive's own frame) and the lid goes at the highest.
 */
export function coverAway(
  g: Group,
  { lid, inside }: { lid: Group; inside: Group },
  {
    host,
    at,
  }: {
    host: driveinner3dTypes.DriveHost;
    at: readonly Parameters<driveinner3dTypes.DriveHost['reveal']>[0][];
  },
): void {
  ownMaterials(lid);
  g.add(inside, lid);
  inside.visible = false;
  const seen = at.map(() => 0);
  for (const [i, p] of at.entries()) {
    host.reveal(p, (zoom) => {
      seen[i] = zoom;
      const f = smooth(COVER_BAND[0], COVER_BAND[1], Math.max(...seen));
      fadeTree(lid, 1 - f);
      inside.visible = f > 0.01;
    });
  }
}
