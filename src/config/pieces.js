/**
 * Definición de los 10 niveles de esencia y de las piedras bloqueadas.
 * Datos puros: el aspecto lo interpreta PieceRenderer y la física usa `radius`.
 *
 * - radius: radio lógico de colisión.
 * - color / glow / core: colores base, de resplandor y del núcleo brillante.
 * - rune: (opcional) color de la runa; por defecto se usa `core`. Para piezas claras.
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
  { level: 7,  name: 'Éter',      radius: 78,  color: '#8338ec', glow: '#b585ff', core: '#f0e5ff', symbol: 'moon',     score: 38 },
  { level: 8,  name: 'Astral',    radius: 89,  color: '#d63bd6', glow: '#f08bf0', core: '#ffe3ff', symbol: 'star',     score: 50 },
  { level: 9,  name: 'Quimera',   radius: 102, color: '#f2f2f2', glow: '#ffffff', core: '#ffffff', rune: '#2a1a4a', symbol: 'eye',      score: 64 },
  { level: 10, name: 'Espíritu',  radius: 117, color: '#ffbe0b', glow: '#fff3b0', core: '#ffffff', symbol: 'spirit',   score: 80 },
]);

export const MIN_LEVEL = 1;
export const MAX_LEVEL = PIECES.length;

/**
 * Etapas de aparición al soltar, según la esencia más alta CREADA en la partida.
 * Se empieza solo con niveles 1–2; los niveles 3 y 4 entran con poca
 * frecuencia cuando el jugador ya domina piezas mayores, y nunca retroceden.
 * Las últimas etapas dan piezas mayores para que el Espíritu sea alcanzable.
 *
 * - minLevel: nivel más alto creado desde el que se activa la etapa.
 * - table: pesos relativos (suman 100 → equivalen a porcentajes).
 */
export const SPAWN_STAGES = Object.freeze([
  { minLevel: 0, table: [{ level: 1, weight: 60 }, { level: 2, weight: 40 }] },
  { minLevel: 5, table: [{ level: 1, weight: 50 }, { level: 2, weight: 35 }, { level: 3, weight: 15 }] },
  { minLevel: 6, table: [{ level: 1, weight: 44 }, { level: 2, weight: 32 }, { level: 3, weight: 19 }, { level: 4, weight: 5 }] },
  { minLevel: 7, table: [{ level: 1, weight: 40 }, { level: 2, weight: 30 }, { level: 3, weight: 20 }, { level: 4, weight: 10 }] },
  { minLevel: 8, table: [{ level: 1, weight: 25 }, { level: 2, weight: 28 }, { level: 3, weight: 27 }, { level: 4, weight: 20 }] },
  { minLevel: 9, table: [{ level: 2, weight: 20 }, { level: 3, weight: 40 }, { level: 4, weight: 40 }] },
]);

/** Tabla de la última etapa (reparto completo). */
export const SPAWN_TABLE = SPAWN_STAGES[SPAWN_STAGES.length - 1].table;

/**
 * Tabla de aparición activa según la esencia más alta creada.
 * @param {number} highestLevel 0 si aún no hubo fusiones.
 */
export function getSpawnTable(highestLevel) {
  let current = SPAWN_STAGES[0];
  for (const stage of SPAWN_STAGES) {
    if (highestLevel >= stage.minLevel) current = stage;
    else break;
  }
  return current.table;
}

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
