import type { ComponentChildren, VNode } from 'preact';

/** A section of the Stats drawer. The main ones stay open; the others fold behind a one-line summary, so the drawer is short at first sight. */
export function Fold({
  title,
  hint,
  note,
  open,
  children,
}: {
  title: string;
  hint?: string;
  note?: string | undefined;
  open?: boolean;
  children: ComponentChildren;
}): VNode {
  return (
    <details class="stat-fold" open={open}>
      <summary title={hint}>
        <h3>{title}</h3>
        {(note ?? '') !== '' && <span class="mute">{note}</span>}
      </summary>
      {children}
    </details>
  );
}
