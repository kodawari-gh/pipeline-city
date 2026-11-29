// A drive in the showcase (showcase.ts): an M.2 stick in board space, stood up; a SATA drive lies flat as it lies on its tray, its label up.
import { Group, Object3D } from 'three';
import type { Theme } from '@/core/render/theme';
import type * as specsTypes from '@/features/board/sim/specs';
import { driveBody, driveKindOf } from '@/features/storage/render/drives';
import { sataDriveModel } from '../drive3d';
import { nvmeLook, nvmeStick } from '../nvme3d';
import { centred, marker, upright, withArt, withLayout } from './stand';

export function driveShowcase(spec: specsTypes.StorageSpec, T: Theme): Object3D {
  const kind = driveKindOf(spec.visual);
  if (kind !== 'ssd-nvme') {
    // (its cover fades as the camera comes in: the inside shows, `driveinner3d.ts`; a marker at each place of the drive's own frame carries the zoom)
    return centred(
      withArt((art) => {
        const root = new Group(),
          label = { name: spec.name, capacityBytes: spec.capacityBytes };
        const drive = sataDriveModel(kind === 'hdd', label, {
          art,
          T,
          reveal: (p, apply) => {
            const o = new Object3D();
            o.position.set(p[0], p[1], p[2]);
            root.add(o);
            art.reveal(o, apply);
          },
        });
        root.add(drive.root);
        return root;
      }),
    );
  }
  return upright(
    withLayout(() =>
      withArt((art) => {
        const g = new Group();
        nvmeStick(g, driveBody(kind, 'm20'), {
          ...nvmeLook(spec),
          dies: {
            art,
            T,
            reveal: (r, z, apply) => {
              art.reveal(marker(g, r, z), apply);
            },
          },
        });
        return g;
      }),
    ),
  );
}
