import { useEffect } from 'preact/hooks';
import { lastError } from '@/app/store';
import { friendlyError } from '../logic';
import { Icon } from '../kit/Icons';
import { dismissToast } from '../state';
import { playCue } from '@/app/audio/engine';
import { visibleToasts } from './toastsShown';
import type { JSX, VNode } from 'preact';

const NOTICE_MS = 6000;

const clearError = (): void => {
  lastError.value = null;
};

/** Plays the error cue and clears the notice after a while. Returns the clean-up. */
function showError(): () => void {
  playCue('ui_error');
  const t = setTimeout(clearError, NOTICE_MS);
  return () => {
    clearTimeout(t);
  };
}

/**
 * A refused action (the sim's reason for it), in plain words. Dismissing or timing out clears `lastError`, so the same
 * refusal shows again the next time it happens.
 */
export function Notice(): VNode | null {
  const err = lastError.value;
  useEffect(() => (err === null || err === '' ? undefined : showError()), [err]);
  if (err === null || err === '') {
    return null;
  }
  return (
    <div class="card notice" role="alert" data-cue="ui_error">
      <span>{friendlyError(err)}</span>
      <button type="button" class="link" aria-label="Dismiss" onClick={clearError}>
        x
      </button>
    </div>
  );
}

/** Hint toasts: one at a time. No new hints are raised while a tutorial card is up (see state.ts). */
export function Toasts(): JSX.Element | null {
  const list = visibleToasts();
  if (list.length === 0) {
    return null;
  }
  return (
    <div class="toasts" aria-live="polite">
      {list.map((t) => (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element brings no box of its own: the card keeps its element
        <div class="card toast" key={t.id} role="status" data-cue="ui_warn">
          <Icon name="warn" size={13} />
          <span>{t.text}</span>
          <button
            type="button"
            class="icon"
            onClick={() => {
              dismissToast(t.id);
            }}
            aria-label="Dismiss hint"
            title="Dismiss"
          >
            <Icon name="close" size={11} />
          </button>
        </div>
      ))}
    </div>
  );
}
