// The wraps of the probe of `tools/bench3d.mjs` (`bench3d-probe.mjs` says how the parts work in the page): the CPU time of the frame's
// parts, the GPU time of each pass, and the scene and shadow map draws.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** In the page: times the frame's parts on the main thread. */
export function installCpu() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return;
  }
  const { machine, room, chips, fx, lens, bakes } = board.parts();
  const time = (
    /** @type {object | null | undefined} */ target,
    /** @type {string} */ name,
    /** @type {string} */ label,
  ) => {
    if (!target) {
      throw new TypeError(`${label}: the part is missing`);
    }
    globalThis.__b3.wrap(target, name, (call) => {
      const t = performance.now();
      try {
        return call();
      } finally {
        const state = globalThis.__b3;
        if (state.rec) {
          state.add(state.rec.cpu, label, performance.now() - t);
        }
      }
    });
  };
  const machineClass = machine && Reflect.getPrototypeOf(machine);
  time(machineClass, 'frame', 'machine.frame');
  time(machineClass, 'lod', 'machine.lod');
  time(room && Reflect.getPrototypeOf(room), 'frame', 'room.frame');
  time(chips, 'frame', 'chips.frame');
  time(fx, 'frame', 'fx.frame');
  time(lens, 'frame', 'lens.frame');
  time(bakes, 'run', 'bakes.run');
}

/** In the page: the GPU, one timer query after the other (they cannot nest), labelled by what runs. */
export function installGpu() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return;
  }
  const gl = board.renderer.getContext();
  /** @type {unknown} */
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (typeof ext !== 'object' || ext === null || !('TIME_ELAPSED_EXT' in ext) || !('GPU_DISJOINT_EXT' in ext)) {
    return;
  }
  const elapsed = Number(ext.TIME_ELAPSED_EXT);
  const disjoint = Number(ext.GPU_DISJOINT_EXT);
  /** @type {NonNullable<import('./bench3d-probe.mjs').Probe3d['open']>[]} */
  const pending = [];
  globalThis.__b3.mark = (label) => {
    const state = globalThis.__b3;
    if (state.open) {
      gl.endQuery(elapsed);
      pending.push(state.open);
      state.open = null;
    }
    if (label !== undefined && state.rec) {
      const q = gl.createQuery();
      gl.beginQuery(elapsed, q);
      state.open = { q, label, rec: state.rec };
    }
  };
  globalThis.__b3.poll = () => {
    while (pending.length > 0) {
      const [first] = pending;
      if (!first || gl.getQueryParameter(first.q, gl.QUERY_RESULT_AVAILABLE) !== true) {
        break;
      }
      pending.shift();
      if (gl.getParameter(disjoint) !== true) {
        const ms = Number(gl.getQueryParameter(first.q, gl.QUERY_RESULT)) / 1e6;
        globalThis.__b3.add(first.rec.gpu, first.label, ms);
      }
      gl.deleteQuery(first.q);
    }
  };
}

/** In the page: the post chain's steps (`postchain.ts` `steps`), each labelled by what it draws. */
export function installPasses() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return;
  }
  const { post } = board.parts();
  const step = (/** @type {object | undefined} */ target, /** @type {string} */ name, /** @type {string} */ label) => {
    if (!target) {
      throw new TypeError(`${label}: the pass is missing`);
    }
    globalThis.__b3.wrap(target, name, (call) => {
      const state = globalThis.__b3;
      state.mark(label);
      const t = performance.now();
      try {
        return call();
      } finally {
        if (state.rec) {
          state.add(state.rec.cpu, `pass:${label}`, performance.now() - t);
        }
      }
    });
  };
  step(post?.scene, 'render', 'Scene');
  step(post?.scene, 'copyTo', 'Copy');
  step(post?.ao, 'render', 'GTAO');
  step(post?.outline, 'render', 'PickOutline');
  step(post?.bloom, 'render', 'UnrealBloom');
  step(post?.local, 'adapt', 'LocalEye');
  step(post?.local, 'draw', 'Finish');
}

/** In the page: counts the scene's draws and the shadow maps drawn. */
export function installRenders() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return;
  }
  const { renderer, scene } = board;
  globalThis.__b3.wrap(renderer, 'render', (call, args) => {
    const { rec } = globalThis.__b3;
    if (rec && args[0] === scene) {
      rec.scenes += 1;
    }
    return call();
  });
  const { shadowMap } = renderer;
  const draw = shadowMap.render.bind(shadowMap);
  shadowMap.render = (...args) => {
    const state = globalThis.__b3;
    const { rec } = state;
    const lights = args[0].filter(
      (/** @type {import('three').Light & { shadow?: { autoUpdate: boolean; needsUpdate: boolean } }} */ l) =>
        l.shadow?.autoUpdate === true || l.shadow?.needsUpdate === true,
    ).length;
    if (!rec || lights === 0) {
      draw(...args);
      return;
    }
    const was = state.open?.label;
    const t = performance.now();
    state.mark('shadow');
    draw(...args);
    state.mark(was);
    rec.shadows += lights;
    state.add(rec.cpu, 'shadow', performance.now() - t);
  };
}

/** In the page: times the whole post chain, and counts what each drawn frame drew. */
export function installPost() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return;
  }
  const { post } = board.parts();
  if (!post) {
    throw new TypeError('post.render: the post chain is missing');
  }
  const { info } = board.renderer;
  info.autoReset = false;
  globalThis.__b3.wrap(post, 'render', (call) => {
    const state = globalThis.__b3;
    const t = performance.now();
    const result = call();
    state.mark();
    const { rec } = state;
    if (rec) {
      state.add(rec.cpu, 'post.render', performance.now() - t);
      rec.drawn += 1;
      rec.calls += info.render.calls;
      rec.tris += info.render.triangles;
      rec.programs = info.programs?.length ?? 0;
    }
    info.reset();
    state.poll();
    return result;
  });
}
