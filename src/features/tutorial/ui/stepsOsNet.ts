// The tutorial's last two chapters: the operating system, then the network (see tutorial.ts).

import type { StepDef } from './tutorialTypes';
import {
  OS_PHASES,
  OS_RAM_BYTES,
  hasBigRam,
  hasJack,
  ingested,
  invOf,
  ownsBiggerCase,
  ownsJackBoard,
  ownsOs,
  ownsRouter,
  ownsStorage,
  ramShort,
} from './tutorialQueries';
import {
  BROKE,
  installTargets,
  levelMeter,
  plugTarget,
  swapTargets,
  whenAffordable,
  whileSwapQueued,
} from './tutorialTargets';

const OS_STEPS: StepDef[] = [
  {
    id: 'reachLevel3',
    chapter: 'The OS',
    title: 'Grow your client base',
    flag: null,
    done: (s) => s.level.level >= 3 || ownsStorage(s) || Boolean(s.os),
    text: 'Every job you deliver adds to your client base, and your level grows with it. Higher levels bring more clients and better pay, though clients wait less. The OS opens at Level 3 and the network at Level 4. Keep delivering jobs, and hover the speed button at the top right to speed up the waiting.',
    // Waiting means serving: the next key is lit (then the port while it is dragged), so the player is never left wondering what to do.
    targets: (s, drag) => (s.plugged || !s.tray[0] ? [] : plugTarget(s, drag, s.tray[0])),
    meter: levelMeter,
  },
  {
    id: 'buyDrive',
    chapter: 'The OS',
    title: 'Buy a drive',
    flag: null,
    done: (s) => ownsStorage(s),
    text: `A computer needs somewhere to keep its software, like a bookshelf for its brain. That is a drive. An HDD is slow and cheap, an SSD is faster. Click the drive bay and buy the HDD.${
      BROKE
    }`,
    targets: whenAffordable('hdd0', () => ['bay', 'buy:hdd0']),
  },
  {
    id: 'drive',
    chapter: 'The OS',
    title: 'Install the drive',
    flag: 'storageInstalled',
    text: "The drive's speed decides how quickly the machine wakes up later. Drag the drive onto a free drive bay.",
    targets: whileSwapQueued(installTargets('storage')),
  },
  {
    id: 'buyRam',
    chapter: 'The OS',
    title: 'More memory first',
    flag: null,
    done: (s) => !ramShort(s) || hasBigRam(s) || ownsOs(s),
    text: `The operating system does not run from the drive alone: while it works it lives in memory, like a manager who needs a big desk. Your starter stick is too small: the OS wants ${OS_RAM_BYTES / 1024}K. Click the memory stick on the board and buy the bigger one.${BROKE}`,
    targets: whenAffordable('ram1', (s) => [
      ...s.devices
        .filter((d) => d.kind === 'ram')
        .map((d) => d.slot)
        .slice(0, 1),
      'buy:ram1',
    ]),
  },
  {
    id: 'fitRam',
    chapter: 'The OS',
    title: 'Fit the bigger memory',
    flag: null,
    done: (s) => !ramShort(s) || ownsOs(s),
    text: 'Drag the new memory stick onto the old one. The machine swaps it in for you, waiting for a running job to finish first.',
    targets: whileSwapQueued((s) => swapTargets(invOf(s, 'ram'))),
  },
  {
    id: 'buyOs',
    chapter: 'The OS',
    title: 'Buy an operating system',
    flag: null,
    done: (s) => ownsOs(s),
    text: `An operating system (OS) is the machine's manager. It keeps the computer awake and busy, so it does not need a fresh start for every job. Click the drive bay again and buy the OS.${
      BROKE
    }`,
    targets: whenAffordable('os1', () => ['bay', 'buy:os1']),
  },
  {
    id: 'os',
    chapter: 'The OS',
    title: 'Install the OS on the drive',
    flag: 'osInstalled',
    text: 'The OS gets written onto the drive, which is where the machine wakes up from. Drag the OS onto the drive.',
    targets: whileSwapQueued(installTargets('os')),
  },
  {
    id: 'bootOs',
    chapter: 'The OS',
    title: 'Boot from the drive',
    flag: null,
    done: (s) => OS_PHASES.has(s.phase) || s.progress.firstOsJob,
    text: 'Now wake the machine from its drive! The monitor shows the start-up text and what the OS is doing. A faster drive wakes up sooner. Press the power button and wait for the OS.',
    targets: () => ['power'],
  },
  {
    id: 'osIngest',
    chapter: 'The OS',
    title: 'Plug in a key',
    flag: null,
    done: (s, p) => ingested(s) || p.firstOsJob,
    text: 'The OS reads the job onto the drive and works on it with no restart. The key just has to stay in the port while it does. Drag a client key into the USB port and leave it there.',
    targets: (s, drag) => (s.plugged ? [`key:${s.plugged.id}`] : plugTarget(s, drag, s.tray[0])),
  },
  {
    id: 'osPaid',
    chapter: 'The OS',
    title: 'Wait for the result',
    flag: 'firstOsJob',
    text: 'The OS runs the job and writes the answer onto the key. It pops out by itself and you get paid. The machine stays on and takes the next key as soon as you plug it in. Watch the monitor to see what the OS is doing.',
    targets: () => ['monitor'],
  },
];

