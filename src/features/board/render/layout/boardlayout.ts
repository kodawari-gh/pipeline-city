// Per-tier motherboard geometry (pure data, no Pixi). The CPU socket is the origin on every board, the rear I/O sits on the west
// edge and the power connectors on the east / top edges, as on a real board seen through the side glass of a case. Each tier is
// a different form factor with its own size and its own set of sockets: a socket a tier lacks is simply not there (no ghosts).
// The proportions are a real board's (about 22 units a millimetre): the socket about a third of the way in from the rear I/O, the
// memory sticks their real length in one bank beside it.
//
//   tier 0 Starter     mini-ITX-ish    1 DIMM, 1 PCIe, 2 SATA
//   tier 1 Basic       micro-ATX-ish   2 DIMM, 2 PCIe, 3 SATA, ethernet
//   tier 2 Mainstream  ATX             4 DIMM, 3 PCIe, 2 M.2, 4 SATA
//   tier 3 Enthusiast  E-ATX           8 DIMM (one bank), 4 PCIe, 3 M.2, 6 SATA, more of everything
//
// The chipset sits south-east of the CPU, below the memory: the DMI lanes drop from the CPU's south edge east of the PCIe slots' ends
// and step east onto it under the M.2 stack, the SATA lanes run east along the ports' rows, so no trace crosses a slot. USB comes from
// the CPU straight to the rear I/O.
//
// Memory is point-to-point: each stick has a lane in every row. The rows stack on the CPU's east edge and fan out along the sticks, as a real
// board's byte lanes do, so a stick takes its pins along its length (`memFrom` and `memLand`, see `wiring/memBus.ts`). The lanes of the nearer sticks carry
// zigzags between the CPU and the bank, so every lane is as long as the longest, and a lane dives to an inner layer under the sockets before its own.
//
// The parts: tierSpecs.ts (what each tier is made of), powerGeo.ts, memGeo.ts, southGeo.ts and extraGeo.ts place them; geoTypes.ts is the
// shape of the result and geoBase.ts holds the shared measures. Import from here.

import { HUB, IO_PLATE, IO_PORTS, R, must } from './geoBase';
import type { TierGeo } from './geoTypes';
import * as tiers from './tierSpecs';
import { bankWest, cpuVrm, memVrm, powerPlugs, sinkFans } from './powerGeo';
import { memBank } from './memGeo';
import { cell, headers, ioController, sataPorts } from './southGeo';
import { chips, decoupling, holesOf, patches, pcieSlots, topExtras } from './extraGeo';
import * as pins from './pins';

export type { TierGeo } from './geoTypes';
export { passiveRect } from './geoTypes';
export { BD_X, DIMM_H0, DIMM_W0, IO_PORTS, IO_X, SINK_FAN, SINK_FAN_RIM } from './geoBase';

export const ioPort = (id: string): pins.IoPort => {
  const port = IO_PORTS.find((p) => p.id === id);
  return must(port, 'io port');
};

/** The regulators, the memory bank under the memory's one, the power plugs and the sinks' fans. */
function powerAndMemory(s: tiers.Spec) {
  const cpu = cpuVrm(s),
    bank = { x0: bankWest(s, cpu.vrm), top0: s.bd.y + s.bank.top };
  const mem = memVrm(s, bank),
    plugs = powerPlugs(s, { cpu, mem });
  const fans = sinkFans(s, { cpu, mem, plugs, top0: bank.top0 });
  return { ...cpu, ...mem, ...memBank(s, bank), ...plugs, ...fans };
}

function build(s: tiers.Spec): TierGeo {
  const { ramFanX, ...power } = powerAndMemory(s);
  const sio = ioController(s),
    bat = cell(s),
    hdrY = s.bd.y + s.bd.h - 520;
  return {
    tier: s.tier,
    form: s.form,
    bd: s.bd,
    io: IO_PLATE,
    chip: s.chip,
    dmiX: pins.legRun(s.chip, 'n', { k: 6 }).reduce((a, p) => a + p[0], 0) / 6,
    hub: HUB, // 8 legs a side, 26 apart, centred on y 0: the CPU's four lanes on the east side, two per port on the west
    usb: s.usb,
    dp: s.dp,
    west: s.west,
    bat,
    ...power,
    ...pcieSlots(s.tier),
    // the M.2 2280 slots (pins.ts `M2_STICK`) end where the cooler's hoses climb, west of the ATX plug's column
    m2: s.m2Y.map((y) => R(2910 - pins.M2_W, y, pins.M2_W, pins.M2_H)),
    sata: sataPorts(s),
    ...patches(s),
    ...chips(s),
    ...topExtras(s),
    hdrY,
    sio,
    hdrs: headers(s, { sio, bat, hdrY, pwm: power.pwm, dpwm: power.dpwm, ramFanX }),
    passives: decoupling(s.chip),
    holes: holesOf(s.tier),
  };
}

export const TIER_GEO: readonly TierGeo[] = tiers.SPECS.map((s) => build(s));
export const geoOf = (tier: number): TierGeo =>
  must(TIER_GEO[Math.max(0, Math.min(TIER_GEO.length - 1, tier))], 'tier');
