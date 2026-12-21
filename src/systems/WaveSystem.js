/**
 * WaveSystem: sube la oleada de dificultad según la puntuación.
 *
 * La oleada activa (state.wave) la usa Spawner para decidir cada cuántos
 * turnos genera una piedra y de qué tipo. Las oleadas nunca retroceden.
 */

import { EVENTS } from '../config/constants.js';
import { WAVES, getWaveForScore } from '../config/waves.js';

export class WaveSystem {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   */
  constructor({ state, bus }) {
    this.state = state;
    this.bus = bus;
    this._unsubscribe = [bus.on(EVENTS.SCORE_CHANGED, ({ score }) => this.check(score))];
  }

  /** Vuelve a la primera oleada (partida nueva). */
  start() {
    this.state.wave = WAVES[0];
  }

  /**
   * Comprueba si la puntuación alcanza una oleada superior.
   * @returns {boolean} true si la oleada ha cambiado.
   */
  check(score = this.state.score) {
    const target = getWaveForScore(score);
    const previous = this.state.wave;
    if (target.id <= previous.id) return false;

    this.state.wave = target;
    this.bus.emit(EVENTS.WAVE_CHANGED, { wave: target, previous });
    return true;
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
