// The routes of the HUD server that only its own address reads: the chats and the detail of a ticket.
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

/**
 * The chat routes and `GET /ticket`. The handler returns true when it took the request.
 * @param {{ root: string, exec?: import('./hud-control.mjs').Exec,
 *   orch: ReturnType<import('./hud-orch.mjs').orchestrators>, changed: () => void }} options
 */
export function pageRoutes({ root, exec = swarmExec(root), orch, changed }) {
  const chat = chatRoutes(orch, changed);
  return (req, res, url) => {
    if (req.method === 'GET' && url.pathname === '/ticket') {
      void ticket({ root, exec }, { req, res, url });
      return true;
    }
    return chat(req, res, url);
  };
}
