// The `?debug` overlay's hides: the city's layers, and the city's and the machine's roots. Visibility only. Not saved.
import type { OutsideView } from '@/features/room/render/three/outside/view';
import { debugLayer } from './city-layers';
import { setRootHidden } from './controls';

/** A root the overlay can hide: its visibility only. */
interface HideRoot {
  visible: boolean;
}

/** The city's and the machine's roots, now (the machine's changes when it is rebuilt). */
export type Roots = () => { city: HideRoot | null; machine: HideRoot | null; layers?: OutsideView | null };

const ROOTS = ['city', 'machine'] as const;
type RootKey = (typeof ROOTS)[number];

interface LayerHides {
  /** The keys of the layers that are off. */
  off: Set<string>;
  toggle: (k: string) => void;
  clear: () => void;
  sync: () => void;
}

interface RootHides {
  hidden: Record<RootKey, boolean>;
  toggle: (k: RootKey) => void;
  showAll: () => void;
  sync: () => void;
}

/** The city's layers that are off, and the city they were last applied to. */
export function createLayerHides(roots: Roots | undefined): LayerHides {
  const off = new Set<string>();
  let at: OutsideView | null = null;
  const current = () => roots?.().layers ?? null;
  const applyAll = (view: OutsideView, hidden: boolean) => {
    for (const k of off) {
      debugLayer(view, k, hidden);
    }
  };
  return {
    off,
    /** Flips one city layer and applies it to the city now (a city not built yet gets it when it is: `sync`). */
    toggle(k: string): void {
      const hide = !off.has(k);
      if (hide) {
        off.add(k);
      } else {
        off.delete(k);
      }
      const view = current();
      if (view) {
        debugLayer(view, k, hide);
      }
      at = view;
    },
    /** Every city layer on again. */
    clear(): void {
      const view = current();
      if (view) {
        applyAll(view, false);
      }
      off.clear();
      at = view;
    },
    /** Each frame: a city that is new (built after the toggle) gets the layers that are off. */
    sync(): void {
      if (!roots || off.size === 0) {
        return;
      }
      const view = current();
      if (view && view !== at) {
        applyAll(view, true);
      }
      at = view;
    },
  };
}

/** The two root hides: on or off, and the root each was last applied to (a hidden root that is replaced is hidden again). */
export function createRootHides(roots: Roots | undefined): RootHides {
  const hidden = { city: false, machine: false };
  const applied: Record<RootKey, HideRoot | null> = { city: null, machine: null };
  return {
    hidden,
    /** Flips one hide and applies it to that root now. */
    toggle(k: RootKey): void {
      hidden[k] = !hidden[k];
      const root = roots?.()[k] ?? null;
      setRootHidden(root, hidden[k]);
      applied[k] = root;
    },
    /** Both hides off, and both roots shown now. */
    showAll(): void {
      const now = roots?.();
      for (const k of ROOTS) {
        hidden[k] = false;
        setRootHidden(now?.[k] ?? null, false);
        applied[k] = now?.[k] ?? null;
      }
    },
    /** Each frame: a hidden root that is new (the machine was rebuilt, the city was built after the hide) is hidden. A shown one is left to the game. */
    sync(): void {
      if (!roots || !(hidden.city || hidden.machine)) {
        return;
      }
      const now = roots();
      for (const k of ROOTS) {
        if (hidden[k] && now[k] !== applied[k]) {
          setRootHidden(now[k], true);
        }
        applied[k] = now[k];
      }
    },
  };
}
