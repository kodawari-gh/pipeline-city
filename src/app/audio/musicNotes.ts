// Music event notes (ticket #65): the in-key one-shot that answers each game event, on top of its cue.
// Pure TS (no Web Audio): the director owns the rules and the voice cap, and the engine is the sink (`engine.ts`).
// Rules: music-spec.json `events`, `notes`, `registers`, `voices`, `ducking.music_events_as`. Gains: MIX.music.cueGainDb.
import { MIX } from './mixTokens';
import type { GameEvent } from '../../worker/game/types';
import { must } from '../../core/sim/must';

export type Family = 'pluck' | 'glint' | 'low';
export type Register = 'build' | 'flow' | 'glint' | 'failure';
type DuckClass = 'standard' | 'key' | 'failure' | 'milestone';

/** One note of an event: a scale degree (0 = root, 7 = octave) in a register, `beat` beats after the event. */
export interface NoteStep {
  family: Family;
  reg: Register;
  degree: number;
  beat: number;
  /** Added to the family's cue gain (ecc: -4 dB). */
  gainDb?: number;
}
export interface NoteSpec {
  duck: DuckClass;
  steps: NoteStep[];
}

/** The most note voices at once. A ninth steals the oldest (music-spec.json `voices.cue_max`, the music bus's cap in MIX.voices). */
const NOTE_VOICE_MAX = MIX.voices.music;

/** A note's length in seconds, for the voice cap (music-spec.json `notes`). */
export const NOTE_DUR_S: Readonly<Record<Family, number>> = { pluck: 1.2, glint: 0.6, low: 1.8 };

/** The echo send of the note bus (music-spec.json `mix`, the cue echo). The first hit is dry. */
export const NOTE_ECHO = { delayBeats: 0.75, levelDb: -12, feedback: 0.3 } as const;

/** Each register in MIDI (music-spec.json `registers`, inclusive). Every note file lies in its family's range. */
const REGISTER: Readonly<Record<Register, readonly [number, number]>> = {
  build: [60, 72],
  flow: [72, 84],
  glint: [76, 96],
  failure: [36, 48],
};

/** Lydian intervals in semitones, one per scale step (the key's scale: F Lydian at level 1). */
const LYDIAN = [0, 2, 4, 6, 7, 9, 11] as const;

const mod = (n: number, m: number): number => ((n % m) + m) % m;
const PC_NAME = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'] as const;

/**
 * The MIDI note of a scale degree in a register, in the key of pitch class `keyPc`. The root is the first one in the register;
 * a degree that falls outside it moves by octaves to the register's nearest tone.
 */
export function noteMidi(keyPc: number, reg: Register, degree: number): number {
  const [lo, hi] = REGISTER[reg];
  let m = lo + mod(keyPc - lo, 12) + 12 * Math.floor(degree / 7) + must(LYDIAN[mod(degree, 7)], 'scale step');
  while (m > hi) {
    m -= 12;
  }
  while (m < lo) {
    m += 12;
  }
  return m;
}

/** A MIDI note as the file token (`Cs4`: MIDI 60 = C4). */
const noteToken = (midi: number): string => `${PC_NAME[mod(midi, 12)]}${Math.floor(midi / 12) - 1}`;

/** The sound file id of one note (`music_note_glint_F5`). The engine loads `music/notes/<id>.ogg`. */
export const noteId = (family: Family, midi: number): string => `music_note_${family}_${noteToken(midi)}`;

/** The gain (dB) of a note: its family's cue gain (MIX.music.cueGainDb) plus the step's own offset. */
export const noteGainDb = (s: NoteStep): number => MIX.music.cueGainDb[s.family] + (s.gainDb ?? 0);

const step = (at: { family: Family; reg: Register }, degree: number, beat = 0): NoteStep => ({
  ...at,
  degree,
  beat,
});
const BUILD = { family: 'pluck', reg: 'build' } as const;
const FLOW = { family: 'pluck', reg: 'flow' } as const;
const GLINT = { family: 'glint', reg: 'glint' } as const;
const LOW = { family: 'low', reg: 'failure' } as const;
/** A half-beat fall or rise: the spacing of the falling and rising pairs. */
const HALF = 0.5;
/** A third of a beat: the spacing of the power chord and the payout fan. */
const THIRD = 1 / 3;
/** The payout fan's chord tones (music-spec.json `events.payout.fan_degrees`). */
const FAN = [0, 2, 4, 6, 7, 9] as const;

const standard = (...steps: NoteStep[]): NoteSpec => ({ duck: 'standard', steps });
/** The uninstall (and sell) figure: 4 falls to 0. */
const uninstall = (): NoteSpec => standard(step(BUILD, 4), step(BUILD, 0, HALF));

