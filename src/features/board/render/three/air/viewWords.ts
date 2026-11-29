// The airflow lens's words (`view.ts`): the 2D model's tags (`airflowModel`), pinned to 3D points, and the thermal scale under the room's.
import type { Snapshot } from '@/worker/protocol';
import { AIR_SOURCES } from '@/features/room/render/desk/airsources';
import { airflowModel } from '@/features/room/render/desk/airflow';
import { fanMounts, radiatorSpan } from '@/features/room/render/desk/props/case';
import { CASE_FRONT } from '@/features/room/render/three/roomplan';
import { AMBIENT_C } from '../../../sim/specs';
import { CASE_GLASS, REAR_FAN, REAR_FAN_FITTED } from '../../layout/layout';
import { slotRects } from '../slots3d';
import type * as airtags from './airtags';

/** The 2D model of a snapshot's air. */
function modelOf(snap: Snapshot): ReturnType<typeof airflowModel> {
  const dev = snap.devices.find((d) => d.kind === 'radiator'),
    side = dev?.slot === 'rad-front' ? 'front' : 'top',
    span = dev ? radiatorSpan(side) : null;
  return airflowModel({
    s: snap,
    mounts: fanMounts(),
    radiator: span ? { side, ids: span.ids, rect: span.rect } : null,
    rearFitted: REAR_FAN_FITTED,
    rear: REAR_FAN,
    glass: CASE_GLASS,
    slots: slotRects(snap),
    sources: AIR_SOURCES,
  });
}

export class AirWords {
  /** The words as the model made them, and the whole degrees the scale tag shows (it is made again when they change). */
  private words: airtags.AirTag[] = [];
  private shownHi = Number.NaN;

  constructor(private readonly tags: airtags.AirTags3D) {}

  /** The words of a new snapshot: the 2D model's tags, pinned to the case's glass. `hi`: the scale's top; `t`: the lens's clock. */
  read(snap: Snapshot, hi: number, t: number): void {
    const z = CASE_FRONT - 150;
    this.words = modelOf(snap).tags.map((w) => {
      const tag: airtags.AirTag = {
        id: w.id,
        at: [w.at[0], -w.at[1], z],
        text: w.text,
        tone: w.tone,
        anchor: w.anchor,
      };
      if (w.tempC !== undefined) {
        tag.tempC = w.tempC;
      }
      return tag;
    });
    this.push(hi, t);
  }

  /** Make the words again if the scale's top shows another whole degree. */
  follow(hi: number, t: number): void {
    if (Math.round(hi) !== this.shownHi) {
      this.push(hi, t);
    }
  }

  /** The words and, under the room's, the thermal scale (its top is the hottest part's temperature, in whole degrees). */
  private push(hi: number, t: number): void {
    const room = this.words.find((w) => w.id === 'g.room') ?? this.words[0],
      top = Math.round(hi);
    this.shownHi = top;
    this.tags.set(
      room
        ? [
            ...this.words,
            {
              id: 'g.scale',
              at: room.at,
              text: '',
              tone: 'dim',
              anchor: room.anchor,
              scale: [AMBIENT_C, top],
              under: room.id,
            },
          ]
        : this.words,
      t,
    );
  }
}
