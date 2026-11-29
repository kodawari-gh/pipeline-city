// The transmit side of the kernel's network driver (`nicdriver.ts`): reclaim the slots the NIC has sent, acknowledge a segment, and send the results of the network jobs that have finished.
import {
  JobState,
  KSLOT,
  KSLOT_BYTES,
  NIC_REG,
  NIC_STAMP_SHIFT,
  NIC_TX_AT,
  NIC_TX_HEAD_WORDS,
  NIC_TX_SLOT_BYTES,
  NIC_TX_SLOTS,
  NicRx,
  NicTx,
  NicTxSlot,
  PCH_RESULT_WORDS,
} from '@/core/sim/memmap';
import { nk, txSlot, word } from './nicasm';
import type * as asm from './nicasm';

/** Give back the transmit slots the NIC has sent (every turn: the acknowledgements below need free slots). */
export function reclaimSlots(): string[] {
  return [
    `  lw t0, ${nk('TXC')}(zero)`,
    `  lw t1, ${NIC_REG.TX_HEAD}(t4)`,
    'nc_rc:',
    '  beq t0, t1, nc_rd',
    ...txSlot('t2', 't0'), // t2 = the slot
    `  lw t3, ${word(NicTxSlot.NWORDS)}(t2)`,
    '  beq t3, zero, nc_rf', // an acknowledgement carries no job
    `  lw a0, ${word(NicTxSlot.ARG)}(t2)`, // the job table slot the result came from
    `  lw t3, ${KSLOT.STATE}(a0)`,
    `  addi t3, t3, ${-JobState.Sending}`,
    '  bne t3, zero, nc_rf',
    `  sw zero, ${KSLOT.STATE}(a0)`, // the NIC has the result: the job's slot is free
    `  lw t3, ${nk('JOBS')}(zero)`,
    '  addi t3, t3, -1',
    `  sw t3, ${nk('JOBS')}(zero)`,
    'nc_rf:',
    `  sw zero, ${word(NicTxSlot.STATUS)}(t2)`,
    '  addi t0, t0, 1',
    '  j nc_rc',
    'nc_rd:',
    `  sw t0, ${nk('TXC')}(zero)`,
  ];
}

/**
 * The acknowledgement (a1 = the next segment wanted, a2 = the slot with the key): a packet with no result words in the next transmit slot, then the doorbell. With the ring full it is not sent:
 * the next one says the same and more.
 */
export function acknowledge(): string[] {
  return [
    'nc_ack:',
    `  lw t0, ${NIC_REG.TX_TAIL}(t4)`,
    `  lw t1, ${nk('TXC')}(zero)`,
    '  sub t2, t0, t1',
    `  li t3, ${NIC_TX_SLOTS}`,
    '  bge t2, t3, nc_skip',
    ...txSlot('t1', 't0'), // t1 = the slot
    `  lw t3, ${word(NicRx.KEY)}(a2)`,
    `  sw t3, ${word(NicTxSlot.KEY)}(t1)`,
    `  sw zero, ${word(NicTxSlot.NWORDS)}(t1)`,
    `  lw t3, ${word(NicRx.FLAGS)}(a2)`, // the segment's stamp (above the flags) goes back in the acknowledgement, with the segment wanted below it
    `  srli t3, t3, ${NIC_STAMP_SHIFT}`,
    `  slli t3, t3, ${NIC_STAMP_SHIFT}`,
    '  or t3, t3, a1',
    `  sw t3, ${word(NicTxSlot.ARG)}(t1)`,
    `  li t3, ${NicTx.Ready}`,
    `  sw t3, ${word(NicTxSlot.STATUS)}(t1)`,
    '  addi t0, t0, 1',
    `  sw t0, ${NIC_REG.TX_TAIL}(t4)`,
    '  j nc_skip',
  ];
}

/** Find the next finished network job (only while the table holds a network job). Falls through into the packet of `sendResult`. */
export function findResult({ kd, jtEnd }: asm.NicDriverEnv): string[] {
  return [
    'nc_sp0:',
    `  lw t1, ${nk('JOBS')}(zero)`,
    '  beq t1, zero, nc_out',
    'nc_sp:',
    `  lw t0, ${NIC_REG.TX_TAIL}(t4)`,
    `  lw t1, ${nk('TXC')}(zero)`,
    '  sub t2, t0, t1', // slots in use
    `  li t3, ${NIC_TX_SLOTS}`,
    '  bge t2, t3, nc_out', // the ring is full: the next pass
    `  li a3, ${kd}`,
    ...jtEnd('a2', 'a3'),
    'nc_q:',
    `  lw t2, ${KSLOT.STATE}(a3)`,
    `  li t3, ${JobState.Result}`,
    '  bne t2, t3, nc_qn',
    `  lw t2, ${KSLOT.KEY}(a3)`,
    '  bge t2, zero, nc_qn', // a USB job: its result goes onto the key
  ];
}

/** Write the result of the job in a3 into the transmit slot of the tail t0 and ring the doorbell. Ends the routine when the table has no more. */
export function sendResult(): string[] {
  return [
    // t0 = the tail. The kernel drops the packet into the slot with plain stores.
    `  andi t1, t0, ${NIC_TX_SLOTS - 1}`,
    `  li t3, ${NIC_TX_SLOT_BYTES}`,
    '  mul t1, t1, t3',
    `  li t3, ${NIC_TX_AT}`,
    '  add t1, t1, t3', // t1 = the slot
    '  slli t2, t2, 1',
    '  srli t2, t2, 1', // the key without the network bit
    `  sw t2, ${word(NicTxSlot.KEY)}(t1)`,
    `  li t3, ${PCH_RESULT_WORDS}`,
    `  sw t3, ${word(NicTxSlot.NWORDS)}(t1)`,
    `  sw a3, ${word(NicTxSlot.ARG)}(t1)`,
    `  addi a0, a3, ${KSLOT.RESULT}`,
    `  addi a1, t1, ${word(NIC_TX_HEAD_WORDS)}`,
    `  addi t3, a0, ${word(PCH_RESULT_WORDS)}`,
    'nc_cp:',
    '  lw t2, 0(a0)',
    '  sw t2, 0(a1)',
    '  addi a0, a0, 4',
    '  addi a1, a1, 4',
    '  bne a0, t3, nc_cp',
    `  li t2, ${NicTx.Ready}`,
    `  sw t2, ${word(NicTxSlot.STATUS)}(t1)`,
    `  li t2, ${JobState.Sending}`,
    `  sw t2, ${KSLOT.STATE}(a3)`,
    `  lw t2, ${nk('SENT')}(zero)`,
    '  addi t2, t2, 1',
    `  sw t2, ${nk('SENT')}(zero)`,
    '  addi t0, t0, 1',
    `  sw t0, ${NIC_REG.TX_TAIL}(t4)`, // the doorbell: the NIC reads the slot
    '  j nc_sp',
    'nc_qn:',
    `  addi a3, a3, ${KSLOT_BYTES}`,
    '  bne a3, a2, nc_q',
    'nc_out:',
    '  jalr zero, s2, 0',
  ];
}
