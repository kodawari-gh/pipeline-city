// The node modules that `layout.harness.ts` uses. They have no typings in this tsconfig (no @types/node): each one is typed by the part
// that the harness uses and checked at run time, as errors.browser.test.ts does.
// @ts-expect-error -- no @types/node in this project: the import is untyped
import * as childProcessMod from 'node:child_process';
// @ts-expect-error -- no @types/node in this project: the import is untyped
import * as netMod from 'node:net';
// @ts-expect-error -- no @types/node in this project: the import is untyped
import * as urlMod from 'node:url';

export interface ChildProcess {
  pid?: number;
  exitCode: number | null;
  on: (event: 'exit', listener: (code: number | null) => void) => unknown;
  kill: () => boolean;
}
interface ChildProcessModule {
  spawn: (command: string, args: string[], options: { cwd: string; stdio: 'ignore' }) => ChildProcess;
  spawnSync: (command: string, args: string[], options: { stdio: 'ignore' }) => unknown;
}
interface NetServer {
  once: (event: 'error', listener: (error: Error) => void) => unknown;
  listen: (port: number, listener: () => void) => unknown;
  address: () => { port: number };
  close: (listener: () => void) => unknown;
}
interface NetModule {
  createServer: () => NetServer;
}
interface UrlModule {
  fileURLToPath: (url: URL) => string;
}
interface NodeProcess {
  env: Record<string, string | undefined>;
  execPath: string;
  platform: string;
}

/** Whether `value` is an object that has every one of `names`. */
const hasAll = (value: unknown, names: string[]): boolean =>
  typeof value === 'object' && value !== null && names.every((name) => name in value);
const isChildProcessModule = (mod: unknown): mod is ChildProcessModule => hasAll(mod, ['spawn', 'spawnSync']);
const isNetModule = (mod: unknown): mod is NetModule => hasAll(mod, ['createServer']);
const isUrlModule = (mod: unknown): mod is UrlModule => hasAll(mod, ['fileURLToPath']);
const isNodeProcess = (value: unknown): value is NodeProcess => hasAll(value, ['env', 'execPath', 'platform']);

function checked<T>(value: unknown, is: (v: unknown) => v is T, name: string): T {
  if (!is(value)) {
    throw new Error(`${name} did not load`);
  }
  return value;
}

export const childProcess = checked(childProcessMod, isChildProcessModule, 'node:child_process');
export const net = checked(netMod, isNetModule, 'node:net');
export const nodeUrl = checked(urlMod, isUrlModule, 'node:url');
export const nodeProcess = checked(Reflect.get(globalThis, 'process'), isNodeProcess, 'process');

/** One environment variable. */
export const env = (name: string): string | undefined => nodeProcess.env[name];
/** Whether an environment variable is set to something (not missing, not empty). */
export const isSet = (value: string | undefined): value is string => value !== undefined && value !== '';
