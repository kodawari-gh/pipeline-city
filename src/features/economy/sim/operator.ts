// A bot player: does what a patient human would, after `reaction` ticks of delay for each manual step. Used by the
// tests and by dev tools to drive the economy without a UI. Call `step()` once after every `advanceBaseTick()`.
//
// Without an OS it runs the manual loop: hand back a finished key (payout), power off a halted machine, plug the
// oldest key while the machine is off, power on, wait. Parts and cables are installed (machine off) whenever the port
// holds no key. With an OS it keeps the machine on: plug a tray key to ingest it, unplug it once queued (the OS holds it),
// plug a held key whose result is ready, remove it when the flash landed. The sim itself never needs it.

import { deviceSpec, getSpec } from '../../board/sim';
import { getRouterSpec } from '../../network/sim';
import { boardTierOf, caseTierOf } from './economy';
import type { Game } from '@/worker/game/game';

export class Operator {
  private wait = 0;
  constructor(
    private readonly g: Game,
    private readonly reaction = 0,
  ) {}

  step(): void {
    const { g } = this;
    const plugged = g.pluggedKey();
    if (plugged?.done === true && g.currentPhase() !== 'writing' && g.currentPhase() !== 'flashing') {
      this.act(() => {
        g.ejectKey();
      });
      return;
    }
    if ((!plugged || g.currentPhase() === 'error') && this.hasMaintenance()) {
      this.act(() => {
        this.assemble(false);
      });
      return;
    }
    if (g.hasOs()) {
      this.stepOs(plugged);
      return;
    }
    const phase = g.currentPhase();
    // A halted machine (job done, or no key at boot) stays halted until it is power-cycled by hand.
    if (g.powered && !plugged && phase === 'halted') {
      this.act(() => {
        g.powerButton();
      });
      return;
    }
    if (!g.powered && !plugged && g.trayKeyIds().length > 0) {
      this.act(() => {
        this.plugOldest();
      });
      return;
    }
    if (!g.powered && plugged) {
      this.act(() => {
        g.powerButton();
      });
      return;
    }
    this.wait = 0;
  }

  private stepOs(plugged: { id: number; done: boolean } | null): void {
    const { g } = this;
    if (!g.powered) {
      this.act(() => {
        g.powerButton();
      });
      return;
    }
    // The OS keeps the key until the result is written, then it pops out by itself: the bot only plugs the next one.
    if (plugged) {
      this.wait = 0;
      return;
    }
    if (
      g.trayKeyIds().length > 0 &&
      g.currentPhase() !== 'booting-os' &&
      g.currentPhase() !== 'posting' &&
      g.currentPhase() !== 'mounting'
    ) {
      this.act(() => {
        this.plugOldest();
      });
      return;
    }
    this.wait = 0;
  }

  private plugOldest(): void {
    const [id] = this.g.trayKeyIds();
    if (id !== undefined) {
      this.g.plugKey(id);
    }
  }

  private act(fn: () => void): void {
    if (this.wait < this.reaction) {
      this.wait++;
      return;
    }
    this.wait = 0;
    fn();
  }

  private hasMaintenance(): boolean {
    const { g } = this;
    return this.wanted().length > 0 || g.missingCables().length > 0;
  }

  /** Inventory items worth installing: they fit, and they fill an empty kind or beat the installed part (no downgrades, no spares). */
  private wanted(): string[] {
    const { g } = this;
    const tier = (id: string): number => this.specOf(id)?.tier ?? 99;
    return g
      .inventoryItems()
      .filter((it) => {
        if (!g.canInstall(it.id)) {
          return false;
        }
        const spec = getSpec(it.spec);
        if (!spec) {
          if (getRouterSpec(it.spec)) {
            return false; // a router is placed by hand
          }
          const bt = boardTierOf(it.spec),
            ct = caseTierOf(it.spec);
          if (bt !== undefined) {
            return bt > g.board.tier; // a board or a case only when it is bigger: the ones it replaced come back as spares
          }
          if (ct !== undefined) {
            return ct > g.board.caseTier;
          }
          return true; // an OS
        }
        const have = g.board.devices.filter((d) => deviceSpec(d).kind === spec.kind && d.burnt !== true);
        return have.length === 0 || spec.tier > Math.max(...have.map((d) => deviceSpec(d).tier));
      })
      .map((it) => it.id)
      .toSorted((a, b) => tier(b) - tier(a));
  }

  /** The device spec of an inventory item, if it is a device. */
  private specOf(invId: string): ReturnType<typeof getSpec> {
    const item = this.g.inventoryItems().find((i) => i.id === invId);
    return item && getSpec(item.spec);
  }

  /** Swap over the weakest installed part of the same kind (a second RAM stick would not speed the first one up). */
  private slotFor(invId: string): string | undefined {
    const { g } = this;
    const spec = this.specOf(invId);
    if (!spec) {
      return undefined;
    }
    const have = g.board.devices
      .filter((d) => deviceSpec(d).kind === spec.kind)
      .toSorted((a, b) => deviceSpec(a).tier - deviceSpec(b).tier);
    return have[0]?.slot;
  }

  /** Power off, install everything worth installing, plug in every cable that can be, and (with `powerOn`) boot. */
  assemble(powerOn = true): void {
    const { g } = this;
    if (g.powered) {
      g.powerButton();
    }
    for (let again = true; again;) {
      again = false;
      for (const id of this.wanted()) {
        if (g.install(id, this.slotFor(id)).ok) {
          again = true;
          break;
        }
      }
    }
    for (const c of g.missingCables()) {
      g.connectCable(c);
    }
    if (powerOn) {
      g.powerButton();
    }
  }
}

/** Drive `g` for `ticks` base ticks with a bot player (`reaction` ticks of delay per manual step). */
export function play(g: Game, ticks: number, reaction = 0): Operator {
  return playTicks(g, ticks, { reaction });
}

interface PlayTicksOpts {
  reaction?: number;
  each?: (g: Game, t: number) => void;
}

function playTicks(g: Game, ticks: number, opts: PlayTicksOpts): Operator {
  const op = new Operator(g, opts.reaction ?? 0);
  for (let t = 1; t <= ticks; t++) {
    g.advanceBaseTick();
    op.step();
    opts.each?.(g, t);
  }
  return op;
}

/** Like `play`, and calls `each` after every tick. */
export function playEach(
  g: Game,
  ticks: number,
  opts: { reaction?: number; each: (g: Game, t: number) => void },
): Operator {
  return playTicks(g, ticks, opts);
}
