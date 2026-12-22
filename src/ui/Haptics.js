/**
 * Haptics: vibración del dispositivo en los momentos con peso.
 *
 * Donde no existe `navigator.vibrate` (iPhone, computadores) no hace nada.
 * Si el jugador silencia el juego, tampoco vibra.
 */

import { EVENTS, HAPTICS } from '../config/constants.js';

export class Haptics {
  /**
   * @param {object} deps
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {() => boolean} deps.isMuted
   * @param {(pattern:number|number[]) => void} [deps.vibrate] Inyectable para pruebas.
   */
  constructor({ bus, isMuted, vibrate = (pattern) => navigator.vibrate?.(pattern) }) {
    const play = (pattern) => {
      if (!isMuted()) vibrate(pattern);
    };
    this._unsubscribe = [
      bus.on(EVENTS.PIECE_MERGED, ({ level }) => level >= HAPTICS.MERGE_MIN_LEVEL && play(HAPTICS.MERGE)),
      bus.on(EVENTS.MAX_LEVEL_MERGED, () => play(HAPTICS.MAX_MERGE)),
      bus.on(EVENTS.STONE_BROKEN, () => play(HAPTICS.STONE_BREAK)),
      bus.on(EVENTS.SHAKE_USED, () => play(HAPTICS.SHAKE)),
      bus.on(EVENTS.GAME_OVER, () => play(HAPTICS.GAME_OVER)),
    ];
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
