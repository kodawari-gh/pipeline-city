// The DOM of a drag (drag3d.ts): the label that follows the pointer (the ghost) and the messages.
const BASE =
  'position:fixed;z-index:60;pointer-events:none;transform:translate(-50%,-130%);border-radius:.5em;font:600 .8rem monospace;background:#0b1226;color:#f2f6ff;';

function labelAt(css: string, cx: number, cy: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.cssText = BASE + css;
  el.style.left = `${cx}px`;
  el.style.top = `${cy}px`;
  document.body.append(el);
  return el;
}

export class DragLabels {
  private ghost: HTMLDivElement | null = null;
  private note: HTMLDivElement | null = null;
  private noteT = 0;

  make(cx: number, cy: number, name: string): void {
    this.ghost = labelAt('padding:.3em .7em;border:.15em solid #8a93a8;opacity:.95;white-space:nowrap', cx, cy);
    this.set(name, false);
  }

  follow(cx: number, cy: number): void {
    if (this.ghost) {
      this.ghost.style.left = `${cx}px`;
      this.ghost.style.top = `${cy}px`;
    }
  }

  set(text: string, ok: boolean): void {
    if (!this.ghost) {
      return;
    }
    this.ghost.textContent = text;
    this.ghost.style.borderColor = ok ? '#3ddc84' : '#8a93a8';
  }

  mark(ok: boolean): void {
    this.ghost?.classList.toggle('ok', ok);
  }

  drop(): void {
    this.ghost?.remove();
    this.ghost = null;
  }

  toast(text: string, cx: number, cy: number): void {
    this.note?.remove();
    const n = labelAt('max-width:18rem;padding:.4em .8em;border:.15em solid #ff5d5d', cx, cy);
    n.textContent = text;
    this.note = n;
    clearTimeout(this.noteT);
    this.noteT = globalThis.setTimeout(() => {
      n.remove();
      if (this.note === n) {
        this.note = null;
      }
    }, 2500);
  }
}
