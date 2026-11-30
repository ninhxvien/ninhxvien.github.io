import {portrait, cafeColor} from './cafe/board.js';
import {modern} from './plush-art.js';
import {boosters, gifts} from './player.js';

let popupSound = () => {};
export function setPopupSound(fn) {
  popupSound = typeof fn === 'function' ? fn : () => {};
}

export function element(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

const cafeArt = {
  shop_hero_medium_bundle: 4,
  shop_win_hero: 2,
  badge_classic: 5,
  badge_xmas2026: 7,
  claw_badge: 8,
};

const xmasIconArt = {
  plush_chest_open: './cafe/art/icons/gift.webp',
  plush_chest_closed: './cafe/art/icons/gift.webp',
};

export function art(name, alt = '') {
  const img = new Image();
  img.src = name in cafeArt ? portrait(cafeArt[name]) : name in xmasIconArt ? xmasIconArt[name] : modern(name);
  if (name in cafeArt) img.className = 'cafe-illustration';
  img.alt = alt;
  img.draggable = false;
  return img;
}

export function hero(picture, body, amount) {
  const block = element('div', 'popup-story'), stage = element('div', 'quilt-stage');
  stage.append(art(picture));
  if (amount !== undefined) stage.append(element('strong', 'picture-count', amount));
  block.append(stage);
  if (body) block.append(element('p', 'story-text', body));
  return block;
}

export function walletPill(coins) {
  const pill = element('div', 'popup-wallet');
  pill.append(art('shop_coin', 'Coins'), element('b', '', Number(coins || 0).toLocaleString()));
  return pill;
}

export function closePopup(panel, after, reason = 'dismiss') {
  if (!panel.open || panel.dataset.closing) return;
  panel.dataset.closing = 'true';
  popupSound('sfx_popup_close');
  const finish = () => {
    delete panel.dataset.closing;
    panel.close(reason);
    after?.();
  };
  const exit = panel.animate(
    [{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(5px) scale(.95)'}],
    {duration: 160, easing: 'ease-in'}
  );
  exit.finished.then(finish, finish);
}

export function openPanel(title, content, actions = [], {kind = 'notice', locked = false, onDismiss, walletCoins} = {}) {
  const panel = document.querySelector('#game-panel');
  panel.dataset.kind = kind;
  panel.querySelector('.popup-close-form').hidden = locked;
  panel.querySelector('h2').textContent = title;
  const body = panel.querySelector('.panel-body');
  const nodes = [];
  if (walletCoins !== undefined) nodes.push(walletPill(walletCoins));
  nodes.push(typeof content === 'string' ? element('p', 'story-text', content) : content);
  body.replaceChildren(...nodes);
  body.scrollTop = 0;
  const bar = panel.querySelector('.panel-actions');
  bar.replaceChildren();
  for (const {label, act, disabled, tone, coins} of actions) {
    const b = element('button', 'plush-action ' + (tone ?? 'blue'), label);
    if (coins !== undefined) {
      b.append(' ', art('shop_coin', 'coins'), ' ' + coins.toLocaleString());
    }
    b.disabled = !!disabled;
    b.onclick = () => {
      if (b.disabled) return;
      b.disabled = true;
      popupSound('sfx_click_button');
      closePopup(panel, act, 'action');
    };
    bar.append(b);
  }
  panel.oncancel = e => {
    e.preventDefault();
    if (!locked) dismiss();
  };
  function dismiss() {
    if (!locked) closePopup(panel, onDismiss);
  }
  panel.querySelector('.popup-close').onclick = dismiss;
  if (!panel.open) {
    panel.showModal();
    popupSound('sfx_popup_open');
  }
  const first = bar.querySelector('button:enabled') ?? panel.querySelector('.popup-close');
  if (!first.closest('[hidden]')) first.focus({preventScroll: true});
  return panel;
}

const itemArt = {
  coins: 'shop_coin',
  unlimited: 'shop_unlimited_heart',
  undo: 'icon_undo',
  hint: 'icon_hint',
  'add-rope': 'icon_add_rope',
  tokens: 'shop_coin',
};

export function rewardIcons(items) {
  const group = element('div', 'reward-icons');
  for (const [id, n] of Object.entries(items)) {
    if (!itemArt[id] || !n) continue;
    const label = id === 'unlimited' ? (n >= 3600 ? Math.round(n / 3600) + 'h' : Math.round(n / 60) + 'm')
      : id === 'coins' ? n.toLocaleString()
      : id === 'tokens' ? '×' + n + ' Tokens'
      : '×' + n;
    const unit = element('span', 'reward-item');
    unit.append(art(itemArt[id], boosters[id]?.label ?? id), element('b', '', label));
    group.append(unit);
  }
  return group;
}

export function dailyGift(current, claimed) {
  const box = element('div', 'gift-content'), grid = element('div', 'gift-grid');
  box.append(element('p', 'gift-subtitle', 'Claim one gift each day.'), grid);
  gifts.forEach((items, i) => {
    const earned = i < current || i === current && claimed, today = i === current && !claimed;
    const card = element('div', 'gift-day' + (today ? ' today' : ''));
    card.append(
      element('b', 'day-number', 'Day ' + (i + 1)),
      rewardIcons(items),
      element('small', 'day-status', earned ? 'Claimed' : today ? 'Today' : i === current + 1 ? 'Next' : '')
    );
    if (earned) card.append(element('span', 'day-check', '✓'));
    grid.append(card);
  });
  box.append(element('p', 'gift-note', 'Missed days wait for you.'));
  return box;
}

export function badgesFor(account, seasonal) {
  const result = [
    {art: 'badge_classic', name: 'Classic Collector', owned: account.classic.length === 10, goal: 'Collect all 10 cats'},
    {art: 'badge_xmas2026', name: 'Christmas 2026', owned: account.holiday.length === 10, goal: seasonal ? account.holiday.length + '/10 mascots' : 'Returns next Christmas'},
  ];
  function tier(n) {
    if (n >= 4000) return String(n);
    let text = '';
    for (const [value, unit] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) {
      while (n >= value) { text += unit; n -= value; }
    }
    return text;
  }
  for (let i = 1; i <= account.clawRound + 1; i++) {
    result.push({art: 'claw_badge', name: 'Claw Champion ' + tier(i), owned: i <= account.clawRound, goal: 'Empty the claw machine'});
  }
  return result;
}

export function badgeGrid(badges) {
  const body = element('div', 'badge-collection'), count = badges.filter(b => b.owned).length;
  body.append(element('p', '', count + (count === 1 ? ' badge earned' : ' badges earned')));
  const grid = element('div', 'badge-grid');
  for (const b of badges) {
    const cell = element('div', b.owned ? 'earned' : 'locked');
    cell.append(art(b.art), element('strong', '', b.name), element('small', '', b.owned ? 'Earned' : b.goal));
    grid.append(cell);
  }
  body.append(grid);
  return body;
}

export const PROFILE_AVATARS = [4, 5, 2, 0, 1, 3, 6, 7, 8];

export function profilePanel(account, badges, onSelectAvatar) {
  const wrap = element('div', 'profile-content');
  const avatarTitle = element('h3', 'profile-heading', 'Choose Your Cat Avatar');
  const avatarGrid = element('div', 'avatar-grid');
  const current = Number.isInteger(account.avatar) ? account.avatar : 4;
  for (const id of PROFILE_AVATARS) {
    const btn = element('button', 'avatar-pick' + (id === current ? ' active' : ''));
    btn.type = 'button';
    btn.setAttribute('aria-label', cafeColor(id) + ' cat avatar');
    btn.setAttribute('aria-pressed', String(id === current));
    const img = new Image();
    img.src = portrait(id);
    img.alt = '';
    img.draggable = false;
    btn.append(img);
    btn.onclick = () => {
      popupSound('sfx_click_button');
      for (const other of avatarGrid.querySelectorAll('.avatar-pick')) {
        other.classList.remove('active');
        other.setAttribute('aria-pressed', 'false');
      }
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      onSelectAvatar?.(id);
    };
    avatarGrid.append(btn);
  }
  const earned = badges.filter(b => b.owned).length;
  const badgesTitle = element('h3', 'profile-heading', `Badges ${earned}/${badges.length}`);
  wrap.append(avatarTitle, avatarGrid, badgesTitle, badgeGrid(badges));
  return wrap;
}