/** The network lesson (docs/NETWORK.md): an internet plan, a router, a port, a cable. */
const NETWORK_STEPS: StepDef[] = [
  {
    id: 'reachLevel4',
    chapter: 'The network',
    title: 'Time to go online',
    flag: null,
    done: (s) => s.level.level >= 4 || s.progress.ispBought || ownsRouter(s),
    text: 'Clients are tired of carrying USB sticks around! From Level 4 they can send you jobs over the internet instead. Keep delivering jobs until your level reaches 4.',
    targets: (s, drag) => (s.plugged || !s.tray[0] ? [] : plugTarget(s, drag, s.tray[0])),
    meter: levelMeter,
  },
  {
    id: 'buyIsp',
    chapter: 'The network',
    title: 'Buy an internet plan',
    flag: 'ispBought',
    text: `Going online takes three things: an internet plan, a router, and a network port on your board. First the plan. It decides how fast jobs travel and how many clients can send you work at once. Open the Shop and buy the Basic DSL plan.${
      BROKE
    }`,
    targets: whenAffordable('isp1', () => ['hud:shop', 'buy:isp1']),
  },
  {
    id: 'buyRouter',
    chapter: 'The network',
    title: 'Buy a router',
    flag: null,
    done: (s, p) => p.routerInstalled || ownsRouter(s),
    text: `Now the router: the little box that connects your workshop to the internet. It has its own power, so it stays on even when your computer is off. Open the Shop and buy one.${
      BROKE
    }`,
    targets: whenAffordable('router1', () => ['hud:shop', 'buy:router1']),
  },
  {
    id: 'placeRouter',
    chapter: 'The network',
    title: 'Place the router',
    flag: 'routerInstalled',
    text: 'Put the router in its spot next to the monitor. You can do this while the machine is running. Drag it from the inventory to the lit spot.',
    targets: (s) => [
      ...invOf(s, 'router').map((i) => `inv:${i.id}`),
      ...invOf(s, 'router').flatMap((i) => i.freeSlots),
    ],
  },
  {
    id: 'buyCase',
    chapter: 'The network',
    title: 'A bigger case',
    flag: null,
    done: (s) => ownsBiggerCase(s) || ownsJackBoard(s),
    text: `Your starter board has no network port, like a laptop with no socket for the cable. The Basic board has one, but it is bigger than your little Mini tower, and a board has to fit its case. First a roomier case. A case can only be changed while the machine is switched off, so press the power button first, then open the Shop and buy the Micro tower.${
      BROKE
    }`,
    // The machine is still running from the OS lesson: the power button first, then the Shop.
    targets: (s) => (s.powered ? ['power'] : whenAffordable('case1', () => ['hud:shop', 'buy:case1'])(s)),
  },
  {
    id: 'fitCase',
    chapter: 'The network',
    title: 'Fit the new case',
    flag: null,
    done: (s) => s.caseTier >= 1 || ownsJackBoard(s),
    text: 'Drag the new case onto your old one. Your board and all your parts move into it by themselves.',
    targets: whileSwapQueued((s) => swapTargets(invOf(s, 'case'))),
  },
  {
    id: 'buyBoard',
    chapter: 'The network',
    title: 'A board with a network port',
    flag: null,
    done: (s) => ownsJackBoard(s),
    text: `Now the board itself. The Basic board has a network port, and all your parts carry over to it. A board can only be bought while the machine is switched off, so keep it off, then open the Shop and buy it.${
      BROKE
    }`,
    // The machine may still be running (an old save): the power button first, then the Shop.
    targets: (s) => (s.powered ? ['power'] : whenAffordable('board1', () => ['hud:shop', 'buy:board1'])(s)),
  },
  {
    id: 'fitBoard',
    chapter: 'The network',
    title: 'Fit the new board',
    flag: null,
    done: (s) => hasJack(s),
    text: 'Drag the new board onto the old one. The machine switches off for a moment to swap it, moves your parts over, and starts again by itself. If a job is running it waits for the job to finish first.',
    targets: whileSwapQueued((s) => swapTargets(invOf(s, 'board'))),
  },
  {
    id: 'plugLan',
    chapter: 'The network',
    title: 'Plug in the network cable',
    flag: 'lanConnected',
    text: 'The ethernet cable joins the router to your machine. Drag its loose end from the router to the network port on the board. Unlike the other cables, this one can be plugged in while the machine is running.',
    targets: () => ['cable.lan'],
  },
  {
    id: 'linkUp',
    chapter: 'The network',
    title: 'Bring the link up',
    flag: 'linkUp',
    text: 'The operating system brings the connection up by itself once everything is in place. Give it a moment: the router lights up when the link is ready.',
    targets: (s) => (s.powered ? ['router'] : ['power']),
  },
  {
    id: 'firstNetJob',
    chapter: 'The network',
    title: 'Your first online job',
    flag: 'firstNetJob',
    text: 'Jobs now download in the background, the OS runs them one at a time, and the answers are sent back by themselves. You get paid on delivery. No more plugging in keys: just watch the monitor and wait for the first one.',
    targets: () => ['monitor'],
  },
  {
    id: 'done',
    chapter: null,
    title: 'Workshop open',
    flag: null,
    text: 'The workshop runs itself now. Clients send jobs over the internet and the results go back by themselves, so USB keys have stopped arriving. If the power drops, waiting jobs are kept safe on the drive. From here on it is up to you: faster plans, routers and network cards make the workshop quicker, and heavier jobs pay better.',
    targets: () => [],
  },
];

export const OS_NET_STEPS: StepDef[] = [...OS_STEPS, ...NETWORK_STEPS];
