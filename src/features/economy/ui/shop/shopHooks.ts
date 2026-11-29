// The shop's effects: the jump to a focused item and the keyboard.

import { useEffect } from 'preact/hooks';
import type { Snapshot } from '@/worker/game/game';
import { closeShop, shopFocus } from '@/core/ui/state';
import { kindOf } from './picker';
import type * as shopData from './shopdata';

export function useShopFocus(opts: {
  open: boolean;
  focus: string | null;
  s: Snapshot;
  all: ReturnType<typeof shopData.shopFor>;
  setKind: (k: shopData.ShopKind | null) => void;
  setPicked: (id: string | null) => void;
  setView3d: (v: boolean) => void;
}): void {
  const { open, focus, s, all, setKind, setPicked, setView3d } = opts;
  useEffect(() => {
    if (!open || focus === null || focus === '') {
      return;
    }
    const k = kindOf(focus, s);
    setKind(all.find((x) => x.kind === k)?.kind ?? null);
    setPicked(focus);
    setView3d(true);
    shopFocus.value = null;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new focus jumps: a new snapshot must not move the player's pick
  }, [open, focus]);
}

export function useShopKeys(opts: {
  open: boolean;
  view3d: boolean;
  shown: string | null;
  flat: string[];
  setView3d: (v: boolean) => void;
  setPicked: (id: string) => void;
}): void {
  const { open, view3d, shown, flat, setView3d, setPicked } = opts;
  useEffect(() => {
    if (!open) {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- noImplicitReturns needs the value
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (view3d) {
          setView3d(false);
        } else {
          closeShop();
        }
        return;
      }
      const step = arrowStep(e.key);
      if (!step || flat.length === 0) {
        return;
      }
      e.preventDefault();
      const i = Math.max(0, flat.indexOf(shown ?? ''));
      const next = flat[(i + step + flat.length) % flat.length];
      if (next !== undefined) {
        setPicked(next);
      }
    };
    globalThis.addEventListener('keydown', onKey);
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `flat` is a new array each render: its joined ids say when it changed, and the setters keep their meaning
  }, [open, view3d, shown, flat.join(',')]);
}

function arrowStep(key: string): number {
  if (key === 'ArrowRight' || key === 'ArrowDown') {
    return 1;
  }
  if (key === 'ArrowLeft' || key === 'ArrowUp') {
    return -1;
  }
  return 0;
}
