/**
 * Tutorial: enseña jugando, sin textos previos ni pantallas.
 *
 * Pasos (cada uno termina cuando el jugador hace la acción):
 *  1. AIM:   la pieza en mano se mueve sola con una mano que muestra el gesto,
 *            hasta que el jugador apunta por su cuenta. Termina al soltar.
 *  2. MERGE: se pide juntar dos iguales. Termina con la primera fusión.
 *  3. WAIT:  sin avisos. La Sacudida sigue oculta hasta que sirva para algo:
 *            varias parejas iguales cerca sin tocarse (o tras MAX_TURNS).
 *  4. SHAKE: aparece el botón y se señalan las parejas. Termina al sacudir.
 *  5. DONE:  no vuelve a mostrarse (se recuerda entre visitas).
 *
 * Solo decide el paso y lo anuncia; el dibujo es cosa de Renderer y HUD.
 */

import { TUTORIAL, PHYSICS, BOWL, EVENTS } from '../config/constants.js';
import { storage } from '../utils/storage.js';

export const TUTORIAL_STEPS = Object.freeze({
  AIM: 'aim',
  MERGE: 'merge',
  WAIT: 'wait',
  SHAKE: 'shake',
  DONE: 'done',
});

const { AIM, MERGE, WAIT, SHAKE, DONE } = TUTORIAL_STEPS;

export class Tutorial {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('./Spawner.js').Spawner} deps.spawner
   */
  constructor({ state, bus, spawner }) {
    this.state = state;
    this.bus = bus;
    this.spawner = spawner;

    const saved = storage.get(TUTORIAL.KEY, AIM);
    this.step = saved === WAIT || saved === DONE ? saved : AIM;
    /** Parejas iguales cercanas sin tocarse (para señalarlas en el render). */
    this.pairs = [];
    /** true mientras la pieza se mueve sola para mostrar el gesto. */
    this.demo = false;
    this._shakeKnown = false;
    this._time = 0;
    this._checkTimer = 0;

    this._unsubscribe = [
      bus.on(EVENTS.GAME_START, () => this.start()),
      bus.on(EVENTS.PIECE_DROPPED, () => this.step === AIM && this._setStep(MERGE)),
      bus.on(EVENTS.PIECE_MERGED, () => this.step === MERGE && this._setStep(this._shakeKnown ? DONE : WAIT)),
      bus.on(EVENTS.SHAKE_USED, () => this._onShake()),
    ];
  }

  /** Partida nueva: repite el paso pendiente (la Sacudida espera otra ocasión). */
  start() {
    this._time = 0;
    this._checkTimer = 0;
    this._setStep(this.step === SHAKE ? WAIT : this.step);
    this.demo = this.step === AIM;
  }

  /** El jugador ha apuntado por su cuenta: la demostración se detiene. */
  notifyAim() {
    this.demo = false;
  }

  update(dt) {
    if (this.step === DONE || !this.state.isPlaying) return;
    if (this.step === AIM) {
      this._time += dt;
      if (this.demo) {
        const center = (BOWL.LEFT + BOWL.RIGHT) / 2;
        this.spawner.setAim(center + Math.sin(this._time * TUTORIAL.DEMO_SPEED) * TUTORIAL.DEMO_RANGE);
      }
      return;
    }
    if (this.step !== WAIT && this.step !== SHAKE) return;

    this._checkTimer -= dt;
    if (this._checkTimer > 0) return;
    this._checkTimer = TUTORIAL.CHECK_INTERVAL;
    this.pairs = this._findPairs();
    if (this.step !== WAIT) return;
    const { turn } = this.state;
    const useful = this.pairs.length >= TUTORIAL.MIN_PAIRS && turn >= TUTORIAL.MIN_TURNS;
    if (useful || turn >= TUTORIAL.MAX_TURNS) this._setStep(SHAKE);
  }

  _onShake() {
    if (this.step === WAIT || this.step === SHAKE) this._setStep(DONE);
    else this._shakeKnown = true; // La descubrió por su cuenta (teclado): no hace falta enseñarla
  }

  /** Parejas de esencias iguales, asentadas y cercanas que no se tocan. */
  _findPairs() {
    const settled = this.state.essences.filter(
      (e) =>
        e.age > TUTORIAL.SETTLE_TIME &&
        Math.hypot(e.body.velocity.x, e.body.velocity.y) < TUTORIAL.SETTLE_SPEED,
    );
    const pairs = [];
    for (let i = 0; i < settled.length; i++) {
      for (let j = i + 1; j < settled.length; j++) {
        const a = settled[i];
        const b = settled[j];
        if (a.level !== b.level) continue;
        const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
        if (gap > PHYSICS.TOUCH_TOLERANCE && gap <= TUTORIAL.PAIR_GAP) pairs.push([a, b]);
      }
    }
    return pairs;
  }

  _setStep(step) {
    this.step = step;
    if (step !== SHAKE) this.pairs = [];
    if (step !== AIM) this.demo = false;
    // Solo se recuerda lo ya aprendido; una lección a medias se repite.
    if (step === WAIT || step === DONE) storage.set(TUTORIAL.KEY, step);
    this.bus.emit(EVENTS.TUTORIAL_STEP, { step });
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
