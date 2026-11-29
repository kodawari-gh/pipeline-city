// The receive side of the kernel's network driver (`nicdriver.ts`): the link check at the top of each turn and what happens to the next segment of the receive ring. The pieces are joined in
// the order the driver runs them: a piece may fall through into the next one.
import {
  JobState,
  KSLOT,
  KSLOT_BYTES,
  NET_KEY,
  NIC_FLAG_ABORT,
  NIC_REG,
  NIC_RX_HEAD_WORDS,
  NicRx,
  NicStatus,
  OS_SPOOL_MAP,
  PCH_REG,
  PchPhase,
} from '@/core/sim/memmap';
import { hdr, nk, rxSlot, word } from './nicasm';
import type * as asm from './nicasm';

/** The link: when it has just gone down, the receives in progress are lost and the ring is stale. */
export function linkCheck({ kd, jtEnd }: asm.NicDriverEnv): string[] {
  return [
    `  lw t0, ${NIC_REG.STATUS}(t4)`,
    `  andi t0, t0, ${NicStatus.Link}`,
    `  lw t1, ${nk('LINK')}(zero)`,
    `  sw t0, ${nk('LINK')}(zero)`,
    '  bne t0, zero, nc_up',
    '  beq t1, zero, nc_out', // it was down already
    `  li t0, ${kd}`,
    ...jtEnd('t1', 't0'),
    'nc_ab:',
    `  lw t2, ${KSLOT.STATE}(t0)`,
    `  li t3, ${JobState.Receiving}`,
    '  bne t2, t3, nc_abn',
    `  sw zero, ${KSLOT.STATE}(t0)`,
    `  lw t2, ${nk('JOBS')}(zero)`,
    '  addi t2, t2, -1',
    `  sw t2, ${nk('JOBS')}(zero)`,
    'nc_abn:',
    `  addi t0, t0, ${KSLOT_BYTES}`,
    '  bne t0, t1, nc_ab',
    `  lw t0, ${NIC_REG.RX_HEAD}(t4)`,
    `  sw t0, ${NIC_REG.RX_TAIL}(t4)`,
    '  j nc_out',
  ];
}

/** The next segment of the ring, and the slot of its job when the table has one. */
export function nextSegment(): string[] {
  return [
    `  lw t0, ${NIC_REG.RX_HEAD}(t4)`,
    `  lw t1, ${NIC_REG.RX_TAIL}(t4)`,
    '  beq t0, t1, nc_sp0',
    ...rxSlot('a2', 't1'), // a2 = the slot (header, then the payload)
    `  lw t0, ${word(NicRx.FLAGS)}(a2)`,
    `  andi t0, t0, ${NIC_FLAG_ABORT}`,
    '  bne t0, zero, nc_rst',
    `  lw a0, ${word(NicRx.KEY)}(a2)`,
    `  li t0, ${NET_KEY}`,
    '  or a0, a0, t0',
    '  call find_slot', // a0 = the job's slot, or 0
    '  bne a0, zero, nc_have',
  ];
}

/** The first segment of a job: it needs a free slot, room in the queue and in its spool area. */
export function findFreeSlot({ kd, jtEnd }: asm.NicDriverEnv): string[] {
  return [
    `  lw t0, ${word(NicRx.SEQ)}(a2)`,
    '  bne t0, zero, nc_drop', // the first segments were lost: the later ones cannot be taken, the sender goes back to the first
    `  li t0, ${kd}`,
    ...jtEnd('t1', 't0'),
    '  li a1, 0', // slots in use
    '  li a0, 0', // the first free one
    'nc_as:',
    `  lw t2, ${KSLOT.STATE}(t0)`,
    '  bne t2, zero, nc_au',
    '  bne a0, zero, nc_an',
    '  mv a0, t0',
    '  j nc_an',
    'nc_au:',
    '  addi a1, a1, 1',
    'nc_an:',
    `  addi t0, t0, ${KSLOT_BYTES}`,
    '  bne t0, t1, nc_as',
    '  beq a0, zero, nc_drop', // no free slot: the segment is lost, the sender sends it again after its timeout
    `  lw t2, ${hdr('QUEUE_SLOTS')}(s3)`,
    '  bge a1, t2, nc_drop', // the queue is at its bound
    `  lw t0, ${word(NicRx.COUNT)}(a2)`,
    `  lw t2, ${hdr('SPOOL_BLOCKS')}(s3)`,
    '  blt t2, t0, nc_drop', // the program is longer than a spool area: this job can never be taken
  ];
}

/** Open the free slot a0 for the job: its spool block, key and length, state Receiving. */
export function openSlot({ kd }: asm.NicDriverEnv): string[] {
  return [
    '  mv a3, a0',
    `  li t0, ${kd}`,
    '  sub t0, a3, t0',
    '  srli t0, t0, 6',
    '  slli t0, t0, 2',
    '  add t0, t0, s3',
    `  lw t1, ${4 * OS_SPOOL_MAP}(t0)`, // its first spool block (the top byte names the drive)
    `  sw t1, ${KSLOT.LBA}(a3)`,
    `  lw t0, ${word(NicRx.KEY)}(a2)`,
    `  li t1, ${NET_KEY}`,
    '  or t0, t0, t1',
    `  sw t0, ${KSLOT.KEY}(a3)`,
    `  lw t0, ${word(NicRx.TOTAL)}(a2)`,
    `  sw t0, ${KSLOT.LEN}(a3)`,
    `  sw zero, ${KSLOT.RESULT}(a3)`, // the segment it wants next: 0
    `  li t0, ${JobState.Receiving}`,
    `  sw t0, ${KSLOT.STATE}(a3)`,
    `  lw t0, ${nk('JOBS')}(zero)`,
    '  addi t0, t0, 1',
    `  sw t0, ${nk('JOBS')}(zero)`,
    '  j nc_seg',
  ];
}

