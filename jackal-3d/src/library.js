// Every fixed-shape model, by name ("tank.body", "boss1.turret"). Built by art/build.sh.

import { OPTIONS } from './config.js';
import { parseGlb } from './glb.js';

export const FAMILIES = ['armor', 'player', 'kits', 'arms', 'infantry', 'forts', 'squad', 'boss1', 'boss2', 'boss3', 'boss4', 'boss5', 'boss6', 'buildings', 'props', 'ops', 'nature', 'built'];

/** Built once for all devices: they are drawn by the hundred and already small. */
const ONE_SIZE = new Set(['nature', 'built']);

const models = new Map();

export async function loadLibrary(families = FAMILIES) {
  await Promise.all(families.map(async family => {
    const lite = OPTIONS.lite && !ONE_SIZE.has(family);
    let res = await fetch(new URL(`../models/${family}${lite ? '.lite' : ''}.glb`, import.meta.url));
    if (!res.ok && lite) res = await fetch(new URL(`../models/${family}.glb`, import.meta.url));
    if (!res.ok) {
      console.info(`models/${family}.glb: HTTP ${res.status}`);
      return;
    }
    for (const [name, geometry] of Object.entries(parseGlb(await res.arrayBuffer()))) {
      if (models.has(name)) console.error(`two models are called ${name}`);
      models.set(name, geometry);
    }
  }));
  return models;
}

export function model(name) {
  const g = models.get(name);
  if (!g) throw new Error(`no model named ${name}`);
  return g;
}

/** Registers a model put together by code; `make` runs only when the name is new. */
export function addModel(name, make) {
  if (!models.has(name)) models.set(name, make());
}

export const hasModel = name => models.has(name);
