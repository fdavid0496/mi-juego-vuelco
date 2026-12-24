/**
 * GameLoop: bucle principal con paso fijo de simulación.
 *
 *  - fixedUpdate(step): lógica/física a paso fijo (PHYSICS.FIXED_DT), estable
 *    y determinista sin depender de los FPS.
 *  - update(dt): cosas por frame (animaciones, UI, audio).
 *  - render(alpha): dibujo; alpha (0..1) interpola entre los dos últimos pasos.
 *
 * Protecciones:
 *  - El dt de un frame se limita a MAX_FRAME_TIME (tras un tirón o pestaña oculta).
 *  - Máximo de pasos por frame para evitar la "espiral de la muerte".
 *  - Al volver de una pestaña oculta se reinicia el reloj (sin saltos).
 *  - Un error en un cuadro no detiene el bucle: se avisa con `onError`.
 *  - `simulating = false` congela la simulación (pausa/menú) sin parar el render.
 *
 * raf/now/document son inyectables para poder probarlo sin navegador real.
 */

import { PHYSICS } from '../config/constants.js';

/** Pasos fijos máximos por frame antes de descartar tiempo acumulado. */
const MAX_STEPS_PER_FRAME = 8;

export class GameLoop {
  /**
   * @param {object} opts
   * @param {(step:number)=>void} [opts.fixedUpdate]
   * @param {(dt:number)=>void} [opts.update]
   * @param {(alpha:number)=>void} [opts.render]
   * @param {(error:Error, streak:number)=>void} [opts.onError] `streak`: cuadros seguidos con error.
   * @param {number} [opts.step]
   * @param {(cb:FrameRequestCallback)=>number} [opts.raf]
   * @param {(id:number)=>void} [opts.caf]
   * @param {()=>number} [opts.now] Milisegundos.
   * @param {Document|null} [opts.doc]
   */
  constructor({
    fixedUpdate = () => {},
    update = () => {},
    render = () => {},
    onError = (error) => console.error(error),
    step = PHYSICS.FIXED_DT,
    raf = (cb) => requestAnimationFrame(cb),
    caf = (id) => cancelAnimationFrame(id),
    now = () => performance.now(),
    doc = typeof document !== 'undefined' ? document : null,
  } = {}) {
    this.fixedUpdate = fixedUpdate;
    this.update = update;
    this.render = render;
    this.onError = onError;
    this.step = step;
    this._raf = raf;
    this._caf = caf;
    this._now = now;
    this._doc = doc;

    this.running = false;
    this.simulating = true;
    this.accumulator = 0;
    this.lastTime = 0;
    this.frameId = null;
    /** Pasos fijos ejecutados en total (útil para depurar/probar). */
    this.steps = 0;
    /** Tiempo de simulación descartado por exceso de pasos. */
    this.droppedTime = 0;
    this._errorStreak = 0;

    this._frame = this._frame.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
  }

  start() {
    if (this.running) return this;
    this.running = true;
    this.accumulator = 0;
    this.lastTime = this._now();
    this._doc?.addEventListener('visibilitychange', this._onVisibility);
    this.frameId = this._raf(this._frame);
    return this;
  }

  stop() {
    if (!this.running) return this;
    this.running = false;
    if (this.frameId !== null) this._caf(this.frameId);
    this.frameId = null;
    this._doc?.removeEventListener('visibilitychange', this._onVisibility);
    return this;
  }

  /** Congela o reanuda la simulación (el render y update siguen). */
  setSimulating(on) {
    if (on && !this.simulating) this.accumulator = 0;
    this.simulating = on;
  }

  /** Factor de interpolación actual. */
  get alpha() {
    return this.simulating ? this.accumulator / this.step : 0;
  }

  /**
   * Avanza el bucle un frame con un dt concreto (segundos).
   * Lo usa _frame; también sirve para pruebas deterministas.
   */
  tick(dt) {
    dt = Math.min(Math.max(dt, 0), PHYSICS.MAX_FRAME_TIME);

    if (this.simulating) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= this.step) {
        if (steps >= MAX_STEPS_PER_FRAME) {
          // Demasiado retraso: se descarta en lugar de acumular sin fin
          this.droppedTime += this.accumulator;
          this.accumulator = 0;
          break;
        }
        this.fixedUpdate(this.step);
        this.accumulator -= this.step;
        this.steps++;
        steps++;
        // Si la simulación se congeló durante el paso (fin de partida, pausa)
        if (!this.simulating) {
          this.accumulator = 0;
          break;
        }
      }
    }

    this.update(dt);
    this.render(this.alpha);
  }

  _frame(timestamp) {
    if (!this.running) return;
    const now = timestamp ?? this._now();
    const dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    try {
      this.tick(dt);
      this._errorStreak = 0;
    } catch (error) {
      this._errorStreak++;
      this.onError(error, this._errorStreak);
    }
    if (this.running) this.frameId = this._raf(this._frame);
  }

  _onVisibility() {
    // Al volver a la pestaña: sin salto de tiempo acumulado
    if (this._doc.visibilityState === 'visible') {
      this.lastTime = this._now();
      this.accumulator = 0;
    }
  }
}
