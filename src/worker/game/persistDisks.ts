// Game feature: loading a save's drives and contracts (docs/SAVE.md). Every export is a `Game` method (persist.ts re-exports them, see game.ts).

import { deviceSpec } from '../../features/board/sim';
import * as contractBook from '../../features/economy/sim/contracts';
import type { Game } from './game';
import type * as saveFormat from './save';

/**
 * Put the saved drives back: the media state (wear, bad groups), the ledger and the `used` bitmap are rebuilt from the records and a dataset's bytes are
 * regenerated from its seed. The OS drive's boot image and spool region were just recreated by `formatOs`, so its own `os` and `spool` records are skipped
 * (and its spool's written blocks, which the machine rebuilds). A record that no longer fits is dropped.
 */
export function restoreDisks(this: Game, list: readonly saveFormat.SavedDisk[]): void {
  for (const sd of list) {
    const dev = this.board.devices.find((d) => d.id === sd.deviceId);
    if (!dev || deviceSpec(dev).kind !== 'storage') {
      continue;
    }
    const disk = this.diskFor(dev);
    const isOs = this.os?.deviceId === dev.id;
    disk.restoreMedia(sd.media);
    if (sd.twin && disk.twin) {
      disk.twin.restoreMedia(sd.twin);
    }
    const files = isOs ? sd.files.filter((f) => f.kind !== 'os' && f.kind !== 'spool') : sd.files;
    disk.fs.restore(files, isOs ? [] : (sd.written ?? []));
    for (const f of disk.fs.list('dataset')) {
      if (f.seed !== undefined && !f.lost) {
        disk.fs.write(
          f.id,
          contractBook.datasetBytes(
            f.seed,
            f.extents.reduce((n, e) => n + e.len, 0),
          ),
        );
      }
    }
    if (sd.mount !== 'unformatted') {
      disk.mount = sd.mount;
    }
  }
}

/** The contracts block of the save, back into the game: offers, running contracts, the id counter and the offers' stream. */
export function restoreContracts(this: Game, c: NonNullable<saveFormat.SaveV5['contracts']>): void {
  this.nextContractId = c.nextId;
  this.contractRng.setState(c.rng);
  // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- a save is JSON data: structuredClone keeps what JSON drops, and JSON gives back the shape it was given
  this.contractOffers = JSON.parse(JSON.stringify(c.offers)) as contractBook.ContractOffer[];
  // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- a save is JSON data: structuredClone keeps what JSON drops, and JSON gives back the shape it was given
  this.contracts = JSON.parse(JSON.stringify(c.active)) as contractBook.Contract[];
  // A reload loses the drive queue: reads waiting for the drive are requested again.
  for (const k of this.contracts) {
    k.pending = [];
  }
}
