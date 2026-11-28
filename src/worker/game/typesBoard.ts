// Snapshot shapes of the board: its parts, slots, cables, the pipeline stages, the shop and the inventory. types.ts re-exports them.

import type { BoardFeatures, CableId, DeviceKind, SlotType } from '../../features/board/sim';

export interface DeviceSnap {
  id: string;
  spec: string;
  kind: DeviceKind;
  name: string;
  /** Board slot id it sits in (e.g. "dimm1"); the renderer places it by this. */
  slot: string;
  burnt: boolean;
  requestedClock: number | null;
  effectiveClock: number;
  tempC: number;
  powerW: number;
  throttle: number;
  unstable: boolean;
  /** 0 to 1: how fast the card's own fans turn (graphics and neural cards; the sim's, from the card's heat). */
  fan: number;
}

/** The board VRM's live state (docs/VRM.md). */
export interface VrmSnap {
  phases: number;
  ampsPerPhase: number;
  /** Component quality as ripple 0..1 (lower is better). */
  ripple: number;
  tempC: number;
  /** CPU current demand over the phases' rating; above 1 the VRM is overloaded. */
  loadRatio: number;
  efficiency: number;
  /** VRM thermal factor in [0.8, 1] applied to the CPU clock. */
  throttle: number;
  unstable: boolean;
  /** The VRM burnt out: the board is dead. */
  burnt: boolean;
  /** Chance per busy tick of a voltage-droop crash. */
  errProb: number;
  /** Heat the VRM makes right now (its conversion loss), W. */
  heatW: number;
  throttleC: number;
  unstableC: number;
  damageC: number;
  /** Installed VRM heatsink device id, or null. */
  sinkDeviceId: string | null;
}

/** The air of one area of the case (board/sim/airflow.ts): `north` (processor, memory, regulators), `cards` (the PCIe cards), `bay` (the drives). */
interface AirZoneSnap {
  id: 'north' | 'cards' | 'bay';
  /** 0 to 1: how well the area is ventilated against the case with every fan turning (1 = as designed; 0 = no air moves). */
  flow: number;
  /** Case-fan equivalents cooling the area (CASE_FAN_K W/C each, to every part in it). */
  fans: number;
  /** How much warmer the area's air is than the room, from the cards, C. */
  riseC: number;
}

/** The motherboard: tier, features, only the slots it has, the VRM and its heatsink. */
export interface BoardSnap {
  tier: number;
  name: string;
  /** The PC case it sits in (docs/BOARD.md "Cases"): tier, name, the form factor of the biggest board it holds. */
  caseTier: number;
  caseName: string;
  caseForm: string;
  /** Dead board: replace it by buying a board of the same or a higher tier. */
  burnt: boolean;
  features: BoardFeatures;
  slots: SlotSnap[];
  vrm: VrmSnap;
  vrmSink: DeviceSnap | null;
  /** The memory regulator and its heatsink (same shape; its load is the DIMMs' current over 1.2 V). */
  ramVrm: VrmSnap;
  ramSink: DeviceSnap | null;
  /** The case's air by area, last tick. */
  air: AirZoneSnap[];
  /**
   * The liquid loop (a liquid cooler with a radiator): the coolant's temperature, the heat the radiator gives to the air now (W) and its side of the case,
   * the pump's flow (0..1) and the water going to (`hotC`) and coming back from (`coldC`) the radiator. Null with no loop.
   */
  loop: { coolantC: number; rejectW: number; side: 'front' | 'top'; flow: number; hotC: number; coldC: number } | null;
}

/** One pipeline stage occupant (IF ID EX MEM WB), for the renderer. See docs/RENDER.md. */
export interface StageSnap {
  /** 0 empty, 1 instruction, 2 bubble (SlotKind). */
  kind: number;
  /** Dynamic instruction id (-1 if empty or bubble). */
  id: number;
  /** Mnemonic ("lw"), "" unless kind is 1. */
  op: string;
  /** Full disassembly ("lw a0, 4(sp)"), "" unless kind is 1. */
  text: string;
  /** Bubble cause (Cause: 0 none, 1 load, 2 data, 3 flush, 4 struct). */
  cause: number;
  /** Held this cycle (hazard stall or cache freeze). */
  stalled: boolean;
}

export interface PurchaseSnap {
  id: string;
  name: string;
  kind: DeviceKind | 'board' | 'case' | 'os' | 'router' | 'isp';
  price: number;
  affordable: boolean;
  /** Set if the board would refuse it right now (e.g. PSU too small, no slot). */
  blocked?: string;
  /** A planned tier that cannot be bought yet (locked in the shop). */
  later?: boolean;
  /** Set while the player level is below the item's unlock level (campaign only): show a greyed tile "Level N". */
  locked?: { level: number; name: string };
  description?: string;
}

/** A part you own but have not installed. */
export interface InventorySnap {
  /** Inventory item id (what `install` takes). */
  id: string;
  spec: string;
  kind: DeviceKind | 'board' | 'case' | 'os' | 'router';
  name: string;
  /** Free slot ids it fits right now (drop targets). For a board item: ["board"], for a case item ["case"]; for an OS: the storage slots it can go on. */
  freeSlots: string[];
  /** Occupied slot ids it could be swapped into (the old part returns to the inventory). */
  swapSlots: string[];
  /** There is at least one valid target and the machine is off. */
  installable: boolean;
  /** Why not (first reason), when there is no valid target or the machine is on. */
  reason?: string | undefined;
  /** What selling this spare returns now (`SELL_RATE` of its price; 0 in the sandbox, where money means nothing). */
  sellPrice?: number;
}

export interface SlotSnap {
  id: string;
  type: SlotType;
  /** A fan spot's fan size, mm (a case mount, a heatsink's spot). */
  size?: number;
  /** Installed device instance id, or null if empty. */
  deviceId: string | null;
}

export interface CableSnap {
  id: CableId;
  name: string;
  connected: boolean;
  /** Why it cannot be plugged in right now (its source part is missing). */
  blocked?: string;
}
