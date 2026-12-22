/**
 * Estado de una partida: única fuente de verdad de los datos de juego.
 *
 * Es un contenedor de datos con ayudas mínimas; las reglas viven en los
 * sistemas (systems/*), que leen y modifican este estado y anuncian los
 * cambios por el EventBus.
 */

import { SHAKE, SCORE } from '../config/constants.js';
import { WAVES } from '../config/waves.js';
import { ENTITY_TYPES } from '../entities/Entity.js';
import { storage } from '../utils/storage.js';

/** Fases del juego. */
export const PHASES = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'gameOver',
});

/** Tipos de elemento en la cola de piezas (actual / siguiente). */
export const QUEUE_KINDS = Object.freeze({
  ESSENCE: 'essence',
  STONE: 'stone',
});

export class GameState {
  constructor() {
    this.phase = PHASES.MENU;
    this.highScore = storage.get(SCORE.HIGH_SCORE_KEY, 0);
    this.reset();
  }

  /** Deja el estado listo para una partida nueva (conserva el récord). */
  reset() {
    /** @type {Array<import('../entities/Essence.js').Essence|import('../entities/Stone.js').Stone>} */
    this.entities = [];

    // Puntuación
    this.score = 0;
    this.isNewHighScore = false;
    this.previousBest = this.highScore; // Récord al empezar la partida

    // Turnos y cola de piezas
    this.turn = 0;                 // Piezas soltadas en la partida
    this.turnsSinceStone = 0;      // Para el intervalo de piedras de la oleada
    this.lastWasStone = false;     // Regla: nunca dos piedras seguidas
    /** @type {{kind:string, level?:number, stoneKind?:string}|null} */
    this.current = null;           // Pieza en la mano
    /** @type {{kind:string, level?:number, stoneKind?:string}|null} */
    this.next = null;              // Vista previa
    this.aimX = 0;                 // Posición horizontal de apuntado (coordenadas lógicas)
    this.dropCooldown = 0;

    // Combo
    this.combo = 0;                // Fusiones encadenadas actuales
    this.comboTimer = 0;           // Tiempo restante para encadenar
    this.maxCombo = 0;

    // Sacudida
    this.shakeCharge = SHAKE.INITIAL_CHARGE; // 0..1
    this.shakeBonusTimer = 0;      // Segundos restantes de puntos extra tras sacudir

    // Oleadas
    this.wave = WAVES[0];

    // Línea límite
    this.dangerTimer = 0;          // Segundos acumulados sobre la línea
    this.inDanger = false;

    // Estadísticas de la partida
    this.stats = {
      merges: 0,
      highestLevel: 0,
      stonesBroken: 0,
      shakesUsed: 0,
      time: 0,
    };
  }

  // ---------- Fase ----------

  get isPlaying() {
    return this.phase === PHASES.PLAYING;
  }

  get isPaused() {
    return this.phase === PHASES.PAUSED;
  }

  get isGameOver() {
    return this.phase === PHASES.GAME_OVER;
  }

  setPhase(phase) {
    if (!Object.values(PHASES).includes(phase)) {
      throw new RangeError(`Fase inválida: ${phase}`);
    }
    this.phase = phase;
  }

  // ---------- Entidades ----------

  addEntity(entity) {
    this.entities.push(entity);
    return entity;
  }

  /** Quita del estado las entidades destruidas (llamar una vez por paso). */
  pruneDestroyed() {
    let write = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.destroyed) this.entities[write++] = e;
    }
    this.entities.length = write;
  }

  get essences() {
    return this.entities.filter((e) => e.type === ENTITY_TYPES.ESSENCE && !e.destroyed);
  }

  get stones() {
    return this.entities.filter((e) => e.type === ENTITY_TYPES.STONE && !e.destroyed);
  }

  /** Destruye todas las entidades (al reiniciar). */
  clearEntities() {
    for (const e of this.entities) e.destroy();
    this.entities.length = 0;
  }

  // ---------- Puntuación ----------

  /**
   * Suma puntos y actualiza el récord si se supera.
   * @returns {boolean} true si en esta suma se batió el récord por primera vez.
   */
  addScore(points) {
    this.score += Math.round(points);
    if (this.score > this.highScore) {
      const firstTime = !this.isNewHighScore;
      this.highScore = this.score;
      this.isNewHighScore = true;
      return firstTime;
    }
    return false;
  }

  /** Guarda el récord de forma persistente. */
  saveHighScore() {
    storage.set(SCORE.HIGH_SCORE_KEY, this.highScore);
  }
}
