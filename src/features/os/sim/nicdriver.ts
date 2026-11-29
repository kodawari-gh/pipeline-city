// The kernel's network driver, in the toy ISA (docs/NETSTACK.md section 3). It sits in every OS tier's main loop and talks to the NIC (`network/sim/nic.ts`) the way a driver does: through the
// registers and two rings in RAM, never through the wire's own state.
//
//   receive   the NIC has DMA'd a segment of a job's program into the next slot of the receive ring. The driver finds the job's slot in the table (or opens one, state Receiving), writes the
//             segment's payload to the job's spool block with `blk_write`, and when the last one is in the job is queued like one that came in on a USB key. A segment that is not the next one the
//             job wants, a copy of one already taken, and a segment that finds no free slot are thrown away (counted): the sender goes back to the segment the acknowledgement names.
//   ack       for each segment of a known job the driver drops a packet with no result words into the transmit ring: the key and the next segment the job wants (a cumulative acknowledgement).
//             With the transmit ring full it sends none: the next one says the same and more. A segment with the abort flag (the sender gave up) frees the job's slot if it is still receiving.
//   transmit  a network job that has finished (state Result, the top bit of its key set) is put into the next transmit slot by the kernel's own stores: the key, the result words, status Ready.
//             Then the doorbell (`TX_TAIL`). The NIC reads the slot by DMA, sends it, and writes status Done back. The next pass reclaims the slot and frees the job's table slot.
//   link      a dead link ends every receive in progress (their slots are freed) and empties the ring: what the NIC had is stale.
//
// How the driver is reached depends on the tier. OS 1 and 2 run a job to the end with interrupts off (OS 1 has no privilege: a handler's stores would hit the memory protection of the job it
// interrupted), so they poll: `knic` runs on each pass of the kernel's loop, between jobs. OS 3 and up run with interrupts on (the timer), so the NIC's line is taken: the handler (`ktimer`, the
// kernel's one interrupt entry) only acknowledges the line and sets the flag `NICK.EV`, and the kernel's own context, the bottom half, runs `knic` when it finds the flag set. The flag is also set when
// a network job ends (a result to send) and once at boot. With no traffic the kernel never runs the driver.
// Calling convention: `knic` (call it with `ra`) keeps s0 (PCH base), s1 (the boot drive's port) and s3 (the OS header) and clobbers a0-a3, t0-t4, s2 and ra.
// The receive side is in `nicrx.ts`, the transmit side in `nictx.ts`.

import {
  NIC_AREA_END,
  NIC_BASE,
  NIC_REG,
  NIC_RX_AT,
  NIC_RX_SLOTS,
  NIC_TX_AT,
  NIC_TX_SLOTS,
  NICA,
  NicCtrl,
} from '@/core/sim/memmap';
import { nk } from './nicasm';
import type * as asm from './nicasm';
import {
  abortTransfer,
  findFreeSlot,
  linkCheck,
  matchSegment,
  nextSegment,
  nextTurn,
  openSlot,
  refusedCopies,
  writeSegment,
} from './nicrx';
import { acknowledge, findResult, reclaimSlots, sendResult } from './nictx';

/**
 * The lines for `kmain`: clear the driver's area, give the NIC its rings and turn it on. The NIC keeps its indexes across a restart of the kernel, so the kernel's side of each ring starts
 * where the NIC's side is. `irq`: the tier takes the NIC's interrupt: the NIC is switched off first (a line left over from the kernel that ran before is not taken into a half cleared area), it is
 * then switched on with its interrupts, and the flag is set so that the first pass of the loop looks at the rings and the link.
 */
export function nicInit(irq = false): string[] {
  return [
    ...(irq ? [`  li t4, ${NIC_BASE}`, `  sw zero, ${NIC_REG.CTRL}(t4)`] : []),
    `  li t0, ${NICA}`,
    `  li t1, ${NIC_AREA_END}`,
    'nc_zero:',
    '  sw zero, 0(t0)',
    '  addi t0, t0, 4',
    '  bne t0, t1, nc_zero',
    `  li t4, ${NIC_BASE}`,
    `  li t0, ${NIC_RX_AT}`,
    `  sw t0, ${NIC_REG.RX_BASE}(t4)`,
    `  li t0, ${NIC_RX_SLOTS}`,
    `  sw t0, ${NIC_REG.RX_SLOTS}(t4)`,
    `  li t0, ${NIC_TX_AT}`,
    `  sw t0, ${NIC_REG.TX_BASE}(t4)`,
    `  li t0, ${NIC_TX_SLOTS}`,
    `  sw t0, ${NIC_REG.TX_SLOTS}(t4)`,
    `  lw t0, ${NIC_REG.RX_HEAD}(t4)`,
    `  sw t0, ${NIC_REG.RX_TAIL}(t4)`,
    `  lw t0, ${NIC_REG.TX_HEAD}(t4)`,
    `  sw t0, ${NIC_REG.TX_TAIL}(t4)`,
    `  sw t0, ${nk('TXC')}(zero)`,
    ...(irq ? ['  li t0, 1', `  sw t0, ${nk('EV')}(zero)`] : []),
    `  li t0, ${irq ? NicCtrl.Enable | NicCtrl.RxIrq | NicCtrl.TxIrq | NicCtrl.LinkIrq : NicCtrl.Enable}`,
    `  sw t0, ${NIC_REG.CTRL}(t4)`,
  ];
}

/** The `knic` routine: one pass over the NIC's rings. The pieces run in this order and a piece may fall through into the next one. */
export function nicPoll(env: asm.NicDriverEnv): string[] {
  return [
    'knic:',
    '  mv s2, ra',
    `  li t4, ${NIC_BASE}`,
    'nc_rx:', // every turn of the receive loop starts here: a cable pulled in the middle of a ring ends the loop at the next segment
    ...linkCheck(env),
    'nc_up:',
    ...reclaimSlots(),
    ...nextSegment(),
    ...findFreeSlot(env),
    ...openSlot(env),
    ...matchSegment(),
    ...writeSegment(env),
    ...refusedCopies(),
    ...acknowledge(),
    ...nextTurn(),
    ...abortTransfer(),
    ...findResult(env),
    ...sendResult(),
  ];
}
