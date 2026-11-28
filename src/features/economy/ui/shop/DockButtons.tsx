import type { JSX } from 'preact';
import type { Snapshot } from '@/worker/game/game';
import { airflowLens, networkLens, powerLens } from '@/app/hover';
import { netLensReady } from '@/features/network/render/netvis';
import { highlight } from '@/app/interaction';
import { Icon } from '@/core/ui/kit/Icons';
import { INVENTORY_ID } from '@/features/tutorial/ui/tutorial';
import { almanacOpen, toggleAlmanac } from '@/features/jobs/ui/almanacState';
import { logOpen, toggleLog } from '@/core/ui/panels/LogPanel';
import { inventoryOpen, osOpen, shopOpen, toggleInventory, toggleOs, toggleShop } from '@/core/ui/state';

/** Button with the count badge, in the bottom bar next to the shelf it opens. Pulses while a tutorial step asks for the inventory or one of its parts. */
export function InventoryButton({ s }: { s: Snapshot }): JSX.Element {
  const open = inventoryOpen.value;
  const pulse = highlight.value.some((t) => t === INVENTORY_ID || t.startsWith('inv:'));
  const n = s.inventory.length;
  return (
    <button
      type="button"
      class={`invbtn ${open ? 'on' : ''} ${pulse ? 'pulse' : ''}`}
      data-cue="ui_click"
      aria-pressed={open}
      aria-label={`Inventory, ${n} ${n === 1 ? 'part' : 'parts'}`}
      title="Inventory: spare parts you own. Drag them onto the board."
      onClick={toggleInventory}
    >
      <Icon name="box" size={14} />
      <span class="hide-narrow">Inventory</span>
      <b class="count">{n}</b>
    </button>
  );
}

/** The shop button: every item in the game, with prices. */
export function ShopButton(): JSX.Element {
  const open = shopOpen.value;
  return (
    <button
      type="button"
      class={`invbtn ${open ? 'on' : ''} ${!open && highlight.value.includes('hud:shop') ? 'pulse' : ''}`}
      data-cue="ui_click"
      data-hud="shop"
      aria-pressed={open}
      aria-label="Shop"
      title="Shop: everything you can buy"
      onClick={toggleShop}
    >
      <Icon name="shop" size={14} />
      <span class="hide-narrow">Shop</span>
    </button>
  );
}

/** The power lens switch: dims the room and lights where power must be linked and where it flows (the P key does the same). */
export function LensButton(): JSX.Element {
  const on = powerLens.value;
  return (
    <button
      type="button"
      class={`invbtn ${on ? 'on' : ''} ${!on && highlight.value.includes('hud:lens') ? 'pulse' : ''}`}
      data-cue="ui_click"
      data-hud="lens"
      aria-pressed={on}
      aria-label="Power lens"
      title="Power lens (P): see where power must be plugged in and where it flows"
      onClick={() => {
        powerLens.value = !powerLens.value;
      }}
    >
      <Icon name="bolt" size={14} />
      <span class="hide-narrow">Power</span>
    </button>
  );
}

/** The airflow lens switch: dims the room and shows how air crosses the case and where it heats up (the A key does the same). */
export function AirflowButton(): JSX.Element {
  const on = airflowLens.value;
  return (
    <button
      type="button"
      class={`invbtn ${on ? 'on' : ''}`}
      data-cue="ui_click"
      data-hud="airflow"
      aria-pressed={on}
      aria-label="Airflow lens"
      title="Airflow lens (A): see how air crosses the case and where it heats up"
      onClick={() => {
        airflowLens.value = !airflowLens.value;
      }}
    >
      <Icon name="fan" size={14} />
      <span class="hide-narrow">Airflow</span>
    </button>
  );
}

/** The network lens switch (once there is a network to light): dims the room and lights the path data takes, from the plan's wall plate to the router and down the LAN lead (the N key does the same). */
export function NetLensButton({ s }: { s: Snapshot }): JSX.Element | null {
  const on = networkLens.value;
  if (!on && !netLensReady(s)) {
    return null;
  }
  return (
    <button
      type="button"
      class={`invbtn ${on ? 'on' : ''}`}
      data-cue="ui_click"
      data-hud="netlens"
      aria-pressed={on}
      aria-label="Network lens"
      title="Network lens (N): see the path data takes, and which link is the slowest"
      onClick={() => {
        networkLens.value = !networkLens.value;
      }}
    >
      <Icon name="net" size={14} />
      <span class="hide-narrow">Network</span>
    </button>
  );
}

/** The almanac button: every kind of job, what it needs, its code and how to do it better. */
export function AlmanacButton(): JSX.Element {
  const open = almanacOpen.value;
  return (
    <button
      type="button"
      class={`invbtn ${open ? 'on' : ''}`}
      data-cue="ui_click"
      data-hud="almanac"
      aria-pressed={open}
      aria-label="Almanac"
      title="Almanac: every kind of job, its code and how to do it better"
      onClick={toggleAlmanac}
    >
      <Icon name="layers" size={14} />
      <span class="hide-narrow">Almanac</span>
    </button>
  );
}

/** The job log button: the jobs that ended and where each one's time went. */
export function LogButton(): JSX.Element {
  const open = logOpen.value;
  return (
    <button
      type="button"
      class={`invbtn ${open ? 'on' : ''}`}
      data-cue="ui_click"
      data-hud="joblog"
      aria-pressed={open}
      aria-label="Job log"
      title="Job log: the jobs that ended and where their time went"
      onClick={toggleLog}
    >
      <Icon name="clock" size={14} />
      <span class="hide-narrow">Log</span>
    </button>
  );
}

/** The OS button (once an OS is installed): resource monitor, job queue and apps. */
export function OsButton({ s }: { s: Snapshot }): JSX.Element | null {
  if (!s.os) {
    return null;
  }
  const open = osOpen.value;
  return (
    <button
      type="button"
      class={`invbtn ${open ? 'on' : ''}`}
      data-cue="ui_click"
      data-hud="os"
      aria-pressed={open}
      aria-label="Operating system"
      title="Operating system: resource monitor, job queue and apps"
      onClick={toggleOs}
    >
      <Icon name="cpu" size={14} />
      <span class="hide-narrow">OS</span>
    </button>
  );
}