/** A segment of a job the table has: taken only when it is the one the job wants. */
export function matchSegment(): string[] {
  return [
    'nc_have:',
    '  mv a3, a0',
    `  lw t0, ${KSLOT.STATE}(a3)`,
    `  li t1, ${JobState.Receiving}`,
    '  bne t0, t1, nc_late', // the job is whole already: a late copy of one of its segments
    'nc_seg:',
    `  li t0, ${PchPhase.OsIngest}`,
    `  sw t0, ${PCH_REG.PHASE}(s0)`,
    `  lw t0, ${word(NicRx.SEQ)}(a2)`,
    `  lw t1, ${KSLOT.RESULT}(a3)`,
    '  beq t0, t1, nc_write',
    '  j nc_ooo', // not the segment the job wants (an old copy that waited in the ring, or one that jumped ahead): not taken, and the acknowledgement says which one is. Never a restart: the copies of segment 0 a sender's timeouts leave behind would undo the job's progress
  ];
}

/** Write the segment's payload to the job's spool block; the last one queues the job. */
export function writeSegment({ spoolPort, seqAt }: asm.NicDriverEnv): string[] {
  return [
    'nc_write:',
    `  lw a1, ${KSLOT.LBA}(a3)`,
    '  add a1, a1, t0', // the job's spool block of this segment
    `  addi a2, a2, ${word(NIC_RX_HEAD_WORDS)}`, // the payload
    '  mv a0, s1',
    ...(spoolPort ? ['  call spool_port'] : []),
    '  call blk_write',
    `  addi a2, a2, ${-word(NIC_RX_HEAD_WORDS)}`,
    `  lw t0, ${KSLOT.RESULT}(a3)`,
    '  addi t0, t0, 1',
    `  sw t0, ${KSLOT.RESULT}(a3)`,
    `  lw t1, ${nk('GOT')}(zero)`,
    '  addi t1, t1, 1',
    `  sw t1, ${nk('GOT')}(zero)`,
    '  mv a1, t0', // the acknowledgement says which segment the job wants next
    `  lw t1, ${word(NicRx.COUNT)}(a2)`,
    '  bne t0, t1, nc_ack', // more to come: the slot stays Receiving
    // the last segment is in: the job joins the queue
    `  sw zero, ${KSLOT.RESULT}(a3)`,
    `  li t1, ${seqAt}`,
    '  lw t2, 0(t1)',
    '  addi t2, t2, 1',
    '  sw t2, 0(t1)',
    `  sw t2, ${KSLOT.SEQ}(a3)`,
    `  li t2, ${JobState.Queued}`,
    `  sw t2, ${KSLOT.STATE}(a3)`,
    '  j nc_ack',
  ];
}

/** The segments the job does not take: counted, then acknowledged with what it wants. Falls through into `nc_ack`. */
export function refusedCopies(): string[] {
  return [
    'nc_late:', // a copy of a segment of a job the kernel has whole: thrown away, and the acknowledgement says it has all
    `  lw a1, ${word(NicRx.COUNT)}(a2)`,
    '  j nc_dup',
    'nc_ooo:', // a segment the job does not want yet: thrown away, and the acknowledgement says which one it does
    `  lw a1, ${KSLOT.RESULT}(a3)`,
    'nc_dup:',
    `  lw t0, ${nk('DROPS')}(zero)`,
    '  addi t0, t0, 1',
    `  sw t0, ${nk('DROPS')}(zero)`,
  ];
}

/** A segment the kernel cannot take is counted; then the receive ring moves on to the next turn. */
export function nextTurn(): string[] {
  return [
    'nc_drop:', // a segment the kernel cannot take (no slot, no room, not the start of a job): lost
    `  lw t0, ${nk('DROPS')}(zero)`,
    '  addi t0, t0, 1',
    `  sw t0, ${nk('DROPS')}(zero)`,
    'nc_skip:', // the slot is read: the kernel's index moves on
    `  lw t0, ${NIC_REG.RX_TAIL}(t4)`,
    '  addi t0, t0, 1',
    `  sw t0, ${NIC_REG.RX_TAIL}(t4)`,
    '  j nc_rx',
  ];
}

/** The sender gave the transfer up: the job it was sending is not coming, so its slot is free. */
export function abortTransfer(): string[] {
  return [
    'nc_rst:',
    `  lw a0, ${word(NicRx.KEY)}(a2)`,
    `  li t0, ${NET_KEY}`,
    '  or a0, a0, t0',
    '  call find_slot',
    '  beq a0, zero, nc_skip',
    `  lw t0, ${KSLOT.STATE}(a0)`,
    `  li t1, ${JobState.Receiving}`,
    '  bne t0, t1, nc_skip',
    `  sw zero, ${KSLOT.STATE}(a0)`,
    `  lw t0, ${nk('JOBS')}(zero)`,
    '  addi t0, t0, -1',
    `  sw t0, ${nk('JOBS')}(zero)`,
    '  j nc_skip',
  ];
}
