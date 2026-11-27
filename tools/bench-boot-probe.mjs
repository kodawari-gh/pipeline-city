// What `tools/bench-boot.mjs` runs inside the page. The probe runs before the page's own scripts: it is the clock for each event of
// the table. Times are ms of `performance.now()`, which starts with the page. It reads the boot screen's stage (src/app/boot.ts), the
// classes of `#boot`, the browser's long tasks and paints, and the WebGL calls that link a program.
// `probeScript` sends the probe's functions as one script, so they use each other and page globals only. Playwright sends each other
// exported function's source alone.

/** @typedef {[PerformanceObserver, (e: PerformanceEntry) => void][]} Watchers */

/** @param {number} x */
function tenth(x) {
  return Math.round(x * 10) / 10;
}

/**
 * Keeps the first time of a mark.
 * @param {BootProbe} boot
 * @param {keyof BootProbe['marks']} name
 */
function mark(boot, name, at = tenth(performance.now())) {
  boot.marks[name] ??= at;
}

/**
 * `bootStage` says the stage with one `textContent` write on `.boot-stage`: catch it there, when it happens (a watcher of the DOM
 * reports it when the task that wrote it ends).
 * @param {BootProbe} boot
 */
function watchStages(boot) {
  const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  Object.defineProperty(Node.prototype, 'textContent', {
    ...text,
    /**
     * @this {Node}
     * @param {unknown} v
     */
    // oxlint-disable-next-line accessor-pairs -- the spread keeps the page's own getter: only the setter is watched
    set(v) {
      if (this instanceof Element && this.classList.contains('boot-stage')) {
        boot.stages.push([tenth(performance.now()), String(v)]);
      }
      text?.set?.call(this, v);
    },
  });
}

/**
 * Watches one kind of performance entry from the start of the page; `seen` keeps the watcher for `collect`.
 * @param {Watchers} seen
 * @param {string} type
 * @param {(e: PerformanceEntry) => void} each
 */
function watch(seen, type, each) {
  try {
    const watcher = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        each(e);
      }
    });
    watcher.observe({ type, buffered: true });
    seen.push([watcher, each]);
  } catch {
    // an old browser: the table shows -
  }
}

/** @param {BootProbe} boot */
function watchBootScreen(boot) {
  const look = () => {
    const screen = document.querySelector('#boot');
    if (screen?.classList.contains('menu') === true) {
      mark(boot, 'bootMenu');
    }
    if (screen?.classList.contains('fail') === true) {
      mark(boot, 'bootFail');
    }
    if (screen?.classList.contains('done') === true) {
      mark(boot, 'bootDone');
    }
    if (document.querySelector('nav.mainmenu') !== null) {
      mark(boot, 'menuMounted');
    }
  };
  new MutationObserver(look).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class'],
  });
}

/**
 * Notes each `linkProgram` of a context type, and each driver call that waited.
 * @param {WebGLRenderingContextBase} proto
 * @param {BootProbe} boot
 * @param {number} slowMs
 */
function watchLinks(proto, boot, slowMs) {
  /** @type {WeakMap<WebGLShader, string>} */
  const sources = new WeakMap();
  /** @type {WeakMap<WebGLProgram, WebGLShader[]>} */
  const shaders = new WeakMap();
  // oxlint-disable-next-line typescript/unbound-method -- each one is called with `call` on its own context below
  const { shaderSource: setSource, attachShader: attach, linkProgram: link, getProgramInfoLog: readLog } = proto;
  proto.shaderSource = function shaderSource(shader, source) {
    sources.set(shader, source);
    setSource.call(this, shader, source);
  };
  proto.attachShader = function attachShader(program, shader) {
    shaders.set(program, [...(shaders.get(program) ?? []), shader]);
    attach.call(this, program, shader);
  };
  // (the fragment shader holds the program's defines: Three writes them at the head of both; the other is read at the end of the run,
  // not here)
  proto.linkProgram = function linkProgram(program) {
    const texts = (shaders.get(program) ?? []).map((s) => sources.get(s) ?? '');
    boot.sources.push([tenth(performance.now()), texts.find((s) => /pc_fragColor|gl_FragColor/u.test(s)) ?? '']);
    link.call(this, program);
  };
  // with parallel compile a call that waits is the program not done yet
  proto.getProgramInfoLog = function getProgramInfoLog(program) {
    const t = performance.now(),
      log = readLog.call(this, program),
      d = performance.now() - t;
    if (d > slowMs) {
      boot.slow.push([tenth(t), tenth(d)]);
    }
    return log;
  };
}

