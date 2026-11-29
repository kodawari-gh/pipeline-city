// The Feature view of HUD v2.
import { empty } from '../empty.mjs';
import { hiveBar } from '../hive.mjs';

export function render(el, model) {
  if (!el.querySelector(':scope > .empty')) {
    empty(el, 'Feature');
  }
  hiveBar(el, model);
}
