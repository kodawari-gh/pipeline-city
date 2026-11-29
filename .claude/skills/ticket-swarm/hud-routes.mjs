// The routes of the HUD server that only its own address reads: the chats, the detail of a ticket and the
// file of a health check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chatRoutes, ownHost } from './hud-chat.mjs';
import { reply, swarmExec } from './hud-control.mjs';
import { ticketDetail } from './hud-ticket.mjs';

export { ownHost } from './hud-chat.mjs';

/** `GET /ticket?key=&n=`: the ticket text, its diff and its transcripts. */
async function ticket({ root, exec }, { req, res, url }) {
  if (!ownHost(req)) {
    reply(res, 403, { error: 'Only the HUD address can read a ticket.' });
    return;
  }
  const [key, n] = ['key', 'n'].map((name) => url.searchParams.get(name));
  try {
    reply(res, 200, await ticketDetail({ root, key, n, exec }));
  } catch (error) {
    reply(res, error.name === 'ActionError' ? 400 : 500, { error: error.message });
  }
}

/** The most characters of a file the page gets. */
const FILE_MAX = 100_000;

/** `GET /health-file?id=`: the file that the check `id` names. The registry gives the path, not the page. */
async function healthFile({ root, health }, { req, res, url }) {
  if (!ownHost(req)) {
    reply(res, 403, { error: 'Only the HUD address can read a file.' });
    return;
  }
  try {
    const found = await health();
    const file = found?.checks.find((c) => c.id === url.searchParams.get('id'))?.fix?.open;
    const full = file ? path.resolve(root, file) : '';
    if (!full.startsWith(`${path.resolve(root)}${path.sep}`)) {
      reply(res, 404, { error: 'This check has no file.' });
      return;
    }
    reply(res, 200, { file, text: readFileSync(full, 'utf8').slice(0, FILE_MAX) });
  } catch (error) {
    reply(res, 500, { error: error.message });
  }
}

/**
 * The chat routes, `GET /ticket` and `GET /health-file`. The handler returns true when it took the request.
 * @param {{ root: string, exec?: import('./hud-control.mjs').Exec,
 *   orch: ReturnType<import('./hud-orch.mjs').orchestrators>, changed: () => void,
 *   health: () => Promise<import('./health/index.mjs').Health | null> }} options
 */
export function pageRoutes({ root, exec = swarmExec(root), orch, health, changed }) {
  const chat = chatRoutes(orch, changed);
  const reads = {
    '/ticket': async (request) => ticket({ root, exec }, request),
    '/health-file': async (request) => healthFile({ root, health }, request),
  };
  return (req, res, url) => {
    if (req.method === 'GET' && Object.hasOwn(reads, url.pathname)) {
      void reads[url.pathname]({ req, res, url });
      return true;
    }
    return chat(req, res, url);
  };
}
