/**
 * Retos del día. Cada fecha tiene uno, igual para todos los jugadores: la lista
 * se recorre en orden, un reto por día.
 *
 * Metas medidas con partidas simuladas de principiante (se logran entre ~1 de
 * cada 4 veces y casi siempre): deben salir en pocos intentos.
 *
 * - type: qué dato de la partida se mide (ver DailyChallenge).
 * - target: valor que hay que alcanzar.
 */

import { getPiece } from './pieces.js';

export const GOAL_TYPES = Object.freeze({
  SCORE: 'score',
  LEVEL: 'level',
  STONES: 'stones',
  COMBO: 'combo',
});

const { SCORE, LEVEL, STONES, COMBO } = GOAL_TYPES;

export const DAILY_GOALS = Object.freeze([
  { type: SCORE, target: 2000 },
  { type: COMBO, target: 5 },
  { type: STONES, target: 12 },
  { type: LEVEL, target: 8 },
  { type: SCORE, target: 2500 },
  { type: STONES, target: 15 },
  { type: COMBO, target: 6 },
  { type: SCORE, target: 3000 },
]);

export const DAILY = Object.freeze({
  KEY: 'daily',
});

/** Texto corto de un reto ("Rompe 12 piedras"). */
export function describeGoal({ type, target }) {
  switch (type) {
    case SCORE: return `Consigue ${target} puntos`;
    case LEVEL: return `Crea la esencia ${getPiece(target).name}`;
    case STONES: return `Rompe ${target} piedras`;
    case COMBO: return `Logra un combo x${target}`;
    default: throw new RangeError(`Tipo de reto inválido: ${type}`);
  }
}
