// The action `answer` of the HUD: the commands of a decision's option, then its answer file.
import path from 'node:path';
import { allDecisions, writeAnswer } from './decisions.mjs';
import { ActionError } from './hud-actions.mjs';

/**
 * What `POST /action` `{ key, action: 'answer', args: { id, label } }` runs. `done` writes the answer, once
 * every command ended well.
 */
export function answerJob(root, { key, args }) {
  const dir = path.join(root, '.claude', 'swarm');
  const { id, label } = args ?? {};
  const decision = allDecisions(dir, new Date()).find((d) => d.id === id && d.key === key);
  if (!decision) {
    throw new ActionError('This decision is not open.');
  }
  const found = decision.options.find((o) => o.label === label);
  if (!found?.action.run) {
    throw new ActionError(`The decision has no answer "${label}".`);
  }
  return {
    key,
    action: 'answer',
    kind: `${key}/answer/${id}`,
    n: decision.ticket,
    runs: found.action.run,
    log: { id, label },
    done: () => writeAnswer(dir, id, label),
  };
}
