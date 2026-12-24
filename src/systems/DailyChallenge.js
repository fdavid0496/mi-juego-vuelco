/**
 * DailyChallenge: el reto del día.
 *
 *  - La fecha local decide el reto y la semilla del azar, así todos los
 *    jugadores reciben el mismo caldero inicial y la misma suerte.
 *  - Se puede intentar sin límite. Al cumplirlo se avisa una vez y la partida sigue.
 *  - La racha cuenta días seguidos cumplidos; se pierde al saltarse uno.
 *  - El día queda fijado al empezar la partida (cruzar la medianoche no la anula).
 */

import { EVENTS } from '../config/constants.js';
import { DAILY, DAILY_GOALS, GOAL_TYPES, describeGoal } from '../config/daily.js';
import { storage } from '../utils/storage.js';

const DAY_MS = 86400000;

/** Dato de la partida que mide cada tipo de reto. */
const VALUE_OF = Object.freeze({
  [GOAL_TYPES.SCORE]: (s) => s.score,
  [GOAL_TYPES.LEVEL]: (s) => s.stats.highestLevel,
  [GOAL_TYPES.STONES]: (s) => s.stats.stonesBroken,
  [GOAL_TYPES.COMBO]: (s) => s.maxCombo,
});

/** Número de día del calendario local (consecutivo, sin saltos por cambio de hora). */
export function dayNumber(date) {
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

export class DailyChallenge {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {() => Date} [deps.now] Inyectable para pruebas.
   */
  constructor({ state, bus, now = () => new Date() }) {
    this.state = state;
    this.bus = bus;
    this.now = now;
    /** true si la partida actual es la del reto. */
    this.active = false;
    this._matchDay = null;

    const saved = storage.get(DAILY.KEY, null);
    this._lastDone = Number.isInteger(saved?.lastDone) ? saved.lastDone : null;
    this._streak = Number.isInteger(saved?.streak) ? saved.streak : 0;

    const check = () => this._check();
    this._unsubscribe = [
      bus.on(EVENTS.SCORE_CHANGED, check),
      bus.on(EVENTS.PIECE_MERGED, check),
      bus.on(EVENTS.STONE_BROKEN, check),
      bus.on(EVENTS.COMBO, check),
    ];
  }

  /** Día de referencia: el de la partida en curso o, si no hay reto en juego, hoy. */
  get day() {
    return this.active ? this._matchDay : dayNumber(this.now());
  }

  get goal() {
    return DAILY_GOALS[this.day % DAILY_GOALS.length];
  }

  get text() {
    return describeGoal(this.goal);
  }

  /** Semilla del azar del día. */
  get seed() {
    return Math.imul(this.day, 0x9e3779b1) >>> 0;
  }

  get isDone() {
    return this._lastDone === this.day;
  }

  /** Días seguidos cumplidos (0 si la racha se rompió). */
  get streak() {
    return this._lastDone !== null && this.day - this._lastDone <= 1 ? this._streak : 0;
  }

  /** Avance en la partida actual. */
  get value() {
    return VALUE_OF[this.goal.type](this.state);
  }

  /**
   * Prepara la partida: del reto o libre.
   * @param {boolean} active
   * @param {number} [day] Día del reto (solo al retomar una partida guardada).
   */
  setActive(active, day = dayNumber(this.now())) {
    this._matchDay = day;
    this.active = active;
  }

  _check() {
    if (!this.active || this.isDone || this.value < this.goal.target) return;
    this._streak = this.streak + 1;
    this._lastDone = this.day;
    storage.set(DAILY.KEY, { lastDone: this._lastDone, streak: this._streak });
    this.bus.emit(EVENTS.DAILY_COMPLETED, { streak: this._streak });
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
