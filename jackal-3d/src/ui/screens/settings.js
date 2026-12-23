// Sound, vibration and aiming. Every change works at once and is saved at once.

import { OPTIONS } from '../../config.js';
import { h, setText } from '../dom.js';
import { icon } from '../icons.js';

const KEYS = [['WASD / arrows', 'Drive'], ['Space', 'Rocket (hold to keep firing)'], ['Shift', 'Dash through fire'], ['E', 'Call an airstrike'], ['Q', 'Swap to another gun you own'], ['Esc', 'Pause']];

export function settingsScreen(ui) {
  const { options } = ui.save;
  const change = (key, value) => {
    options[key] = value;
    ui.save.write();
    ui.on.onOptions();
  };

  const slider = (key, symbol, label) => {
    const shown = h('b');
    const show = v => setText(shown, v ? `${v}%` : 'Off');
    const input = h('input', {
      type: 'range', min: 0, max: 100, step: 5, value: Math.round(options[key] * 100), 'aria-label': label,
      oninput: () => {
        const v = Number(input.value);
        input.style.setProperty('--v', v / 100);
        show(v);
        change(key, v / 100);
      },
      onchange: () => { if (key === 'sfx') ui.sound('coin'); },
    });
    input.style.setProperty('--v', options[key]);
    show(Number(input.value));
    return h('label.option.slide', icon(symbol), h('span', label), shown, input);
  };

  const toggle = (key, symbol, label) => {
    const node = h('button.option', {
      type: 'button', role: 'switch', 'aria-checked': String(options[key]),
      onclick: () => {
        change(key, !options[key]);
        node.setAttribute('aria-checked', String(options[key]));
        ui.sound('ui.tap');
        if (key === 'vibrate' && options[key]) navigator.vibrate?.(30);
      },
    }, icon(symbol), h('span', label), h('i.toggle'));
    return node;
  };

  const desk = !OPTIONS.touch;
  const node = h('div.dim',
    h('section.box.plate',
      h('h2', 'Settings'),
      slider('sfx', 'sound', 'Sound'),
      slider('music', 'music', 'Music'),
      toggle('shake', 'camera', 'Screen shake'),
      navigator.vibrate && OPTIONS.touch ? toggle('vibrate', 'shake', 'Vibration') : null,
      desk ? toggle('mouseAim', 'mouse', 'Aim with the mouse') : null,
      desk ? h('dl.keys', KEYS.flatMap(([key, what]) => [h('dt', key), h('dd', what)])) : null,
      ui.button('brass.big', 'Done', () => ui.back(), { sound: null, 'data-first': true })));
  return { node };
}
