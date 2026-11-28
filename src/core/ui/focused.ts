// The focused element, as an HTML element. It asks the object itself (no `instanceof`): the tests run with no DOM classes.

const isHtml = (el: Element | null): el is HTMLElement => el !== null && 'dataset' in el;

/** The element that has the focus, or null. */
export function focusedElement(): HTMLElement | null {
  const el = document.activeElement;
  return isHtml(el) ? el : null;
}
