// The actions of the HUD: each one is a `swarm.mjs` command. Checks every argument of a request.
import { DEBUG_ROLES } from './debug.mjs';
import { EFFORTS, MODELS } from './ladder.mjs';

const DEFAULT_SLOTS_MAX = 8;
/** Keeps a command line under the limit of Windows. */
const TEXT_MAX = 8000;

/**
 * The highest slot count the HUD sets: `swarm.slotsMax` of the board config.
 * @param {{ swarm?: { slotsMax?: number } } | null | undefined} cfg
 */
export const slotsMax = (cfg) => cfg?.swarm?.slotsMax ?? DEFAULT_SLOTS_MAX;

/** Bad input; the message is for the owner. */
export class ActionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ActionError';
  }
}

function ticketArg({ n }, run) {
  if (!Number.isInteger(n) || !run.tickets.includes(n)) {
    throw new ActionError(`Ticket ${String(n)} is not in the run.`);
  }
  return String(n);
}

/** `[flag, value]` for an optional value from `list`; nothing when it is not given. */
function choiceArg(args, name, list) {
  const value = args[name];
  if (value === undefined || value === null || value === '') {
    return [];
  }
  if (!list.includes(value)) {
    throw new ActionError(`The ${name} must be one of ${list.join(', ')}.`);
  }
  return [`--${name}`, value];
}

/** An optional true or false. */
function flagArg(args, name) {
  if (![undefined, true, false].includes(args[name])) {
    throw new ActionError(`The ${name} flag must be true or false.`);
  }
  return Boolean(args[name]);
}

/** A free text of the owner. One that starts like an option would change how `swarm.mjs` reads the command. */
function textArg(value, name) {
  if (typeof value !== 'string' || value.length > TEXT_MAX || value.includes('\0')) {
    throw new ActionError(`The ${name} must be a text of at most ${TEXT_MAX} characters.`);
  }
  const text = value.trim();
  if (text.startsWith('--')) {
    throw new ActionError(`The ${name} must not start with "--".`);
  }
  return text;
}

const ACTIONS = {
  retry: ({ key, args, run }) => ['retry', key, ticketArg(args, run), ...choiceArg(args, 'model', MODELS)],
  split: ({ key, args, run }) => ['split', key, ticketArg(args, run)],
  slots: ({ key, args, run, cfg }) => {
    if (!run.live) {
      throw new ActionError('Only a live run can change its slots.');
    }
    const max = slotsMax(cfg);
    if (!Number.isInteger(args.k) || args.k < 1 || args.k > max) {
      throw new ActionError(`The slots must be a number from 1 to ${max}.`);
    }
    return ['slots', key, String(args.k)];
  },
  drain: ({ key, run }) => {
    if (!run.live) {
      throw new ActionError('Only a live run can drain.');
    }
    return ['drain', key];
  },
  pause: ({ key, args }) => ['pause', key, ...(flagArg(args, 'now') ? ['--now'] : [])],
  resume: ({ key, args }) => ['resume', flagArg(args, 'all') ? '--all' : key],
  restart: ({ key, run }) => {
    if (run.live) {
      throw new ActionError('The runner of this run is live.');
    }
    return ['restart', key];
  },
  catchup: ({ key, args }) => {
    const parent = /^p(?<n>\d+)(?:-catchup)?$/u.exec(key)?.groups.n;
    if (!parent) {
      throw new ActionError('Only the run of a parent ticket can catch up.');
    }
    const note = textArg(args.note ?? '', 'note');
    return ['catchup', parent, ...(note ? ['--note', note] : [])];
  },
  gc: ({ args }) => {
    const dry = flagArg(args, 'dry');
    const { only } = args;
    if (only !== undefined && (typeof only !== 'string' || !/^\w[\w/-]*$/u.test(only))) {
      throw new ActionError('No such worktree or branch.');
    }
    return ['gc', ...(dry ? ['--dry'] : []), ...(only ? ['--only', only] : [])];
  },
  debug: ({ key, args, run }) => {
    const n = ticketArg(args, run);
    const prompt = textArg(args.prompt, 'prompt');
    if (!prompt) {
      throw new ActionError('Write what the agent must do.');
    }
    return [
      'debug',
      key,
      n,
      '--prompt',
      prompt,
      ...choiceArg(args, 'role', DEBUG_ROLES),
      ...choiceArg(args, 'model', MODELS),
      ...choiceArg(args, 'effort', EFFORTS),
    ];
  },
};

/**
 * The arguments of `swarm.mjs` for a HUD request.
 * Only `gc` takes a null `key`: it needs no run.
 * @param {{ key: string | null, action: string, args?: Record<string, unknown> }} req
 * @param {{ tickets: number[], live: boolean } | null} run
 * @param {{ swarm?: { slotsMax?: number } }} cfg
 * @returns {string[]}
 */
export function toArgv(req, run, cfg) {
  const { key, action, args } = req ?? {};
  const noRun = key === null && action === 'gc';
  if (!noRun && (typeof key !== 'string' || !/^\w[\w-]*$/u.test(key))) {
    throw new ActionError('No such run.');
  }
  if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) {
    throw new ActionError(`Unknown action "${action}".`);
  }
  if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
    throw new ActionError('The arguments must be an object.');
  }
  return ACTIONS[action]({ key, args: args ?? {}, run, cfg });
}
