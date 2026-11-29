// Snapshot shapes of the network: the link, transfers, the transport and the NIC. types.ts re-exports them.

import type { Binding } from '../../features/network/sim';
import type { KeySnap } from './typesJobs';

export type LinkState = 'no-device' | 'no-cable' | 'no-os' | 'link-up' | 'saturated' | 'down';

export interface TransferSnap {
  jobId: number;
  label: string;
  dir: 'down' | 'up';
  totalMB: number;
  doneMB: number;
  percent: number;
  etaTicks: number;
  /** Transfers are RAM: lost on power loss (the spooled job is not). */
  persisted: false;
  /** A download's transport (docs/NETSTACK.md 3.7): the segments it has had acknowledged, its window and its resends. Absent for an upload. */
  flow?: FlowSnap;
}

/** One download's transport state. */
export interface FlowSnap {
  /** Segments in the job, the ones the kernel has acknowledged and the ones in flight now (sent, not yet acknowledged). */
  segs: number;
  acked: number;
  inflight: number;
  /** The window: the most segments it may have in flight (it opens as acknowledgements come and closes at a timeout). */
  window: number;
  /** Segments this download has sent again and timers that fired, since it started. */
  resent: number;
  timeouts: number;
  /** The timeout now, in ticks. */
  rto: number;
}

/** The transport and the NIC as numbers (docs/NETSTACK.md 3.7, 3.5). Not saved: a loaded game counts from zero. */
export interface NetStackSnap {
  /** Segments the senders put on the wire since the game started, the resends among them, the ones the wire lost and the timers that fired. */
  sent: number;
  resent: number;
  lost: number;
  timeouts: number;
  /** The chance a segment is lost on the way now, 0 to 1 (the plan, the router and a hot card, `Game.wireLoss`). */
  loss: number;
  /** The round trip the senders have measured to the machine, in ticks: smoothed, its mean deviation and the timeout they give. Null before the first answer (or after the link went down). */
  rtt: { srtt: number; rttvar: number; rto: number } | null;
  /** The NIC the cable is in: its packet buffer and rings, as the kernel's driver and the DMA engine leave them. */
  nic: NicStackSnap;
}

interface NicStackSnap {
  /** The kernel has set the NIC up (it is on). */
  enabled: boolean;
  /** Segments waiting in the chip's input FIFO, and its depth. */
  fifo: number;
  fifoSegs: number;
  /** Receive ring: slots the kernel has not read yet, of how many. Transmit ring: packets the NIC has not sent yet, of how many. */
  rxUsed: number;
  rxSlots: number;
  txUsed: number;
  txSlots: number;
  /** Counters since the NIC was last reset: segments taken into the ring, segments dropped (FIFO full), packets sent, words moved by DMA, interrupts raised (0 on OS 1 and 2, which poll; OS 3 and up take them). */
  rx: number;
  drops: number;
  tx: number;
  dmaWords: number;
  irqs: number;
}

/** The network block (docs/NETWORK.md "Snapshot"). */
export interface NetSnap {
  state: LinkState;
  reason: string | null;
  port: { kind: 'board' | 'nic' | null; deviceId: string | null; mbps: number };
  router: { id: string; name: string; mbps: number; clients: number; visual: string } | null;
  isp: { id: string; name: string; downMbps: number; upMbps: number; clients: number } | null;
  bandwidth: { downMbps: number; upMbps: number; clients: number; binding: Binding | null };
  transfers: TransferSnap[];
  /** Results read out of the kernel that wait for a client slot to be sent (the router's and plan's `clients` cap both directions). */
  uploadsWaiting: number;
  /** Jobs waiting at the ISP side, oldest first. */
  offers: KeySnap[];
  /** Jobs on the drive spool (queued, running, result or uploading), also while the OS is down. */
  spooled: KeySnap[];
  /** USB keys retired because the link has been up (sticky). */
  usbRetired: boolean;
  usbFallback: {
    state: 'off' | 'retired' | 'waiting' | 'fallback';
    deadTicks: number;
    startsIn: number | null;
    keyRateMul: number;
  };
  /** Retired keys lying in the USB tray (docs/NETWORK.md "Retired keys"). */
  retiredKeys: number;
  counters: { delivered: number; downloaded: number; uploaded: number; lost: number };
  /**
   * What the uplink port has carried since the game started, in Ethernet frames, like a NIC's statistics: `rx` received (the data of downloads, the acknowledgements
   * of uploads), `tx` sent. They only grow; the jacks' activity lights follow how fast (`network/render/jackleds.ts`). Not saved: a loaded game counts from 0.
   */
  frames: { rx: number; tx: number };
  /** The transport and the NIC (`NetStackSnap`). */
  stack: NetStackSnap;
}
