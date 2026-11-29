// Elements with data as text, never as HTML.

function fill(el, props, kids) {
  for (const [name, value] of Object.entries(props)) {
    if (value !== null && value !== undefined && value !== false) {
      el.setAttribute(name, value === true ? '' : value);
    }
  }
  el.append(...kids.filter((kid) => kid !== null && kid !== undefined && kid !== false));
  return el;
}

/** An HTML element: `props` are attributes, `kids` are nodes or texts. */
export const h = (tag, props = {}, ...kids) => fill(document.createElement(tag), props, kids);

/** An SVG element. */
export const s = (tag, props = {}, ...kids) =>
  fill(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);

const ICONS = {
  live: ['M8 2.5a5.5 5.5 0 1 0 5.5 5.5', 'M8 6.5v3M6.5 8h3'],
  died: ['M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5z', 'M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5'],
  need: ['M8 2 14.5 13.5h-13z', 'M8 6.5v3M8 11.5v.1'],
  planned: ['M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5z', 'M8 7.75v.5'],
  pr: [
    'M4 2a1.75 1.75 0 1 0 0 3.5A1.75 1.75 0 0 0 4 2zM4 10.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5z',
    'M12 10.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5zM4 5.5v5M12 10.5V6.25c0-1.5-1-2.5-2.5-2.5H8',
    'M9.75 1.75 7.75 3.75l2 2',
  ],
};

/** The icon `name` in the current colour. */
export const icon = (name) =>
  s('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, ...ICONS[name].map((d) => s('path', { d })));
