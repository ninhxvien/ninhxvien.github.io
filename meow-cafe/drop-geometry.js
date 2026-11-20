const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

export function poseFromRect({left, top, width, height}) {
  return {centerX: left + width / 2, centerY: top + height / 2, width, height, scale: 1, rotation: 0};
}

export function settleDuration(distance, returning) {
  return returning ? clamp(160 + distance * .55, 175, 420) : clamp(135 + distance * .42, 145, 300);
}

export function settleSlope(start, target, duration) {
  const dx = target.centerX - start.centerX, dy = target.centerY - start.centerY;
  const distanceSquared = dx * dx + dy * dy;
  if (distanceSquared < 1) return 0;
  const speedTowardSlot = (start.vx ?? 0) * dx + (start.vy ?? 0) * dy;
  return clamp(speedTowardSlot * (duration / 1000) / distanceSquared, 0, 1.25);
}

/** A finite cubic with the release slope and zero slope at the slot.
 * Every flower in the segment shares the same position progress, so their order
 * is preserved while the curved chain straightens. */
export function sampleSettle(start, target, fraction, slope, pose = {}) {
  const t = clamp(fraction, 0, 1);
  const relax = t * t * (3 - 2 * t);
  const travel = relax + slope * t * (1 - t) ** 2;
  pose.centerX = mix(start.centerX, target.centerX, travel);
  pose.centerY = mix(start.centerY, target.centerY, travel);
  pose.width = mix(start.width, target.width, relax);
  pose.height = mix(start.height, target.height, relax);
  pose.scale = mix(start.scale, 1, relax);
  pose.rotation = mix(start.rotation, 0, relax);
  return pose;
}

// One curve owns the sprite's travel and lift. Both the arc and release
// tangent vanish at touchdown, including when the perch moves mid-flight.
export function samplePerchHop(start, target, fraction, duration, lift, pose = {}) {
  const t = clamp(fraction,0,1);
  sampleSettle(start,target,t,0,pose);
  const carry = duration/1000 * t * (1-t)**3;
  const distance=Math.hypot(target.centerX-start.centerX,target.centerY-start.centerY);
  const maxSpeed=Math.min(start.height*14,(distance+start.height*.10)*3400/duration);
  const arc = 16 * t*t * (1-t)*(1-t);
  pose.centerX += clamp(start.vx ?? 0,-maxSpeed,maxSpeed)*carry;
  pose.centerY += clamp(start.vy ?? 0,-maxSpeed,maxSpeed)*carry - lift*arc;
  return pose;
}
