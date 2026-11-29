// The airflow lens in 3D (docs/render/air.md): the case's air as particles in the machine's own space, seen as a thermal camera sees it. It makes the air of a
// machine from its parts' boxes (plan.ts), solves the flow of every fan once (build.ts, a slice per frame), and then only moves particles: they ride the flow,
// slide round the parts, take heat from the hot ones by the sim's coefficients and leave where air leaves (and go on outside as a jet). The coolant is a liquid of
// its own, run along the hoses and the radiator's lanes (water.ts). The parts glow by their temperature on the thermal scale (`Machine3D.thermal`), the room goes cold and dark under a veil, and a bar tells the scale.
// The words (`airflowModel`) are pinned to 3D points as light DOM pills.
/* oxlint-disable import/max-dependencies -- the lens's view wires every part of the airflow picture */
import * as THREE from 'three';
import type { Snapshot } from '@/worker/protocol';
import { effective } from '@/app/graphics';
import { viewInset } from '@/app/hover';
import { FAN_FULL_LEVEL, FanMotor, fanBank, machineLive } from '@/core/render/fanmotor';
import { must } from '@/core/render/must';
import { AMBIENT_C } from '../../../sim/specs';
import type { Machine3D } from '../machine3d';
import * as airtags from './airtags';
import { AirSim } from './build';
import { AirDebug } from './viewDebug';
import { AirParticles } from './particles';
import * as planMod from './plan';
import { makeVeil, Ribbons } from './ribbons';
import { ThermalScale } from './viewScale';
import { AirWater } from './viewWater';
import { AirWords } from './viewWords';

/** The share of the air particles by the graphics setting (Off, Low, High): the lens always shows some. */
const DENSITY = [0.4, 0.7, 1];
/** Air particles at full density: few, each a fine streak, so the flow reads and the heat is what the eye finds. */
const COUNT = 260;
/** Milliseconds a frame may spend on solving the flow of a new machine. */
const SOLVE_MS = 4;

/** How hard a fan blows by its speed (0 to 1): a fan that turns moves air, a faster one more. */
const blow = (l: number): number => (l > 0.02 ? 0.3 + 0.7 * Math.min(1.3, l) : 0);
/** The same by the fans' bank id (`fanBank`: the 3D machine publishes the speed its fans turn at). */
const levelOf = (bank: string): number => blow(fanBank.level(bank));

/** What a frame of the lens shows; `dt`: game seconds. */
export interface AirFrame {
  snap: Snapshot | null;
  machine: Machine3D | null;
  dt: number;
}

/** The air of the machine the lens shows. */
interface Air {
  plan: planMod.AirPlan;
  sim: AirSim;
  particles: AirParticles;
  ribbons: Ribbons;
}

export class AirView3D {
  private readonly group = new THREE.Group();
  private readonly veil = makeVeil();
  private readonly tags: airtags.AirTags3D;
  private readonly words: AirWords;
  private readonly water = new AirWater(this.group);
  /** The thermal scale (its foot is the room's temperature). */
  private readonly scale = new ThermalScale();
  private plan: planMod.AirPlan | null = null;
  private sim: AirSim | null = null;
  private particles: AirParticles | null = null;
  private ribbons: Ribbons | null = null;
  private parts: planMod.AirPart[] = [];
  private temps: ReadonlyMap<string, number> = new Map();
  private seen: Snapshot | null = null;
  private machine: Machine3D | null = null;
  private filled = false;
  private readonly lines = new AirDebug(this.group);
  private t = 0;
  /** Whether the parts glow now. */
  private glowing = false;
  /** The power supply's fan: it has no fan in the 3D machine, so it turns here by the rule of the 2D board (1 + 8 x the load, only while it runs). */
  private readonly psuFan = new FanMotor();
  private psuLevel = 0;
  private readonly levelFor = (bank: string): number => (bank === planMod.PSU_BANK ? this.psuLevel : levelOf(bank));
  /** Milliseconds a frame of the lens takes on the main thread, smoothed (the solve of a new machine included). */
  cost = 0;

