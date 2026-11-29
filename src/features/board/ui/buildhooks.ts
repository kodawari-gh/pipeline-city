// The small hooks of Build my PC (BuildMode.tsx): the phone's layout, the foot's panes, the sheets, the lines that come and go, the shelf's category
// and the machine's framing in the free window.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Shown } from '@/features/board/sim/buildspecs';
import type * as bars from './BuildBars';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** The phone's layout (SPEC 6.1): the same query as the rest of the menus, read here so the markup can change with it. */
const PHONE_QUERY = '(max-width: 48em), (max-aspect-ratio: 3/4), (max-height: 37.5em) and (orientation: landscape)';

export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof matchMedia === 'function' && matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- noImplicitReturns needs the value
      return undefined;
    }
    const m = matchMedia(PHONE_QUERY);
    const f = () => {
      setPhone(m.matches);
    };
    m.addEventListener('change', f);
    f();
    return () => {
      m.removeEventListener('change', f);
    };
  }, []);
  return phone;
}

interface Panes {
  pane: bars.BuildPane;
  shelfOpen: boolean;
  choosePane: (p: bars.BuildPane) => void;
}

export function usePanes(): Panes {
  const [pane, setPane] = useState<bars.BuildPane>('parts');
  // the phone's parts row: shut until Parts is tapped (a second tap shuts it, another pane shuts it too)
  const [shelfOpen, setShelfOpen] = useState(false);
  const choosePane = (p: bars.BuildPane) => {
    if (p === 'parts' && pane === 'parts') {
      setShelfOpen((o) => !o);
    } else {
      setPane(p);
      setShelfOpen(p === 'parts');
    }
  };
  return { pane, shelfOpen, choosePane };
}

interface Sheets {
  bench: boolean;
  setBench: (open: boolean) => void;
  benchRef: { current: boolean };
  osSheet: boolean;
  setOsSheet: (open: boolean) => void;
  osRef: { current: boolean };
}

/** The benchmark sheet and the OS sheet (the game's OS window, on the stage's machine). The refs are for the key handler, which outlives the render it was made in. */
export function useSheets(): Sheets {
  const [bench, setBench] = useState(false);
  const benchRef = useRef(false);
  // oxlint-disable-next-line react/refs -- the key handler outlives the render: it reads the sheet that is open now
  benchRef.current = bench;
  const [osSheet, setOsSheet] = useState(false);
  const osRef = useRef(false);
  // oxlint-disable-next-line react/refs -- the same for the OS sheet
  osRef.current = osSheet;
  return { bench, setBench, benchRef, osSheet, setOsSheet, osRef };
}

interface Toast {
  text: string;
  x: number;
  y: number;
}

interface Said {
  text: string;
  swaps: number;
}

interface Notes {
  toast: Toast | null;
  note: (text: string, x: number, y: number) => void;
  said: Said | null;
  say: (text: string) => void;
  clear: () => void;
}

/**
 * The toast by the pointer (`note`), and what a start (a preset, a saved build, Empty, Full rig) just did, with the swap's count at that moment (`say`):
 * the hint line says it, with Undo, while it is still the last thing done.
 */
export function useNotes(stageRef: { current: Stage | null }): Notes {
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef(0);
  const note = (text: string, x: number, y: number) => {
    setToast({ text, x, y });
    globalThis.clearTimeout(toastTimer.current);
    // oxlint-disable-next-line react/immutability -- an event handler writes the timer's ref, not the render
    toastTimer.current = globalThis.setTimeout(() => {
      setToast(null);
    }, 2600);
  };
  const [said, setSaid] = useState<Said | null>(null);
  const saidTimer = useRef(0);
  const say = (text: string) => {
    const st = stageRef.current;
    if (!st) {
      return;
    }
    setSaid({ text, swaps: st.signals.history.peek().swaps });
    globalThis.clearTimeout(saidTimer.current);
    // oxlint-disable-next-line react/immutability -- an event handler writes the timer's ref, not the render
    saidTimer.current = globalThis.setTimeout(() => {
      setSaid(null);
    }, 8000);
  };
  const clear = () => {
    globalThis.clearTimeout(toastTimer.current);
    globalThis.clearTimeout(saidTimer.current);
    setToast(null);
    setSaid(null);
  };
  return { toast, note, said, say, clear };
}

/** The shelf leads the player: the cases while the stage is empty, the boards while the case is bare, and the processors once a board is in. */
export function useShelfKind(shown: Shown): { kind: string; setKind: (kind: string) => void } {
  const [kind, setKind] = useState('cpu');
  const wasShown = useRef<Shown>('machine');
  useEffect(() => {
    if (shown === 'nothing') {
      setKind('case');
    } else if (shown === 'case') {
      setKind('board');
    } else if (wasShown.current !== 'machine') {
      setKind('cpu');
    }
    // oxlint-disable-next-line react/immutability -- an effect writes the ref: what the stage showed before
    wasShown.current = shown;
  }, [shown]);
  return { kind, setKind };
}

/** The machine is framed in the free window the tabs leave: measured from their live boxes, again when they move or the page resizes (`buildframe.ts`). */
export function useFraming(
  root: { current: HTMLElement | null },
  host: { current: HTMLElement | null },
  stage: Stage | null,
): void {
  useEffect(() => {
    const el = root.current,
      box = host.current;
    if (!stage || !el || !box) {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- noImplicitReturns needs the value
      return undefined;
    }
    const measure = () => {
      const tabs = [
        ...el.querySelectorAll<HTMLElement>(
          '.bld-back, .bld-read, .bld-bin, .bld-inst.open, .bld-lens, .bld-dock, .bld-foot',
        ),
      ];
      const at = box.getBoundingClientRect();
      stage.setTabs(
        tabs.map((t) => {
          const r = t.getBoundingClientRect();
          return { x: r.left - at.left, y: r.top - at.top, w: r.width, h: r.height };
        }),
      );
    };
    measure();
    const mo = new MutationObserver(measure);
    mo.observe(el, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'data-machine', 'data-pane', 'data-shelf'],
    });
    el.addEventListener('transitionend', measure);
    globalThis.addEventListener('resize', measure);
    return () => {
      mo.disconnect();
      el.removeEventListener('transitionend', measure);
      globalThis.removeEventListener('resize', measure);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable: the stage alone starts the measure again
  }, [stage]);
}