function installNote(t: string): NoteSpec | null {
  if (/will be swapped in|queued installs? cancelled|queued swap was dropped/u.test(t)) {
    return null;
  }
  if (/removed|came off/u.test(t)) {
    return uninstall();
  }
  return /installed|placed next to|formatted/u.test(t) ? standard(step(BUILD, 0)) : null;
}

/** A disconnect (or an unplug) falls 4 -> 0 over a low root; a connect rises 0 -> 4 (`disconnected` before `connected`). */
function cableNote(t: string): NoteSpec | null {
  if (/came unplugged|disconnected/u.test(t)) {
    return standard(step(BUILD, 4), step(BUILD, 0, HALF), step(LOW, 0));
  }
  return t.includes('connected') ? standard(step(BUILD, 0), step(BUILD, 4, HALF)) : null;
}

/** Glint fan: 3 + min(3, floor(log10 amount)) notes, one third of a beat apart; a late payout plays 2. */
function payoutNote(t: string): NoteSpec {
  const m = /\$(?<amount>\d+)/u.exec(t);
  const amount = m ? Number(m[1]) : 0;
  const mag = amount >= 1 ? Math.floor(Math.log10(amount)) : 0;
  const count = t.endsWith('(late)') ? 2 : 3 + Math.min(3, mag);
  return { duck: 'key', steps: FAN.slice(0, count).map((d, i) => step(GLINT, d, i * THIRD)) };
}

/** The note rule of each log kind that has one. */
const NOTE_RULES: Readonly<Partial<Record<GameEvent['kind'], (text: string) => NoteSpec | null>>> = {
  install: installNote,
  cable: cableNote,
  power: (t) =>
    /powered on|reconnected/u.test(t) ? standard(...[0, 4, 7].map((d, i) => step(BUILD, d, i * THIRD))) : null,
  key: () => ({ duck: 'key', steps: [step(FLOW, 2)] }),
  job: () => ({ duck: 'key', steps: [step(FLOW, 0)] }),
  payout: payoutNote,
  drop: () => ({ duck: 'failure', steps: [step(LOW, 4), step(GLINT, 3)] }),
  expire: () => ({ duck: 'failure', steps: [step(LOW, 2), step(LOW, 0, HALF)] }),
  ecc: () => standard({ ...step(GLINT, 3), gainDb: -4 }),
  // The spec names the flow register here, but a rise 4 -> 7 fits only the glint register (flow folds it down).
  net: (t) => (t.includes('link up') ? standard(step(GLINT, 4), step(GLINT, 7)) : null),
  bill: (t) => (t.startsWith('paid') ? standard(step(GLINT, 4), step(GLINT, 0)) : null),
  contract: (t) =>
    t.includes('accepted')
      ? standard(step(FLOW, 4), step(FLOW, 8, HALF))
      : standard(step(FLOW, 8), step(FLOW, 4, HALF)),
  // A sale is the uninstall figure (music-spec.json `events.install`, "uninstall / sell").
  purchase: (t) => (t.startsWith('sold') ? uninstall() : null),
};

/** The note of one log note, or null (no note: the level is the key logic's, and the rest the spec leaves silent). Rules match `logRules` order. */
export function noteSpecFor(e: Pick<GameEvent, 'kind' | 'text'>): NoteSpec | null {
  return NOTE_RULES[e.kind]?.(e.text) ?? null;
}

/** Voices that play now, by admit order. `admit` ends the ones past their length and steals the oldest when the cap is full. */
export function createNoteVoices(max = NOTE_VOICE_MAX): {
  admit: (now: number, start: number, dur: number) => { token: number; stolen: number[] };
} {
  let live: { token: number; end: number }[] = [];
  let next = 1;
  return {
    /** A note from `start` (seconds) for `dur` seconds, at clock time `now`. Returns its token and the tokens to stop, oldest first. */
    admit(now: number, start: number, dur: number): { token: number; stolen: number[] } {
      live = live.filter((v) => v.end > now);
      const stolen: number[] = [];
      while (live.length >= max) {
        stolen.push(must(live.shift(), 'live voice').token);
      }
      const token = next++;
      live.push({ token, end: start + dur });
      return { token, stolen };
    },
  };
}

/** What the director asks of the sound: one note (its id, its start in seconds, its gain and its duck class) and a stop for a stolen note. */
export interface NoteOpts {
  token: number;
  delayS: number;
  gainDb: number;
  duckClass: DuckClass;
}
export interface MusicNoteSink {
  playNote: (id: string, opts: NoteOpts) => void;
  stopNote: (token: number) => void;
}