  constructor(
    scene: THREE.Scene,
    private readonly dom: HTMLElement | null = null,
  ) {
    this.group.add(this.veil);
    this.group.visible = false;
    scene.add(this.group);
    this.tags = new airtags.AirTags3D();
    this.words = new AirWords(this.tags);
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      Object.assign(globalThis, { __air: this });
    }
  }

  // (for the developer: `window.__air`)
  get planNow(): planMod.AirPlan | null {
    return this.plan;
  }
  get simNow(): AirSim | null {
    return this.sim;
  }
  get particlesNow(): AirParticles | null {
    return this.particles;
  }
  get partsNow(): readonly planMod.AirPart[] {
    return this.parts;
  }
  /** The thermal scale now: its foot and its top, C. */
  get scaleNow(): [number, number] {
    return [AMBIENT_C, this.scale.hi];
  }
  set debug(on: boolean) {
    this.lines.wanted = on;
    this.lines.sync(this.plan, this.sim);
  }
  get debug(): boolean {
    return this.lines.wanted;
  }

  /** Is the lens drawing? */
  get shown(): boolean {
    return this.group.visible;
  }

  hide(): void {
    this.group.visible = false;
    this.tags.show(false);
    // (the parts take their own look back)
    if (this.glowing) {
      this.machine?.thermal(null);
      this.glowing = false;
    }
  }

  /** Make the air of a new machine: the plan, the grid, the particles. */
  private rebuild(snap: Snapshot, bodies: ReturnType<Machine3D['airBodies']>): void {
    this.release();
    const plan = planMod.airPlan(snap, bodies),
      sim = new AirSim(plan),
      dens = DENSITY[effective.peek().particles] ?? 1,
      particles = new AirParticles(sim, Math.round(COUNT * dens), 7);
    this.plan = plan;
    this.sim = sim;
    this.particles = particles;
    this.ribbons = new Ribbons(particles);
    // the supply's unit hides what it holds: the air in it is drawn over the casing, a little past it
    const bay = planMod.psuBay(snap);
    if (bay) {
      const m = 150;
      this.ribbons.xray(
        [bay.min[0] - m, bay.min[1] - m, bay.min[2] - m],
        [bay.max[0] + m, bay.max[1] + m, bay.max[2] + m],
      );
    }
    this.group.add(this.ribbons.mesh);
    this.filled = false;
    this.scale.reset();
    this.seen = null;
    this.lines.sync(this.plan, this.sim);
  }

  private release(): void {
    this.water.release();
    this.ribbons?.dispose();
    this.ribbons = null;
    this.particles = null;
    this.sim = null;
    this.plan = null;
  }

  /** Per frame, after the camera. `dt`: game seconds (0 holds the air); `pxH`: the view's height in pixels. */
  frame(cam: THREE.PerspectiveCamera, pxH: number, now: AirFrame): void {
    const { snap, machine, dt } = now;
    if (!snap || !machine) {
      this.hide();
      return;
    }
    const t0 = performance.now();
    this.t += dt;
    this.adopt(snap, machine);
    const running = machineLive(snap);
    this.turnPsuFan(snap, dt, running);
    // (`adopt` made them all)
    const air: Air = {
      plan: must(this.plan, 'air plan'),
      sim: must(this.sim, 'air solver'),
      particles: must(this.particles, 'air particles'),
      ribbons: must(this.ribbons, 'air ribbons'),
    };
    this.solve(air);
    this.read(snap, air);
    // the thermal scale: from the room's temperature to a little over the hottest part, eased
    this.scale.step(this.temps, dt);
    machine.thermal(this.temps, AMBIENT_C, this.scale.hi);
    this.glowing = true;
    this.stream(cam, pxH, { snap, dt, air });
    const loop = snap.board?.loop;
    this.water.frame(
      { cam, pxH },
      machine,
      loop
        ? {
            lo: AMBIENT_C,
            hi: this.scale.hi,
            hotC: loop.hotC,
            coldC: loop.coldC,
            flow: running ? loop.flow : 0,
            dt,
          }
        : null,
    );
    this.label(cam);
    this.cost += (performance.now() - t0 - this.cost) * 0.05;
  }

  /** Make the air again if the machine or its plan changed; the old machine's parts take their own look back. */
  private adopt(snap: Snapshot, machine: Machine3D): void {
    const bodies = machine.airBodies();
    if (this.plan && machine === this.machine && planMod.planKey(snap, bodies) === this.plan.key) {
      return;
    }
    if (machine !== this.machine && this.glowing) {
      this.machine?.thermal(null);
      this.glowing = false;
    }
    this.machine = machine;
    this.rebuild(snap, bodies);
  }

  /** The supply's fan turns here: the 3D machine has none (it blows by what it draws). */
  private turnPsuFan(snap: Snapshot, dt: number, running: boolean): void {
    const load = snap.power.budgetW > 0 ? Math.min(1, Math.max(0, snap.power.totalW / snap.power.budgetW)) : 0;
    this.psuLevel = blow(Math.min(1, this.psuFan.step(dt, running ? 1 + 8 * load : 0) / FAN_FULL_LEVEL));
  }

  /** The flow of each fan, a slice a frame; the case fills the moment it is all solved. */
  private solve({ sim, particles }: Air): void {
    if (!sim.field.ready) {
      sim.run(SOLVE_MS);
    }
    if (sim.field.ready && sim.levels(this.levelFor) && !this.filled && sim.inflow > 0) {
      particles.fill(AMBIENT_C);
      this.filled = true;
    }
  }

  /** The parts, their temperatures and the words of a new snapshot. */
  private read(snap: Snapshot, { plan, particles }: Air): void {
    if (snap === this.seen) {
      return;
    }
    this.seen = snap;
    this.parts = planMod.airParts(snap, plan);
    this.temps = planMod.surfaceTemps(snap, this.parts);
    particles.setParts(this.parts);
    this.words.read(snap, this.scale.hi, this.t);
  }

  /** Move the air and draw it. */
  private stream(cam: THREE.PerspectiveCamera, pxH: number, now: { snap: Snapshot; dt: number; air: Air }): void {
    const { sim, particles, ribbons } = now.air;
    if (sim.field.ready) {
      particles.step({ dt: now.dt, ambientC: AMBIENT_C, mixC: planMod.airReference(now.snap) });
    }
    ribbons.frame(cam, pxH, { lo: AMBIENT_C, hi: this.scale.hi });
    if (ribbons.mesh.parent !== this.group) {
      this.group.add(ribbons.mesh);
    }
  }

  /** Show the lens and put its words on the picture. */
  private label(cam: THREE.PerspectiveCamera): void {
    this.group.visible = true;
    this.tags.show(true);
    this.words.follow(this.scale.hi, this.t);
    const r = this.dom?.getBoundingClientRect();
    if (r) {
      this.tags.frame(cam, {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        minTop: viewInset.peek().top,
      }); // (a label under the HUD bar cannot be read)
    }
  }

  dispose(): void {
    this.hide();
    this.release();
    this.lines.clear();
    this.group.removeFromParent();
    for (const material of [this.veil.material].flat()) {
      material.dispose();
    }
    this.veil.geometry.dispose();
    this.tags.dispose();
  }
}
