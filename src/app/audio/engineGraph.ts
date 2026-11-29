// The audio graph of the engine (engine.ts): the context, the buses, the hidden-tab fade, the ducks and the note bus.
import type * as tokens from './mixTokens';
import type * as voicePool from './voices';
import { audioMix } from './mix';
import * as volume from './volume';
import * as musicTrack from './music';
import * as musicNotes from './musicNotes';

export interface Graph {
  ctx: AudioContext;
  bus: Record<tokens.BusId, GainNode>;
  /** The hidden-tab fade (between master and the output). The mix never touches it. */
  fade: GainNode;
  /** Queued cues: the voices that start later, with their start time (ctx seconds). Dropped when the tab hides. */
  queued: Map<voicePool.VoiceRec, number>;
  /** Music and ambience dip through these (ducking never fights the sliders). */
  duckNodes: GainNode[];
  musicDuck: GainNode;
  ambDuck: GainNode;
  /** The music notes' bus (ticket #65): not behind the music duck. */
  noteBus: GainNode;
}

/** The engine's live state: the graph (null until the first gesture) and the hidden tab (set by `setHidden`). */
interface Live {
  graph: Graph | null;
  hidden: boolean;
}
export const live: Live = { graph: null, hidden: false };

/** The buses, in the token order. */
const BUS_IDS: readonly tokens.BusId[] = ['master', 'music', 'sfx', 'ui', 'ambience'];

/** Set each bus to its default dB times the player's mix (busGains). A live change ramps (no clicks); a new graph sets it at once. */
function applyBuses(g: Graph, m: volume.Volumes, ramp: boolean): void {
  const gains = volume.busGains(m);
  const t = g.ctx.currentTime;
  for (const id of BUS_IDS) {
    const target = gains[id];
    if (ramp) {
      g.bus[id].gain.setTargetAtTime(target, t, 0.02);
    } else {
      g.bus[id].gain.value = target;
    }
  }
}

/** The player's mix changed: the buses follow. Before the context opens, `buildGraph` reads the mix. */
export function applyMix(m: volume.Volumes): void {
  if (live.graph) {
    applyBuses(live.graph, m, true);
  }
}

/** Ramp the hidden-tab fade to `target` over `ms`, from its value now. */
export function fadeTo(g: Graph, target: number, ms: number): void {
  const p = g.fade.gain;
  const t = g.ctx.currentTime;
  p.cancelScheduledValues(t);
  p.setValueAtTime(p.value, t);
  p.linearRampToValueAtTime(target, t + ms / 1000);
}

/** Run `fn` when the source ends. */
export function whenEnded(src: AudioBufferSourceNode, fn: () => void): void {
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- a source has one end handler, and the test doubles model `onended`
  src.onended = fn;
}

// Music notes (ticket #65): one-shot notes (`music_note_<family>_<NOTE>`), chromatic and never rate-shifted. Each goes through the
// note bus: dry to the music bus, and through the echo send (NOTE_ECHO: 0.75 beat delay, -12 dB, feedback 0.3).

/** The note bus of a graph: dry into the music bus, and an echo send with its feedback. The music duck does not reach it. */
function openNoteBus(ctx: AudioContext, music: GainNode): GainNode {
  const notes = ctx.createGain();
  notes.connect(music);
  const send = ctx.createGain();
  send.gain.value = volume.dB(musicNotes.NOTE_ECHO.levelDb);
  const delay = ctx.createDelay(2);
  delay.delayTime.value = musicNotes.NOTE_ECHO.delayBeats * musicTrack.BEAT_S;
  const feedback = ctx.createGain();
  feedback.gain.value = musicNotes.NOTE_ECHO.feedback;
  notes.connect(send).connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(music);
  return notes;
}

/**
 * A new graph, or null without Web Audio. A context opened while hidden starts silent. `wireAmbience` connects the loops to the
 * ambience duck before the note bus opens.
 */
export function buildGraph(wireAmbience: (ctx: AudioContext, ambDuck: GainNode) => void): Graph | null {
  if (typeof AudioContext === 'undefined') {
    return null;
  }
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const fade = ctx.createGain();
  fade.gain.value = live.hidden ? 0 : 1;
  fade.connect(ctx.destination);
  const master = ctx.createGain();
  master.connect(fade);
  const sub = (): GainNode => {
    const n = ctx.createGain();
    n.connect(master);
    return n;
  };
  const bus: Record<tokens.BusId, GainNode> = { master, music: sub(), sfx: sub(), ui: sub(), ambience: sub() };
  const md = ctx.createGain();
  md.connect(bus.music);
  const ambDuck = ctx.createGain();
  ambDuck.connect(bus.ambience);
  wireAmbience(ctx, ambDuck);
  const g: Graph = {
    ctx,
    bus,
    fade,
    queued: new Map(),
    duckNodes: [md, ambDuck],
    musicDuck: md,
    ambDuck,
    noteBus: openNoteBus(ctx, bus.music),
  };
  applyBuses(g, audioMix.peek(), false);
  return g;
}
