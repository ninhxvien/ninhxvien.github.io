// The browser took the graphics card away (too many tabs, a long sleep). Only a reload brings it back.

import { h } from '../dom.js';
import { icon } from '../icons.js';

export function lostScreen(ui) {
  return {
    node: h('div.dim',
      h('section.box.plate',
        h('h2', 'Picture lost'),
        h('p.sub', 'Your device took the graphics processor back. Everything in the garage is safe.'),
        ui.button('brass.big', [icon('retry'), 'Reload'], () => location.reload(), { 'data-first': true }))),
  };
}
