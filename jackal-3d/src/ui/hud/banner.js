// Words over the fight: a title card at the start and the end, the boss warning, and one-line news
// under the gauges. Timed by the game's own frames, so a pause holds them.

import { h, setText } from '../dom.js';
import { icon } from '../icons.js';

const WON_AFTER = 1.1; // seconds the boss's last blast has the screen for itself
const WON_TIME = 60; // stays until the result screen covers it
const NEWS_TIME = 1.35;
const NEWS_LEAST = 0.45; // a newer line waits at least this long

export class Banner {
  constructor() {
    this.small = h('small');
    this.big = h('b');
    this.card = h('div.title-card', this.small, this.big);
    this.alarmName = h('b');
    this.alarm = h('div.alarm', h('i.tape'), h('div.alarm-text', h('small', 'Warning'), this.alarmName), h('i.tape'));
    this.newsIcon = h('span');
    this.newsText = h('b');
    this.news = h('div.news', this.newsIcon, this.newsText);
    this.node = h('div.banners', this.card, this.alarm, this.news);
    this.reset();
  }

  reset() {
    this.waiting = null;
    this.won = null; // { place, left } while the victory card waits for the blast
    this.left = { card: 0, alarm: 0, news: 0 };
    this.age = 0;
    for (const name of ['card', 'alarm', 'news']) this[name].classList.remove('on');
  }

  on(name, seconds) {
    this.left[name] = seconds;
    this[name].classList.add('on');
  }

  title(small, big, seconds, kind = '') {
    setText(this.small, small);
    setText(this.big, big);
    this.card.dataset.kind = kind;
    this.on('card', seconds);
  }

  victory(place) {
    this.won = { place, left: WON_AFTER };
  }

  showVictory() {
    const { place } = this.won;
    this.won = null;
    this.waiting = null; // the card takes the place of the news line
    this.left.news = 0;
    this.news.classList.remove('on');
    this.title(place, 'Cleared!', WON_TIME, 'won');
  }

  warn(name) {
    setText(this.alarmName, name);
    this.on('alarm', 1.6);
  }

  say(text, symbol = 'star', kind = '') {
    if (this.left.news > 0 && this.age < NEWS_LEAST && this.newsText.shownText !== text) {
      this.waiting = [text, symbol, kind];
      return;
    }
    setText(this.newsText, text);
    this.newsIcon.replaceChildren(icon(symbol));
    this.news.dataset.kind = kind;
    this.age = 0;
    this.on('news', NEWS_TIME);
  }

  update(dt) {
    this.age += dt;
    if (this.won && (this.won.left -= dt) <= 0) this.showVictory();
    if (this.waiting && this.age >= NEWS_LEAST) {
      const next = this.waiting;
      this.waiting = null;
      this.left.news = 0;
      this.say(...next);
    }
    for (const name in this.left) {
      if (this.left[name] > 0 && (this.left[name] -= dt) <= 0) this[name].classList.remove('on');
    }
  }
}