/**
 * A program as the table lists it: its link time, its name, and the defines that tell two programs apart.
 * @param {[number, string]} link the time and the fragment source
 * @returns {[number, string, string]}
 */
function linkOf([at, frag]) {
  const keep =
    /^(?:TONE_MAPPING|USE_SHADOWMAP|SHADOWMAP_TYPE_\w+|NUM_\w+_LIGHTS|USE_ENVMAP|USE_MAP|USE_ALPHAMAP|USE_LIGHTMAP|USE_AOMAP|USE_NORMALMAP|USE_ROUGHNESSMAP|USE_METALNESSMAP|USE_EMISSIVEMAP|USE_INSTANCING|USE_COLOR|USE_BATCHING|USE_SKINNING|USE_TRANSMISSION|USE_CLEARCOAT|USE_SHEEN|USE_FOG|USE_ALPHATEST|OPAQUE|DOUBLE_SIDED|FLIP_SIDED|DEPTH_PACKING|DITHERING)$/u;
  const type = /^#define SHADER_TYPE (?<type>\S+)/mu.exec(frag)?.groups?.['type'] ?? '',
    name = /^#define SHADER_NAME (?<name>\S+)/mu.exec(frag)?.groups?.['name'] ?? '';
  const defs = [...frag.matchAll(/^#define (?<key>\w+)(?: (?<value>\S+))?/gmu)].flatMap(({ groups }) => {
    const key = groups?.['key'] ?? '',
      value = groups?.['value'] ?? '';
    if (!keep.test(key)) {
      return [];
    }
    return [value === '' ? key : `${key}=${value}`];
  });
  const typed = type === '' ? '?' : type;
  return [at, name !== '' && name !== type ? `${type} ${name}`.trim() : typed, defs.join(' ')];
}

/**
 * What the run saw, as tools/bench-boot-report.mjs reads it.
 * @param {BootProbe} boot
 * @param {Watchers} seen
 */
function collect(boot, seen) {
  for (const [watcher, each] of seen) {
    for (const e of watcher.takeRecords()) {
      each(e);
    }
  }
  const links = boot.sources.map((link) => linkOf(link));
  return { marks: boot.marks, stages: boot.stages, long: boot.long, slow: boot.slow, links };
}

/** @param {number} slowMs a `getProgramInfoLog` call slower than this waited */
function probe(slowMs) {
  /** @type {BootProbe} */
  const boot = { marks: {}, stages: [], long: [], slow: [], sources: [] };
  globalThis.__boot = boot;
  watchStages(boot);
  /** @type {Watchers} */
  const seen = [];
  watch(seen, 'paint', (e) => {
    if (e.name === 'first-paint') {
      mark(boot, 'firstPaint', tenth(e.startTime));
    }
  });
  watch(seen, 'longtask', (e) => {
    boot.long.push([tenth(e.startTime), Math.round(e.duration)]);
  });
  watchBootScreen(boot);
  for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
    watchLinks(proto, boot, slowMs);
  }
  boot.collect = () => collect(boot, seen);
}

/**
 * The probe as one script for `page.addInitScript`: the sources of its functions in one scope, then the call.
 * @param {number} slowMs
 */
export function probeScript(slowMs) {
  const parts = [probe, tenth, mark, watchStages, watch, watchBootScreen, watchLinks, linkOf, collect];
  return `(() => {\n${parts.map((part) => part.toString()).join('\n')}\nprobe(${slowMs});\n})();`;
}

/** True once the boot screen is done, or has failed. */
export function bootEnded() {
  const marks = globalThis.__boot?.marks;
  return marks !== undefined && ('bootDone' in marks || 'bootFail' in marks);
}

export function collectBoot() {
  const capture = globalThis.__boot?.collect?.();
  if (capture === undefined) {
    throw new Error('the page has no boot probe');
  }
  return capture;
}

/** Makes a context and keeps it, so the browser's GPU process stays up. Returns the GPU's name. */
export function holdContext() {
  const g = document.createElement('canvas').getContext('webgl2');
  globalThis.__gl = g;
  const e = g?.getExtension('WEBGL_debug_renderer_info') ?? null;
  return g === null || e === null ? 'unknown' : String(g.getParameter(e.UNMASKED_RENDERER_WEBGL));
}
