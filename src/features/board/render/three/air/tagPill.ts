/* oxlint-disable unicorn/prefer-dom-node-append -- the tests' fake DOM has appendChild only */
// What an air tag writes into its pill (airtags.ts): words with a chip and an arrow, a legend, or a scale.
import * as powerscale from '@/core/render/three/powerscale';
import type * as tagTrend from './tagTrend';
import type { AirTag } from './tagTypes';

const ROLES: readonly powerscale.Role[] = ['source', 'hub', 'use'];
/** The network lens's legend: the two ways data goes (the chips' colours are the pulses'), by the class of the chip and its word. */
const NET_LEGEND: readonly (readonly [string, string])[] = [
  ['in', 'coming in'],
  ['out', 'going out'],
];

/** A tag and the arrow of its trend. */
export interface Item {
  tag: AirTag;
  arrow: tagTrend.Arrow;
}

/** What a pill shows, as one string. */
export function keyOf({ tag, arrow }: Item): string {
  if (tag.legend !== undefined && tag.legend !== false) {
    return `legend|${tag.legend}`;
  }
  const sc = tag.scale;
  if (sc) {
    return `scale|${tag.unit === 'W' ? 'W' : 'C'}|${Math.round(sc[0])}|${Math.round(sc[1])}`;
  }
  return `${tag.tone}|${tag.role ?? ''}|${arrow}|${tag.text}`;
}

/** The legend: a chip of each role's colour (or each way data goes) and its word. Returns the size guess in characters. */
function writeLegend(el: HTMLDivElement, legend: true | 'net'): number {
  el.className = 'airtag airtag-legend';
  el.textContent = '';
  const entries: readonly (readonly [string, string])[] =
    legend === 'net' ? NET_LEGEND : ROLES.map((r) => [r, powerscale.ROLE_WORD[r]] as const);
  for (const [kind, text] of entries) {
    const span = document.createElement('span'),
      chip = document.createElement('i'),
      word = document.createElement('span');
    chip.className = `airtag-chip airtag-chip-${kind}`;
    word.textContent = text;
    span.appendChild(chip);
    span.appendChild(word);
    el.appendChild(span);
  }
  return 30;
}

/** The scale: the values at the two ends of a bar of the palette. Returns the size guess in characters. */
function writeScale(el: HTMLDivElement, sc: readonly [number, number], watts: boolean): number {
  el.className = 'airtag airtag-scale';
  el.textContent = '';
  const end = (c: number): HTMLSpanElement => {
      const s = document.createElement('span');
      s.textContent = `${Math.round(c)}${watts ? ' W' : '°C'}`;
      return s;
    },
    bar = document.createElement('span');
  bar.className = watts ? 'airtag-bar airtag-bar-w' : 'airtag-bar';
  el.appendChild(end(sc[0]));
  el.appendChild(bar);
  el.appendChild(end(sc[1]));
  return 18;
}

/** A tag's words, with the chip of its role before them and its arrow after. Returns the size guess in characters. */
function writeWords(el: HTMLDivElement, { tag, arrow }: Item): number {
  const { role, text: words } = tag,
    roleClass = role === undefined ? '' : ` airtag-r-${role}`;
  el.className = `airtag airtag-${tag.tone}${roleClass}`;
  el.textContent = '';
  if (role === undefined) {
    el.textContent = words;
  } else {
    // (the chip of its role starts the pill)
    const chip = document.createElement('i'),
      text = document.createElement('span');
    chip.className = `airtag-chip airtag-chip-${role}`;
    text.textContent = words;
    el.appendChild(chip);
    el.appendChild(text);
  }
  const label = words.length + (role === undefined ? 0 : 2);
  if (arrow === '') {
    return label;
  }
  const s = document.createElement('span');
  s.className = `airtag-arrow airtag-${arrow}`;
  s.textContent = arrow === 'up' ? '▲' : '▼';
  el.appendChild(s);
  return label + 2;
}

/** Write what a tag shows into its pill. Returns the size guess in characters. */
export function fillPill(el: HTMLDivElement, item: Item): number {
  const { legend, scale, unit } = item.tag;
  if (legend !== undefined && legend !== false) {
    return writeLegend(el, legend);
  }
  return scale ? writeScale(el, scale, unit === 'W') : writeWords(el, item);
}
