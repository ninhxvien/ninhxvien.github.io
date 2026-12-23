// One plan per stage, in the order of the sim's STAGES. A plan is data: colours, where roads and
// groves lie, which models stand where. Coordinates are sim coordinates, angles are degrees.

import { AIRBASE } from './airbase.js';
import { COAST } from './coast.js';
import { HARBOR } from './harbor.js';
import { HIGHLAND } from './highland.js';
import { RUINS } from './ruins.js';
import { SWAMP } from './swamp.js';

export const PLANS = [COAST, RUINS, HARBOR, SWAMP, HIGHLAND, AIRBASE];
