// The words on a USB key stick and its remove cue (`props.ts` draws the stick): the job's urgency, what an ingested key is doing, the labels
// fitted to the room by the dial, the tag under a finished key.
import { Container, Graphics, Text } from 'pixi.js';
import type { KeySnap } from '@/worker/game/game';
import { HEAD, label } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

export type Urgency = 'ok' | 'soon' | 'late';

export function urgencyOf(k: KeySnap): Urgency {
  if (k.late) {
    return 'late';
  }
  const span = Math.max(1, k.deadlineTick - k.arrivalTick);
  return k.age / span > 0.65 ? 'soon' : 'ok';
}

export function urgencyColor(T: Theme, u: Urgency): string {
  const colors: Record<Urgency, string> = { late: T.bad, soon: T.ld, ok: T.st };
  return colors[u];
}

/** What an OS-ingested key is doing, as a short label and a colour (null for keys in the tray or without an OS). */
export function stageInfo(T: Theme, k: KeySnap): { text: string; color: string } | null {
  const stages: Partial<Record<string, { text: string; color: string }>> = {
    ingesting: { text: 'INGESTING', color: T.mul },
    queued: { text: 'QUEUED', color: T.mute },
    running: { text: 'JOB RUNNING', color: T.alu },
    result: { text: 'DONE - PLUG AGAIN', color: T.st },
    flashing: { text: 'WRITING RESULT', color: T.ld },
    done: { text: 'RESULT SAVED', color: T.st },
  };
  return stages[k.stage ?? ''] ?? null;
}

/** Shorten with an ellipsis only when the text would overflow `w` world units at font size `size`. */
function fit(str: string, { size, w, em = 0.62 }: { size: number; w: number; em?: number }): string {
  const n = Math.max(3, Math.floor(w / (size * em)));
  return str.length <= n ? str : `${str.slice(0, n - 1)}…`;
}

/** Where the stick's words go (from `x`, `w` wide: the room by the dial) and which stick they are on. */
export interface LabelRoom {
  x: number;
  w: number;
  /** The machine halted before this key was in the port. */
  notRead: boolean;
}

/** The compact stick's words: the job's label, and what it is doing, DONE, NOT READ or its template. */
export function compactLabels(T: Theme, k: KeySnap, { x, w, notRead }: LabelRoom): Container[] {
  const fs = Math.max(40, Math.min(96, w / (k.label.length * 0.6))); // the job label is as big as the room by the dial allows
  const head = label(fit(k.label, { size: fs, w, em: 0.6 }), x, -48 + (96 - fs) * 0.2, fs, T.ink, { head: true });
  const stg = stageInfo(T, k);
  if (stg) {
    return [head, label(fit(stg.text, { size: 50, w }), x, 44, 50, stg.color, { weight: '700' })];
  }
  if (k.done) {
    return [head, label('DONE', x, 40, 56, T.st, { weight: '700' })];
  }
  if (notRead) {
    return [head, label('NOT READ', x, 40, 56, T.mute, { weight: '700' })]; // in the port of a halted machine: never read
  }
  return [head, label(fit(k.template, { size: 46, w }), x, 42, 46, T.mute)];
}

/** The tray stick's words: the job's label, and what it is doing, DONE with its result, or its template. */
export function trayLabels(T: Theme, k: KeySnap, { x, w }: LabelRoom): Container[] {
  const fs = Math.max(54, Math.min(88, w / (k.label.length * 0.6)));
  const head = label(fit(k.label, { size: fs, w, em: 0.6 }), x, -62 + (88 - fs) * 0.3, fs, T.ink, { head: true });
  const stg = stageInfo(T, k);
  if (stg) {
    return [head, label(fit(stg.text, { size: 60, w }), x, 30, 60, stg.color, { weight: '700' })];
  }
  if (k.done) {
    const result = k.result === '' ? k.template : k.result;
    return [
      head,
      label('DONE', x, 4, 56, T.st, { weight: '700' }),
      label(fit(result, { size: 44, w }), x, 62, 44, T.mute),
    ];
  }
  return [head, label(fit(k.template, { size: 56, w }), x, 30, 56, T.mute)];
}

/** The remove cue: a glow around the stick and a `TAKE ME` / `REMOVE` tag under it. Lives in the key's node, outside its baked `vec`. */
export interface KeyCue {
  glow: Graphics;
  tag: Container;
  pill: Graphics;
}

/** The compact stick's outline (centred on the key) and the tag under its body (the body spans x -375..185). */
const CUE_TAG = { x: -95, y: 265, w: 800, h: 230 };

/** The cue of a finished key, its tag saying `words`. */
export function keyCue(T: Theme, words: string): KeyCue {
  const glow = new Graphics(),
    pill = new Graphics(),
    tag = new Container();
  const text = new Text({
    text: words,
    style: { fontFamily: HEAD, fontSize: 160, fontWeight: '700', fill: T.st },
    resolution: 2,
  });
  text.anchor.set(0.5, 0.5);
  tag.addChild(pill, text);
  tag.position.set(CUE_TAG.x, CUE_TAG.y);
  return { glow, tag, pill };
}
