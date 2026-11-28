import type { RefObject, VNode } from 'preact';

/** The ghost hand starts hidden; the guidance loop shows it. One object, so a re-render does not reset it. */
const GHOST_STYLE = { opacity: 0 };

/** The pointer layer: one SVG the guidance draws the lead line and the ghost hand in. */
export function Pointer({ svgRef }: { svgRef: RefObject<SVGSVGElement | null> }): VNode {
  return (
    <svg ref={svgRef} class="pointer" aria-hidden="true">
      <polyline class="ptr-path" points="0,0 0,0" />
      <line class="ptr-line" x1="0" y1="0" x2="0" y2="0" />
      <circle class="ptr-dot" cx="0" cy="0" />
      <g class="ptr-ghost" style={GHOST_STYLE}>
        <circle class="gh-ring" r="14" />
        <circle class="gh-core" r="6" />
      </g>
    </svg>
  );
}
