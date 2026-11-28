// The street's routes and its lights (`traffic.ts` drives the cars along them). Each travel lane is a route straight across the grid, out of
// the window's sight at both ends. Every crossing has its lights; they run a green wave away from us down the avenues. Pure.
import { GRID, LANES, avenueX, streetZ } from './plan';

/** A crossing's light for one road. */
export type Light = 'go' | 'amber' | 'stop';

/** A crossing's cycle (s): the avenue's green, the amber, all red, the street's green, the amber, all red. */
const AV_GO = 26,
  AMBER = 3,
  CLEAR = 2,
  ST_GO = 16;
export const PERIOD = AV_GO + AMBER + CLEAR + ST_GO + AMBER + CLEAR;
/** The green wave's speed down the avenues (m/s): each crossing's cycle starts later by the time a block takes at it. */
const WAVE = 12;

/** The light at crossing (avenue i, street j) at time t (s), for the avenue's traffic (`av`) or the street's. */
export function lightAt([i, j]: readonly [i: number, j: number], t: number, av: boolean): Light {
  const u = (((t - (j * GRID.pz) / WAVE - i * 9.7) % PERIOD) + PERIOD) % PERIOD;
  const g0 = av ? 0 : AV_GO + AMBER + CLEAR,
    g1 = g0 + (av ? AV_GO : ST_GO);
  if (u >= g0 && u < g1) {
    return 'go';
  }
  return u >= g1 && u < g1 + AMBER ? 'amber' : 'stop';
}

/** A crossing's box: from one road's kerb line to the other's, out over the pavements, so the zebras are in it. */
const avenueSpan = (i: number): [number, number] => [avenueX(i) - GRID.avenue / 2, avenueX(i) + GRID.avenue / 2];
const streetSpan = (j: number): [number, number] => [streetZ(j) - GRID.street / 2, streetZ(j) + GRID.street / 2];

/** A stop line along a route: its distance from the start, its crossing, and whether the route is the avenue there. */
export interface Stop {
  s: number;
  i: number;
  j: number;
  av: boolean;
}

/** A lane's route: its start (x, z), its way (a unit along x or z), its length, its stop lines in order, the speed its cars want (m/s). */
export interface Route {
  x: number;
  z: number;
  dx: number;
  dz: number;
  len: number;
  stops: Stop[];
  v0: number;
}

/** How far down an avenue its traffic runs (m): the one the window looks down and its neighbours run on into the downtown. */
const avReach = (i: number): number => (Math.abs(i) <= 1 ? 3700 : 1800);
/** The avenues and streets with traffic, the streets' reach each way (m), where the routes start behind our facade (m). */
const AVENUES = 4,
  STREETS = 10,
  ST_REACH = 950,
  BEHIND = 40;
/** How far before a crossing's box a car stops (m). */
const STOP = 0.6;

const sortStops = (s: Stop[]): Stop[] => s.filter((x) => x.s > 0).toSorted((a, b) => a.s - b.s);

/** The route of the lane `off` from avenue i's middle going `dz`: away on the east side, from behind our facade; toward us on the west side. */
function avenueRoute(i: number, off: number, dz: number): Route {
  const far = -avReach(i),
    z = dz < 0 ? BEHIND : far,
    len = BEHIND - far,
    stops: Stop[] = [];
  for (let j = 0; streetZ(j) > far; j++) {
    const [lo, hi] = streetSpan(j);
    stops.push({ s: dz < 0 ? z - hi - STOP : lo - STOP - z, i, j, av: true });
  }
  return { x: avenueX(i) - dz * off, z, dx: 0, dz, len, stops: sortStops(stops), v0: 13 };
}

function avenueRoutes(): Route[] {
  const out: Route[] = [];
  for (let i = -AVENUES; i <= AVENUES; i++) {
    for (const off of LANES.avenue.travel) {
      out.push(avenueRoute(i, off, -1), avenueRoute(i, off, 1));
    }
  }
  return out;
}

/** The stops of a street's lane going `dx` from x: the crossings of the avenues within its reach. */
function streetStops(j: number, dx: number, x: number): Stop[] {
  const stops: Stop[] = [];
  for (let i = -GRID.cols; i <= GRID.cols; i++) {
    const [lo, hi] = avenueSpan(i);
    if (Math.abs(avenueX(i) - GRID.av0) <= ST_REACH - 40) {
      stops.push({ s: dx > 0 ? lo - STOP - x : x - hi - STOP, i, j, av: false });
    }
  }
  return sortStops(stops);
}

/** The route of the lane `off` from street j's middle going `dx`: east on the side toward us, west on the far side. */
function streetRoute(j: number, off: number, dx: number): Route {
  const x = -dx * ST_REACH + GRID.av0,
    stops = streetStops(j, dx, x);
  return { x, z: streetZ(j) + dx * off, dx, dz: 0, len: 2 * ST_REACH, stops, v0: 10 };
}

function streetRoutes(): Route[] {
  const out: Route[] = [];
  for (let j = 0; j <= STREETS; j++) {
    for (const off of LANES.street.travel) {
      out.push(streetRoute(j, off, -1), streetRoute(j, off, 1));
    }
  }
  return out;
}

/** Every lane's route. */
export const routes = (): Route[] => [...avenueRoutes(), ...streetRoutes()];
