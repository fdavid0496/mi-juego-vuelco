/**
 * PairHint: señala las parejas que una Sacudida podría juntar.
 *
 * Solo cuando la Sacudida está cargada y el jugador ya la conoce (durante el
 * tutorial las señala Tutorial, con más fuerza). Avisa de la oportunidad; no
 * dice cuándo sacudir.
 */

import { EVENTS, PAIRS } from '../config/constants.js';
import { TUTORIAL_STEPS } from './Tutorial.js';
import { findNearPairs } from './nearPairs.js';

export class PairHint {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('./Tutorial.js').Tutorial} deps.tutorial
   */
  constructor({ state, bus, tutorial }) {
    this.state = state;
    this.tutorial = tutorial;
    this.pairs = [];
    this._checkTimer = 0;
    this._unsubscribe = [EVENTS.GAME_START, EVENTS.SHAKE_USED].map((event) => bus.on(event, () => this._clear()));
  }

  _clear() {
    this.pairs = [];
    this._checkTimer = 0;
  }

  update(dt) {
    this._checkTimer -= dt;
    if (this._checkTimer > 0) return;
    this._checkTimer = PAIRS.CHECK_INTERVAL;
    const useful = this.state.shakeCharge >= 1 && this.tutorial.step === TUTORIAL_STEPS.DONE;
    this.pairs = useful ? findNearPairs(this.state) : [];
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
