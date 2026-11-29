// Pieces the two studio screens share (Gallery and Build my PC, the `.mode` rules in ui.css), so they say the same thing the same way.

import type { VNode } from 'preact';
import type { ModeKey } from './viewKeys';

const caps = (k: string | readonly string[]) => (typeof k === 'string' ? [k] : k).map((c) => <kbd key={c}>{c}</kbd>);

/** The line of key hints under a stage. */
export function ModeKeys({ keys }: { keys: readonly ModeKey[] }): VNode {
  return (
    <div class="mode-keys" aria-hidden="true">
      {keys.map(([k, does, touch]) => (
        <span key={does} class={touch === null ? 'mk-no-touch' : undefined}>
          {touch === undefined ? (
            caps(k)
          ) : (
            <>
              <span class="mk-mouse">{caps(k)}</span>
              {touch !== null && touch !== '' && <span class="mk-touch">{caps(touch)}</span>}
            </>
          )}
          {does}
        </span>
      ))}
    </div>
  );
}
