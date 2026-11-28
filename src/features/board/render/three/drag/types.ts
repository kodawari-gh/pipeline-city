// What a drag holds, and what its parts ask of the scene (drag3d.ts).
import type { Snapshot } from '@/worker/protocol';
import type { PlugHand } from '../plughand3d';

export type Dev = Snapshot['devices'][number];

export interface Part {
  invId: string;
  name: string;
  free: Set<string>;
  swap: Set<string>;
  why: string | null;
  dev?: undefined;
  cable?: undefined;
  key?: undefined;
}
export interface Lifted {
  dev: Dev;
  name: string;
  osDrive: boolean;
  invId?: undefined;
  cable?: undefined;
  key?: undefined;
}
/** A cable: held by the plug hand (`live`), or (with no rig) taken out at once and dropped on the machine to plug in. */
export interface Cord {
  cable: string;
  name: string;
  live: boolean;
  dev?: undefined;
  invId?: undefined;
  key?: undefined;
}
export interface Key {
  key: number;
  plugged: boolean;
  why: string | null;
  name: string;
  dev?: undefined;
  invId?: undefined;
  cable?: undefined;
}
export type Held = (Part | Lifted | Cord | Key) & { over: string | null };

export interface Point {
  cx: number;
  cy: number;
}
/** Where the gesture ended, and whether it was given up (Escape, a lost pointer or window). */
export type Release = Point & { cancelled: boolean };

export interface DragEnv {
  /** The id of the scene object under a client point (null: none). */
  idAt: (cx: number, cy: number, raw?: boolean) => string | null;
  /** Whether the client point is over the canvas. */
  inside: (cx: number, cy: number) => boolean;
  inMachine: (id: string) => boolean;
  hand: PlugHand | null;
  onPort: (cx: number, cy: number) => boolean;
  boxOf: (id: string) => { x: number; y: number; w: number; h: number } | null;
  toast: (text: string, cx: number, cy: number) => void;
}
