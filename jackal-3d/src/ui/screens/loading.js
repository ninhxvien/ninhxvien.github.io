// Shown while a stage is built. The page itself is busy then, so everything that moves here is a
// plain transform the browser can keep running on its own.

import { CAMPAIGN, TIPS } from '../catalog.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';

export function loadingScreen(ui, { stage }) {
  const c = CAMPAIGN[stage.id - 1] ?? CAMPAIGN[0];
  ui.hangar.hide();
  return {
    node: h('div', { style: { '--tone': c.color } },
      h('div.backdrop', icon(c.icon)),
      h('div.crest', icon(c.icon)),
      h('span.tag', `Stage ${stage.id}`),
      h('h1', c.name),
      h('p.brief-line', c.brief),
      h('div.tread', { role: 'progressbar', 'aria-label': 'Loading' }, h('i')),
      h('p.tip', h('b', 'Tip: '), TIPS[Math.floor(Math.random() * TIPS.length)])),
  };
}
