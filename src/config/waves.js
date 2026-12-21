/**
 * Oleadas de dificultad según la puntuación.
 *
 * - minScore: puntuación desde la que se activa la oleada.
 * - stoneInterval: cada cuántos turnos cae una piedra (null = no caen).
 * - reinforcedChance: probabilidad (0..1) de que la piedra sea reforzada.
 *
 * Reglas globales (aplicadas por Spawner / WaveSystem):
 * - La piedra se anuncia siempre en la vista previa de "siguiente".
 * - Nunca caen dos piedras seguidas.
 */

export const WAVES = Object.freeze([
  { id: 1, name: 'Calma',     minScore: 0,    stoneInterval: null, reinforcedChance: 0 },
  { id: 2, name: 'Impureza',  minScore: 500,  stoneInterval: 12,   reinforcedChance: 0 },
  { id: 3, name: 'Corrosión', minScore: 1500, stoneInterval: 9,    reinforcedChance: 0.25 },
  { id: 4, name: 'Petrificación', minScore: 3500, stoneInterval: 7, reinforcedChance: 0.5 },
]);

/** Prohíbe dos piedras consecutivas en la cola de piezas. */
export const NO_CONSECUTIVE_STONES = true;

/**
 * Devuelve la oleada activa para una puntuación dada.
 * @param {number} score
 */
export function getWaveForScore(score) {
  let current = WAVES[0];
  for (const wave of WAVES) {
    if (score >= wave.minScore) current = wave;
    else break;
  }
  return current;
}
