/**
 * ScoreSystem: convierte los eventos del juego en puntos.
 *
 *  - Fusión: puntos de la pieza creada × multiplicador de combo.
 *  - Nivel máximo + máximo: bonificación grande × multiplicador de combo.
 *  - Tras una Sacudida, las fusiones se multiplican además por BONUS_MULTIPLIER.
 *  - Piedra rota: puntos fijos según su tipo.
 *
 * Multiplicador de combo: x1, x1.5, x2, x2.5… (hasta COMBO_MULTIPLIER_MAX).
 * Guarda el récord en cuanto se supera (cerrar la pestaña no lo pierde).
 */

import { SCORE, SHAKE, EVENTS } from '../config/constants.js';
import { getPiece } from '../config/pieces.js';

/** Multiplicador de puntos para un valor de combo (1 = sin combo). */
export function comboMultiplier(combo) {
  const steps = Math.max(0, combo - 1);
  return Math.min(1 + steps * SCORE.COMBO_MULTIPLIER_STEP, SCORE.COMBO_MULTIPLIER_MAX);
}

export class ScoreSystem {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   */
  constructor({ state, bus }) {
    this.state = state;
    this.bus = bus;

    this._unsubscribe = [
      bus.on(EVENTS.PIECE_MERGED, (e) => this._onMerge(e)),
      bus.on(EVENTS.MAX_LEVEL_MERGED, (e) => this._onMaxMerge(e)),
      bus.on(EVENTS.STONE_BROKEN, (e) => this._onStoneBroken(e)),
    ];
  }

  /** Multiplicador total de una fusión: combo × bono de Sacudida. */
  _mergeMultiplier(combo) {
    const bonus = this.state.shakeBonusTimer > 0 ? SHAKE.BONUS_MULTIPLIER : 1;
    return comboMultiplier(combo) * bonus;
  }

  _onMerge({ level, combo, x, y }) {
    const multiplier = this._mergeMultiplier(combo);
    this.add(getPiece(level).score * multiplier, { x, y, multiplier, reason: 'merge' });
  }

  _onMaxMerge({ combo, x, y }) {
    const multiplier = this._mergeMultiplier(combo);
    this.add(SCORE.MAX_LEVEL_BONUS * multiplier, { x, y, multiplier, reason: 'maxMerge' });
  }

  _onStoneBroken({ score, x, y }) {
    this.add(score, { x, y, multiplier: 1, reason: 'stone' });
  }

  /**
   * Suma puntos y anuncia el cambio (con posición para el texto flotante).
   * @param {number} points
   * @param {{x?:number, y?:number, multiplier?:number, reason?:string}} [info]
   */
  add(points, info = {}) {
    const delta = Math.round(points);
    if (delta <= 0) return;
    const firstHigh = this.state.addScore(delta);
    if (this.state.isNewHighScore) this.state.saveHighScore();
    this.bus.emit(EVENTS.SCORE_CHANGED, { score: this.state.score, delta, ...info });
    if (firstHigh) this.bus.emit(EVENTS.HIGH_SCORE, { score: this.state.score });
  }

  /** Cancela las suscripciones (al destruir la partida). */
  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
