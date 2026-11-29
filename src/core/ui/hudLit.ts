import { highlight } from '../../app/interaction';

/** The tutorial points at a number in the bar: `hud:<name>` in the highlight list pulses it. */
export const lit = (name: string): string => (highlight.value.includes(`hud:${name}`) ? 'pulse' : '');
