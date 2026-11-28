// The look of the air tags' pills (airtags.ts adds it to the page once).
import { MONO } from '@/core/render/ink';
import * as powerscale from '@/core/render/three/powerscale';
import { thermalGradient } from '@/core/render/three/thermal';

export const STYLE_ID = 'airtag-style';

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export const CSS = `
.airtag { position: fixed; pointer-events: none; white-space: nowrap; z-index: 6; box-sizing: border-box; background: rgba(4, 6, 15, 0.78); border-radius: 0.35rem; padding: 0.15rem 0.4rem; font: 700 0.8rem ${MONO}; }
.airtag-heat { color: #ffd9a0; }
.airtag-watts { color: #ffd37a; }
.airtag-warn { color: #ff5a78; }
.airtag-dim { color: #8a97c2; }
.airtag-net { color: #8fe3fb; }
.airtag-limit { color: #ffd37a; }
.airtag-chip-in, .airtag-chip-out { border-radius: 50%; }
.airtag-chip-in { background: #5fe0ff; box-shadow: 0 0 0.3rem #5fe0ff; }
.airtag-chip-out { background: #b79cff; box-shadow: 0 0 0.3rem #b79cff; }
.airtag-arrow { margin-left: 0.3rem; }
.airtag-up { color: #ff7a4a; }
.airtag-down { color: #6fd8ff; }
.airtag-scale { display: flex; align-items: center; gap: 0.4rem; color: #cfd6ee; }
.airtag-bar { width: 5.5rem; height: 0.45rem; border-radius: 0.25rem; background: ${thermalGradient('to right')}; }
.airtag-bar-w { background: ${powerscale.powerGradient('to right')}; }
.airtag-r-source:not(.airtag-warn) { color: ${css(powerscale.ROLE_HEX.source)}; }
.airtag-r-hub:not(.airtag-warn) { color: #8fe3fb; }
.airtag-r-use:not(.airtag-warn) { color: #ffd37a; }
.airtag-chip { display: inline-block; width: 0.6rem; height: 0.6rem; margin-right: 0.35rem; vertical-align: -0.02rem; }
.airtag-chip-source { border-radius: 50%; background: ${css(powerscale.ROLE_HEX.source)}; box-shadow: 0 0 0.3rem ${css(powerscale.ROLE_HEX.source)}; }
.airtag-chip-hub { background: ${css(powerscale.ROLE_HEX.hub)}; transform: rotate(45deg) scale(0.8); box-shadow: 0 0 0.3rem ${css(powerscale.ROLE_HEX.hub)}; }
.airtag-chip-use { background: ${css(powerscale.ROLE_HEX.use)}; clip-path: polygon(0 8%, 100% 8%, 50% 100%); }
.airtag-legend { display: flex; align-items: center; gap: 0.8rem; color: #cfd6ee; font-weight: 600; }
.airtag-legend span { display: inline-flex; align-items: center; }
.airtag-legend .airtag-chip { margin-right: 0.3rem; }
`;
