// Air tags: short words pinned to 3D points, drawn as light DOM pills over the canvas.
// DOM text stays sharp at any zoom and costs no extra draw calls.
import * as THREE from 'three';
import * as powerscale from '@/core/render/three/powerscale';
import * as tagPlace from './tagPlace';
import { CSS, STYLE_ID } from './tagStyle';
import * as tagTrend from './tagTrend';
import type { AirTag, TagView } from './tagTypes';

export type { AirTag, TagView } from './tagTypes';

const ROLES: readonly powerscale.Role[] = ['source', 'hub', 'use'];
/** The network lens's legend: the two ways data goes (the chips' colours are the pulses'), by the class of the chip and its word. */
const NET_LEGEND: readonly (readonly [string, string])[] = [
  ['in', 'coming in'],
  ['out', 'going out'],
];

/** Size guess for when the DOM cannot measure (jsdom, or a pill that is hidden). */
const EST_CHAR_W = 8,
  EST_H = 20;
interface Item {
  tag: AirTag;
  arrow: tagTrend.Arrow;
}
interface PillNode {
  el: HTMLDivElement;
  key: string; // what was last written, so unchanged text is not written again
  label: number; // character count, for the size guess
  visible: boolean;
  left: number;
  top: number;
  w: number;
  h: number;
}
/** A shown pill and the screen point its tag hangs from. */
interface Live {
  node: PillNode;
  item: Item;
  x: number;
  y: number;
}

/** What a pill shows, as one string. */
function keyOf({ tag, arrow }: Item): string {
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
function fillPill(el: HTMLDivElement, item: Item): number {
  const { legend, scale, unit } = item.tag;
  if (legend !== undefined && legend !== false) {
    return writeLegend(el, legend);
  }
  return scale ? writeScale(el, scale, unit === 'W') : writeWords(el, item);
}

export class AirTags3D {
  private readonly host: HTMLElement | null;
  private readonly ndc = new THREE.Vector3();
  private nodes: PillNode[] = [];
  private items: Item[] = [];
  private trends = new Map<string, tagTrend.Trend>();
  private shown = true;
  private disposed = false;

  constructor(host?: HTMLElement) {
    if (typeof document === 'undefined') {
      this.host = null;
      return;
    }
    this.host = host ?? document.body;
    // One style element per page, however many instances exist.
    if (!document.getElementById(STYLE_ID)) {
      const st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = CSS;
      document.head.appendChild(st);
    }
  }

  /** Replace the words. A tag with the same id keeps its trend memory. `now` is seconds (any clock that never goes back). */
  set(tags: readonly AirTag[], now: number): void {
    const { host } = this;
    if (!host || this.disposed) {
      return;
    }
    const old = this.trends;
    const next = new Map<string, tagTrend.Trend>();
    this.items = tags.map((tag) => {
      // A tag with no temperature has no trend. Its memory is dropped.
      const trend = tag.tempC === undefined ? undefined : tagTrend.step(old.get(tag.id), tag.tempC, now);
      if (trend) {
        next.set(tag.id, trend);
      }
      return { tag, arrow: tagTrend.arrowOf(trend?.slope ?? 0) };
    });
    // Tags that left the list lose their memory, so the map does not grow forever.
    this.trends = next;
    // Grow the pool here. frame() hides the spare pills.
    while (this.nodes.length < this.items.length) {
      this.nodes.push(this.makePill(host));
    }
  }

  /** Per frame: project every tag through `cam`, place its pill, keep it inside `view`, and push overlaps apart. */
  frame(cam: THREE.PerspectiveCamera, view: TagView): void {
    if (!this.host || this.disposed) {
      return;
    }
    cam.updateMatrixWorld();
    // Projection needs the inverse view matrix. Setting it here means no renderer is needed.
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    // First write all the words, then read the sizes and place the pills.
    this.layout(this.project(cam, view), view);
  }

  /** False hides every pill now. Set and frame then do nothing visible. */
  show(on: boolean): void {
    this.shown = on;
    if (!on) {
      for (const n of this.nodes) {
        this.setVisible(n, false);
      }
    }
  }

  /** The pills' current boxes in CSS px, for tests. */
  boxes(): { id: string; left: number; top: number; width: number; height: number; visible: boolean }[] {
    return this.items.map((item, i) => {
      const n = this.nodes[i]!;
      return { id: item.tag.id, left: n.left, top: n.top, width: n.w, height: n.h, visible: n.visible };
    });
  }

  dispose(): void {
    for (const n of this.nodes) {
      n.el.remove();
    }
    this.nodes = [];
    this.items = [];
    this.trends = new Map();
    this.disposed = true;
  }

  /** Show the pills whose points are before the camera, with their words, and hide the rest. */
  private project(cam: THREE.PerspectiveCamera, view: TagView): Live[] {
    const live: Live[] = [];
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i]!;
      const node = this.nodes[i]!;
      const { at } = item.tag;
      const ndc = this.ndc.set(at[0], at[1], at[2]).project(cam);
      // A z above 1 means the point is behind the camera.
      if (!this.shown || ndc.z > 1) {
        this.setVisible(node, false);
        continue;
      }
      this.setVisible(node, true);
      this.writeText(node, item);
      live.push({
        node,
        item,
        x: view.left + (ndc.x * 0.5 + 0.5) * view.width,
        y: view.top + (-ndc.y * 0.5 + 0.5) * view.height,
      });
    }
    for (let i = this.items.length; i < this.nodes.length; i++) {
      this.setVisible(this.nodes[i]!, false);
    }
    return live;
  }

  private layout(live: readonly Live[], view: TagView): void {
    const placed: tagPlace.Box[] = [],
      byId = new Map<string, tagPlace.Box>();
    for (const { node, item, x, y } of live) {
      const w = node.el.offsetWidth || node.label * EST_CHAR_W;
      const h = node.el.offsetHeight || EST_H;
      const { id, anchor = 'c', under } = item.tag;
      const ref = under ? byId.get(under) : undefined;
      const box = tagPlace.placePill({ x, y, w, h, anchor }, ref, { view, placed });
      placed.push(box);
      byId.set(id, box);
      this.place(node, box, { w, h });
    }
  }

  private makePill(host: HTMLElement): PillNode {
    const el = document.createElement('div');
    el.className = 'airtag';
    el.style.display = 'none';
    host.appendChild(el);
    return { el, key: '', label: 0, visible: false, left: Number.NaN, top: Number.NaN, w: 0, h: 0 };
  }

  private setVisible(node: PillNode, on: boolean): void {
    if (node.visible === on) {
      return;
    }
    node.visible = on;
    node.el.style.display = on ? '' : 'none';
  }

  private writeText(node: PillNode, item: Item): void {
    const key = keyOf(item);
    if (key === node.key) {
      return;
    }
    node.key = key;
    node.label = fillPill(node.el, item);
  }

  private place(node: PillNode, box: tagPlace.Box, size: { w: number; h: number }): void {
    node.w = size.w;
    node.h = size.h;
    // Write only when a position moved. Whole pixels keep the DOM steady.
    const l = Math.round(box.l);
    const t = Math.round(box.t);
    if (l !== node.left) {
      node.left = l;
      node.el.style.left = `${l}px`;
    }
    if (t !== node.top) {
      node.top = t;
      node.el.style.top = `${t}px`;
    }
  }
}
