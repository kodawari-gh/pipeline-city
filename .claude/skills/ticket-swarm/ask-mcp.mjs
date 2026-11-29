#!/usr/bin/env node
// A stdio MCP server for `claude -p --permission-prompt-tool`: each permission prompt becomes a decision of
// the HUD, and the owner's answer goes back to Claude Code.
import path from 'node:path';
import { createInterface } from 'node:readline';
import { repoRoot } from '../update-gh-board/board.mjs';
import { createRequest, waitForAnswer } from './ask.mjs';
import { DEFAULT_TIMEOUT_MIN } from './decisions.mjs';

export const SERVER = 'swarm-ask';
export const TOOL = 'approve';
export const PROMPT_TOOL = `mcp__${SERVER}__${TOOL}`;
export const PROMPT_OPTIONS = ['Allow once', 'Deny'];

const TEXT_MAX = 2000;

/**
 * The answer to the permission prompt `req` (`{ tool_name, input }`). `waitAnswer` gets the request and
 * resolves to the owner's label; only "Allow once" allows.
 * @param {{ tool_name: string, input: object }} req
 * @param {(req: object) => Promise<string | null | undefined>} waitAnswer
 * @returns {Promise<{ behavior: 'allow', updatedInput: object } | { behavior: 'deny', message: string }>}
 */
export async function handlePrompt(req, waitAnswer) {
  let label = null;
  try {
    label = await waitAnswer(req);
  } catch (error) {
    return { behavior: 'deny', message: `The owner could not be asked: ${error.message}` };
  }
  if (label === PROMPT_OPTIONS[0]) {
    return { behavior: 'allow', updatedInput: req.input ?? {} };
  }
  return { behavior: 'deny', message: 'The owner did not allow this tool call. Do not work around the refusal.' };
}

/** Ask the owner through the HUD; "Deny" when no answer comes. */
function viaHud(dir, key) {
  return async ({ tool_name: tool, input }) => {
    const text = `Allow ${tool}?\n${JSON.stringify(input ?? {}, null, 2)}`.slice(0, TEXT_MAX);
    const fields = { source: 'permission', key, ticket: null, text, options: PROMPT_OPTIONS };
    const timeoutMin = DEFAULT_TIMEOUT_MIN;
    const id = createRequest(dir, { ...fields, timeoutMin, tool, input });
    return waitForAnswer(dir, { id, key, timeoutMin, fallback: 'Deny' });
  };
}

const TOOLS = [
  {
    name: TOOL,
    description: 'Ask the owner to allow a tool call.',
    inputSchema: {
      type: 'object',
      properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } },
      required: ['tool_name', 'input'],
    },
  },
];

const METHODS = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion: protocolVersion ?? '2025-06-18',
    capabilities: { tools: {} },
    serverInfo: { name: SERVER, version: '1.0.0' },
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: TOOLS }),
  'tools/call': async ({ arguments: args = {} }, waitAnswer) => {
    const decision = await handlePrompt(args, waitAnswer);
    return { content: [{ type: 'text', text: JSON.stringify(decision) }] };
  },
};

/** Answer one JSON-RPC line. A notification (no id) gets nothing. */
async function answerLine(line, waitAnswer, send) {
  let message = null;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params = {} } = message;
  if (id === undefined || id === null) {
    return;
  }
  if (!Object.hasOwn(METHODS, method)) {
    send({ jsonrpc: '2.0', id, error: { code: -32_601, message: `No method ${method}` } });
    return;
  }
  send({ jsonrpc: '2.0', id, result: await METHODS[method](params, waitAnswer) });
}

const send = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

function serve() {
  const dir = path.join(repoRoot(), '.claude', 'swarm');
  const waitAnswer = viaHud(dir, process.env.SWARM_ASK_KEY || 'orch');
  // Each prompt waits on its own: the next line must not wait for it.
  createInterface({ input: process.stdin }).on('line', (line) => void answerLine(line, waitAnswer, send));
  // Claude Code closed the pipe: no one waits for an answer.
  process.stdin.on('end', () => process.exit(0));
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  serve();
}
