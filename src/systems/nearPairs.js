import { PAIRS, PHYSICS } from '../config/constants.js';

/**
 * Parejas de esencias iguales, asentadas y cercanas que no se tocan.
 * @param {import('../core/GameState.js').GameState} state
 * @returns {Array<[import('../entities/Essence.js').Essence, import('../entities/Essence.js').Essence]>}
 */
export function findNearPairs(state) {
  const settled = state.essences.filter(
    (e) => e.age > PAIRS.SETTLE_TIME && Math.hypot(e.body.velocity.x, e.body.velocity.y) < PAIRS.SETTLE_SPEED,
  );
  const pairs = [];
  for (let i = 0; i < settled.length; i++) {
    for (let j = i + 1; j < settled.length; j++) {
      const a = settled[i];
      const b = settled[j];
      if (a.level !== b.level) continue;
      const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
      if (gap > PHYSICS.TOUCH_TOLERANCE && gap <= PAIRS.GAP) pairs.push([a, b]);
    }
  }
  return pairs;
}
