import {isHidden, trueType} from './rules.js';

// Array indices are the persisted color IDs shared with Unity and the level workshop.
export const toyColors = [
  {key: 'red', name: 'Red fox with milk bottle', editorName: 'Đỏ · Cáo ôm bình sữa', tint: '#eb2835'},
  {key: 'blue', name: 'Blue elephant with ice-blue star', editorName: 'Xanh dương · Voi sao xanh băng', tint: '#2275eb'},
  {key: 'yellow', name: 'Yellow-bow bear', editorName: 'Vàng · Gấu nơ vàng', tint: '#ffca1a'},
  {key: 'purple', name: 'Purple owl', editorName: 'Tím · Cú', tint: '#9e50d4'},
  {key: 'pink', name: 'Pink pig', editorName: 'Hồng · Lợn', tint: '#ff79ad'},
  {key: 'orange', name: 'Carrot capybara', editorName: 'Cam · Capybara', tint: '#ff8b28'},
  {key: 'cyan', name: 'Cyan penguin', editorName: 'Xanh lơ · Cánh cụt', tint: '#20c6df'},
  {key: 'green', name: 'Green frog', editorName: 'Xanh lá · Ếch', tint: '#24ba82'},
  {key: 'lavender', name: 'Lavender cat', editorName: 'Tím nhạt · Mèo', tint: '#bca0ed'},
  {key: 'teal', name: 'Teal turtle', editorName: 'Xanh ngọc · Rùa', tint: '#39bfa9'},
];

let set = 'classic';
export function setBoardSkin(id) { set = id; }

const spriteRoot = 'sprites/plush_shop/';
export const mysteryBag = spriteRoot + 'mystery_bag.png';

export function toySprite(type) {
  if (isHidden(type)) return mysteryBag;
  const key = toyColors[trueType(type)]?.key;
  if (key && set !== 'classic') return 'modern/' + set + '_' + key + '.webp';
  return key && spriteRoot + 'plush_' + key + '.png';
}

export function binSprite(type) {
  return spriteRoot + 'bin_' + (toyColors[type]?.key ?? 'neutral') + '.png';
}

export function toyName(type) {
  return isHidden(type) ? 'Mystery toy' : toyColors[trueType(type)]?.name ?? 'Toy ' + trueType(type);
}

export function toyTint(type) {
  return toyColors[trueType(type)]?.tint ?? '#eee7d7';
}

export const assetUrl = path => path && './assets/' + path;

export const modern = name => './assets/modern/' + name + '.webp';
