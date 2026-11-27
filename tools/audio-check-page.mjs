// What `tools/audio-check.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.
// The four `record*` functions and `tapOutput` run before the game's scripts, in this order (`recordDecodes` makes the record the others fill).

/** Makes the record and records every decode: its URL, length and rate. */
export function recordDecodes() {
  /** @type {AudioRecord} */
  const A = { contexts: [], starts: [], decodes: [], peak: 0, blocks: 0 };
  globalThis.__audio = A;
  globalThis.__audioProbe = {}; // read by engine.ts (its voice and stem counts); absent in a normal game
  /** @type {WeakMap<ArrayBuffer, string>} */
  const urls = new WeakMap();
  // oxlint-disable-next-line typescript/unbound-method -- each call gives its own response as `this`
  const { arrayBuffer } = Response.prototype;
  /** @this {Response} */
  Response.prototype.arrayBuffer = async function () {
    const u = this.url;
    const b = await arrayBuffer.call(this);
    urls.set(b, u);
    return b;
  };
  // oxlint-disable-next-line typescript/unbound-method -- each call gives its own context as `this`
  const { decodeAudioData } = BaseAudioContext.prototype;
  /**
   * @this {BaseAudioContext}
   * @param {ArrayBuffer} data
   * @param {[DecodeSuccessCallback?, DecodeErrorCallback?]} rest
   */
  BaseAudioContext.prototype.decodeAudioData = async function (data, ...rest) {
    const u = urls.get(data) ?? '?';
    const buf = await decodeAudioData.call(this, data, ...rest);
    A.decodes.push({ url: u, length: buf.length, rate: buf.sampleRate });
    return buf;
  };
}

/** Records every AudioContext. */
export function recordContexts() {
  const A = globalThis.__audio;
  const AC = globalThis.AudioContext;
  globalThis.AudioContext = class extends AC {
    /** @param {AudioContextOptions} [o] */
    constructor(o) {
      super(o);
      A.contexts.push(this);
    }
  };
}

/** The output tap: a script processor on the node that feeds the destination (the engine's fade), muted on its own way out. */
export function tapOutput() {
  const A = globalThis.__audio;
  const taps = new WeakSet();
  // oxlint-disable-next-line typescript/unbound-method -- each call gives its own node as `this`
  const { connect } = AudioNode.prototype;
  /**
   * @this {AudioNode}
   * @param {AudioNode} to
   * @param {number[]} rest
   */
  AudioNode.prototype.connect = function (to, ...rest) {
    connect.call(this, to, ...rest);
    if (to instanceof AudioDestinationNode && !taps.has(this)) {
      taps.add(this);
      const ctx = this.context;
      /* oxlint-disable typescript/no-deprecated -- a script processor sees each block from this page function; a worklet needs a module file */
      const sp = ctx.createScriptProcessor(1024, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      connect.call(this, sp);
      connect.call(sp, mute);
      connect.call(mute, to);
      sp.onaudioprocess = (e) => {
        let m = A.peak;
        for (const sample of e.inputBuffer.getChannelData(0)) {
          const a = Math.abs(sample);
          if (a > m) {
            m = a;
          }
        }
        A.peak = m;
        A.blocks++;
      };
      /* oxlint-enable typescript/no-deprecated */
    }
    // what `connect` itself returns: the node it connects to, nothing for a parameter
    return to instanceof AudioNode ? to : undefined;
  };
}

/** Records every source start: its time and the length of its buffer (0 without one). */
export function recordStarts() {
  const A = globalThis.__audio;
  const names = /** @type {const} */ ([
    'AudioScheduledSourceNode',
    'AudioBufferSourceNode',
    'OscillatorNode',
    'ConstantSourceNode',
  ]);
  for (const n of names) {
    const P = globalThis[n]?.prototype;
    if (P === undefined || !Object.hasOwn(P, 'start')) {
      continue;
    }
    // oxlint-disable-next-line typescript/unbound-method -- each call gives its own source as `this`
    const { start } = P;
    /**
     * @this {AudioScheduledSourceNode}
     * @param {number[]} a
     */
    P.start = function (...a) {
      const length = this instanceof AudioBufferSourceNode ? (this.buffer?.length ?? 0) : 0;
      A.starts.push({ at: performance.now(), buffer: length });
      start.apply(this, a);
    };
  }
}

export function decodeCount() {
  return globalThis.__audio.decodes.length;
}

export function decodesSeen() {
  return globalThis.__audio.decodes;
}

/** True once a music stem was decoded. */
export function stemDecoded() {
  return globalThis.__audio.decodes.some((d) => d.url.includes('/music/stems/'));
}

export function contextRunning() {
  return globalThis.__audio.contexts[0]?.state === 'running';
}

/** The first context's state ('none' without one) and the counts of contexts and source starts. */
export function heard() {
  const A = globalThis.__audio;
  return { state: A.contexts[0]?.state ?? 'none', contexts: A.contexts.length, starts: A.starts.length };
}

/** The stem keys that the engine's probe reports. */
export function stemKeys() {
  const probe = globalThis.__audioProbe;
  if (probe.stemKeys === undefined) {
    throw new TypeError('window.__audioProbe.stemKeys is not a function');
  }
  return probe.stemKeys();
}

/** Starts the output tap's peak and block counts again. */
export function resetTap() {
  globalThis.__audio.peak = 0;
  globalThis.__audio.blocks = 0;
}

/**
 * Clicks the cue board's buttons with these ids in bursts, 15 ms apart, for 8 s. `max` is the most voices at once.
 * @param {string[]} ids
 * @returns {Promise<{ missing: true } | { missing: false, calls: number, max: number, starts: number, peak: number, blocks: number }>}
 */
export async function spamCues(ids) {
  const A = globalThis.__audio,
    probe = globalThis.__audioProbe;
  const buttons = [...document.querySelectorAll('#cue-board button')].filter((b) => b instanceof HTMLElement);
  const found = ids.map((id) => buttons.find((b) => b.textContent === id));
  const bs = found.filter((b) => b !== undefined);
  if (bs.length !== found.length) {
    return { missing: true };
  }
  const starts0 = A.starts.length,
    t0 = performance.now();
  let max = 0,
    calls = 0;
  while (performance.now() - t0 < 8000) {
    for (const b of bs) {
      b.click();
      calls++;
      if (probe.voices === undefined) {
        throw new TypeError('probe.voices is not a function');
      }
      max = Math.max(max, probe.voices());
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 15);
    });
  }
  return { missing: false, calls, max, starts: A.starts.length - starts0, peak: A.peak, blocks: A.blocks };
}
