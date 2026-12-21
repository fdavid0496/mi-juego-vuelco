/**
 * DangerLine: la línea límite de la parte superior del caldero.
 *
 *  - Una pieza "rebasa" la línea si su borde superior queda por encima de
 *    DANGER.LINE_Y. Las recién soltadas son inmunes durante NEW_PIECE_IMMUNITY.
 *  - Mientras alguna pieza la rebase, corre un temporizador de aviso.
 *  - Si ninguna la rebasa, el aviso se cancela y el temporizador vuelve a 0.
 *  - Si el temporizador llega a GRACE_TIME, se emite GAME_OVER (una sola vez).
 */

import { DANGER, EVENTS } from '../config/constants.js';
import { clamp01 } from '../utils/math.js';

export class DangerLine {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   */
  constructor({ state, bus }) {
    this.state = state;
    this.bus = bus;
    this._triggered = false;
    /** Entidades que rebasan la línea en este momento (para resaltarlas en el render). */
    this.offenders = [];
  }

  /** Reinicia para una partida nueva. */
  start() {
    this.state.dangerTimer = 0;
    this.state.inDanger = false;
    this._triggered = false;
    this.offenders = [];
  }

  /** Progreso del aviso de 0 (sin peligro) a 1 (fin de partida). */
  get progress() {
    return clamp01(this.state.dangerTimer / DANGER.GRACE_TIME);
  }

  /** Segundos que quedan antes de perder (para mostrar la cuenta atrás). */
  get timeLeft() {
    return Math.max(0, DANGER.GRACE_TIME - this.state.dangerTimer);
  }

  /** Indica si una entidad cuenta como que rebasa la línea. */
  static isOffending(entity) {
    return !entity.destroyed && entity.age >= DANGER.NEW_PIECE_IMMUNITY && entity.top < DANGER.LINE_Y;
  }

  update(dt) {
    const s = this.state;
    if (!s.isPlaying || this._triggered) return;

    this.offenders = s.entities.filter(DangerLine.isOffending);

    if (this.offenders.length > 0) {
      if (!s.inDanger) {
        s.inDanger = true;
        this.bus.emit(EVENTS.DANGER_START, { timeLeft: this.timeLeft });
      }
      s.dangerTimer += dt;
      if (s.dangerTimer >= DANGER.GRACE_TIME) {
        s.dangerTimer = DANGER.GRACE_TIME;
        this._triggered = true;
        this.bus.emit(EVENTS.GAME_OVER, { reason: 'overflow', score: s.score });
      }
    } else if (s.inDanger) {
      s.inDanger = false;
      s.dangerTimer = 0;
      this.bus.emit(EVENTS.DANGER_END, {});
    }
  }
}
