/**
 * Definición de los 10 niveles de esencia y de las piedras bloqueadas.
 * Datos puros: el aspecto lo interpreta PieceRenderer y la física usa `radius`.
 *
 * - radius: radio lógico de colisión.
 * - color / glow / core: colores base, de resplandor y del núcleo brillante.
 * - symbol: identificador de la runa que dibuja PieceRenderer.
 * - score: puntos que otorga CREAR esta pieza mediante una fusión.
 */

export const PIECES = Object.freeze([
  { level: 1,  name: 'Chispa',    radius: 18,  color: '#ff4d6d', glow: '#ff8fa3', core: '#ffe5ea', symbol: 'dot',      score: 1 },
  { level: 2,  name: 'Gota',      radius: 24,  color: '#ff9f1c', glow: '#ffc46b', core: '#fff1d6', symbol: 'drop',     score: 4 },
  { level: 3,  name: 'Brasa',     radius: 32,  color: '#ffd60a', glow: '#ffe566', core: '#fffbe0', symbol: 'triangle', score: 8 },
  { level: 4,  name: 'Savia',     radius: 41,  color: '#70e000', glow: '#a7f25c', core: '#eaffd6', symbol: 'leaf',     score: 13 },
  { level: 5,  name: 'Bruma',     radius: 52,  color: '#2ec4b6', glow: '#7ae5db', core: '#e0fffb', symbol: 'wave',     score: 20 },
  { level: 6,  name: 'Marea',     radius: 65,  color: '#3a86ff', glow: '#86b6ff', core: '#e3eeff', symbol: 'diamond',  score: 28 },
  { level: 7,  name: 'Éter',      radius: 80,  color: '#8338ec', glow: '#b585ff', core: '#f0e5ff', symbol: 'moon',     score: 38 },
  { level: 8,  name: 'Astral',    radius: 97,  color: '#d63bd6', glow: '#f08bf0', core: '#ffe3ff', symbol: 'star',     score: 50 },
  { level: 9,  name: 'Quimera',   radius: 118, color: '#f2f2f2', glow: '#ffffff', core: '#ffffff', symbol: 'eye',      score: 64 },
  { level: 10, name: 'Espíritu',  radius: 145, color: '#ffbe0b', glow: '#fff3b0', core: '#ffffff', symbol: 'spirit',   score: 80 },
]);

export const MIN_LEVEL = 1;
export const MAX_LEVEL = PIECES.length;

/**
 * Tabla de aparición al soltar: solo niveles 1–4, más seguido las pequeñas.
 * Los pesos son relativos (aquí suman 100 → equivalen a porcentajes).
 */
export const SPAWN_TABLE = Object.freeze([
  { level: 1, weight: 40 },
  { level: 2, weight: 30 },
  { level: 3, weight: 20 },
  { level: 4, weight: 10 },
]);

/** Tipos de piedra bloqueada. */
export const STONE_TYPES = Object.freeze({
  NORMAL: 'normal',
  REINFORCED: 'reinforced',
});

/** Aspecto visual de las piedras. */
export const STONE_STYLES = Object.freeze({
  [STONE_TYPES.NORMAL]: {
    color: '#2b2838',
    edge: '#4a4560',
    crack: '#9d8cff',
  },
  [STONE_TYPES.REINFORCED]: {
    color: '#1c1a26',
    edge: '#6b5f8a',
    crack: '#ff6b9d',
    rune: '#7a6cff', // Sello que se apaga al agrietarse
  },
});

/**
 * Devuelve la definición de un nivel de esencia.
 * @param {number} level 1..MAX_LEVEL
 */
export function getPiece(level) {
  const piece = PIECES[level - 1];
  if (!piece) throw new RangeError(`Nivel de pieza inválido: ${level}`);
  return piece;
}

/** Indica si `level` es el nivel máximo (no puede evolucionar más). */
export function isMaxLevel(level) {
  return level >= MAX_LEVEL;
}
