// The tutorial's first two chapters: build the machine, then the first jobs (see tutorial.ts).

import type { StepDef } from './tutorialTypes';
import {
  CABLES,
  OS_RAM_KB,
  cheapestCpu,
  coolerFanSpots,
  cpuFanFitted,
  fitsGeneralStep,
  invOf,
} from './tutorialQueries';
import {
  BROKE,
  INVENTORY_ID,
  installTargets,
  plugTarget,
  swapTargets,
  whenAffordable,
  whileSwapQueued,
} from './tutorialTargets';

export const WORKSHOP_STEPS: StepDef[] = [
  {
    id: 'welcome',
    chapter: null,
    title: 'Welcome',
    flag: null,
    text: 'Welcome to Pipeline City! This tiny workshop is yours now. Clients will bring you jobs on little USB sticks called keys. Your machine does each job and you get paid. First things first: you need a machine! Open the inventory (the box at the bottom) and drag the parts onto the board.',
    targets: () => [INVENTORY_ID],
  },
  {
    id: 'cpu',
    chapter: 'Build',
    title: 'Install the processor',
    flag: 'cpuInstalled',
    text: 'Every computer has a brain. This one is called the processor, or CPU, and it does all the thinking, one tiny step at a time. Drag it onto the big square socket on the board.',
    targets: installTargets('cpu'),
  },
  {
    id: 'cooler',
    chapter: 'Build',
    title: 'Install the heatsink',
    flag: 'coolerInstalled',
    text: 'Thinking is hot work! The CPU gets toasty while it runs, so it needs a heatsink: a block of metal fins that soaks up the heat. Drag the heatsink onto the processor.',
    targets: (s) => {
      const items = invOf(s, 'cooler');
      return [INVENTORY_ID, ...items.map((i) => `inv:${i.id}`), ...items.flatMap((i) => i.freeSlots)];
    },
  },
  {
    id: 'fan',
    chapter: 'Build',
    title: 'Clip on the fan',
    flag: null,
    done: (s, p) => p.poweredOn || cpuFanFitted(s),
    text: 'Fins alone cool slowly. A fan blows air through them and carries the heat away much faster. Drag the fan onto the heatsink.',
    targets: (s) => {
      const items = invOf(s, 'fan'),
        spots = coolerFanSpots(s);
      return [
        INVENTORY_ID,
        ...items.map((i) => `inv:${i.id}`),
        ...items.flatMap((i) => i.freeSlots.filter((x) => spots.includes(x))),
      ];
    },
  },
  {
    id: 'ram',
    chapter: 'Build',
    title: 'Install the memory',
    flag: 'ramInstalled',
    text: 'Now a desk to work on. Memory (RAM) is where the machine keeps a job while it works on it. Small or slow memory makes the brain sit around waiting. Drag the memory stick into a long slot next to the processor.',
    targets: installTargets('ram'),
  },
  {
    id: 'psu',
    chapter: 'Build',
    title: 'Install the power supply',
    flag: 'psuInstalled',
    text: "Time for some energy! The power supply is the machine's battery pack: it feeds electricity to every other part. Drag it into the bay below the board.",
    targets: installTargets('psu'),
  },
  {
    id: 'monitor',
    chapter: 'Build',
    title: 'Install the monitor',
    flag: 'monitorInstalled',
    text: 'A screen lets you see what your machine is up to, from its first wake-up to the finished answer. Drag the monitor onto the display bay.',
    targets: installTargets('display'),
  },
  {
    id: 'cables',
    chapter: 'Build',
    title: 'Plug in the four cables',
    flag: null,
    done: (s, p) => CABLES.every((c) => (c.flag ? p[c.flag] : !s.cables.some((y) => y.id === c.id && !y.connected))), // the fan cable counts once the cooler it belongs to is on (else it is not listed)
    text: "Parts need wires to talk to each other. Main power and processor power carry energy from the power supply to the board. The fan cable lets the board spin the heatsink's fan: without it the CPU runs hot. The video cable carries pictures from the board to the monitor. Drag the lit cable plug to its socket, four cables in all.",
    // One cable at a time, and only its two ends (plug and socket), not the whole device around it.
    targets: (s) => {
      const c = CABLES.find((x) => s.cables.find((y) => y.id === x.id)?.connected !== true);
      return c ? [`cable.${c.id}`] : [];
    },
  },
  // The two cords from the wall: the machine has no power without its cord, the screen stays dark without its own.
  {
    id: 'wall',
    chapter: 'Build',
    title: 'Plug in to the wall',
    flag: 'mainsConnected',
    text: 'One last thing: electricity! The machine and its screen each have a power cord, and both lie loose by the wall socket under the desk. Drag each plug into a hole in the socket. Tip: the lightning button shows the power lens, a map of where the power goes.',
    // the PC's cord first, then the monitor's: one plug at a time
    targets: (s) => {
      const c = ['pcmains', 'monmains'].find((id) => s.cables.find((y) => y.id === id)?.connected !== true);
      return c === undefined ? [] : [`cable.${c}`, 'socket'];
    },
  },
  {
    id: 'plugKey',
    chapter: 'First jobs',
    title: 'Plug in a client key',
    flag: 'firstKeyPlugged',
    text: 'Your first client has arrived! Jobs come on USB keys, a bit like a letter in an envelope. Plugging one in wakes the machine up: it checks itself, then reads the job off the key. Drag the key from the tray into the USB port.',
    targets: (s, drag) => plugTarget(s, drag, s.tray[0]),
  },
  {
    id: 'watch',
    chapter: 'First jobs',
    title: 'Watch it work',
    flag: 'firstKeyEjected',
    text: 'The machine does the job and writes the answer back onto the key. Every second it sits idle is money lost! Watch the monitor. When the job is done the key pops out, you get paid and the machine goes back to sleep.',
    targets: () => ['monitor'],
  },
  // ---- the three numbers at the top: explained once, with the game held, right after the first pay ----
  {
    id: 'money',
    chapter: 'First jobs',
    title: 'Your first pay',
    flag: null,
    ack: true,
    text: 'You just got paid! Look at the top left: that number is your money. Every delivered key adds to it. Money buys better parts, and better parts earn even more money.',
    targets: () => ['hud:money'],
  },
  {
    id: 'reputation',
    chapter: 'First jobs',
    title: 'Your reputation',
    flag: null,
    ack: true,
    text: 'The star next to it is your reputation. Clients love quick answers: serve them fast and it climbs, keep them waiting and it drops. A good reputation brings more clients, and better paid jobs.',
    targets: () => ['hud:reputation'],
  },
  {
    id: 'level',
    chapter: 'First jobs',
    title: 'Your level',
    flag: null,
    ack: true,
    text: 'At the top centre is your level. Each delivered job adds to your client base, and when the bar fills you level up: new parts and new kinds of jobs unlock. Click it any time to peek at what is coming.',
    targets: () => ['hud:level'],
  },
  {
    id: 'cycle',
    chapter: 'First jobs',
    title: 'Next job: plug the next key',
    flag: 'firstManualCycle',
    text: 'With no operating system, the machine only looks at the USB port when it wakes up, so every job needs a fresh start. Plug in the next key and it starts again by itself.',
    targets: (s, drag) => (!s.plugged && s.tray[0] ? plugTarget(s, drag, s.tray[0]) : []),
  },
  {
    id: 'spend',
    chapter: 'First jobs',
    title: 'Spend your first money',
    flag: 'firstPurchase',
    text: `You have coins to spend! Better parts finish jobs sooner, and sooner means more money. Open the Shop and buy a processor upgrade. It lands in your inventory.${
      BROKE
    }`,
    // The Shop, not the processor on the board: the cooler sits on top of it and takes the click.
    targets: whenAffordable(cheapestCpu, (s) => {
      const buy = cheapestCpu(s);
      return ['hud:shop', ...(buy === null ? [] : [`buy:${buy}`])];
    }),
  },
  // ---- storage and the OS ----
  {
    id: 'fit',
    chapter: 'First jobs',
    title: 'Fit your new part',
    flag: null,
    done: (s) => !s.inventory.some((i) => fitsGeneralStep(s, i)),
    text: `Your new part is waiting in the inventory. Drag it onto its socket and the machine swaps it in for you, waiting for a running job to finish first. Heads up: the operating system will need ${OS_RAM_KB}K of memory.`,
    targets: whileSwapQueued((s) => swapTargets(s.inventory.filter((i) => fitsGeneralStep(s, i)))),
  },
];
