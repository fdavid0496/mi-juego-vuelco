/**
 * ShakeSystem: la Sacudida del caldero.
 *
 * Carga (0..1):
 *  - Empieza llena (INITIAL_CHARGE). Al usarla vuelve a 0.
 *  - +CHARGE_PER_DROP por cada pieza soltada.
 *  - +CHARGE_PER_MERGE por cada fusión.
 *  - +CHARGE_PER_COMBO_MERGE extra por cada fusión encadenada (combo ≥ 2).
 *  - Se llena de golpe al despejar el caldero (EVENTS.DEVOURED).
 *  - Solo se puede usar con la carga completa.
 *
 * Bono: durante BONUS_TIME tras sacudir, las fusiones puntúan más (lo aplica
 * ScoreSystem leyendo state.shakeBonusTimer).
 *
 * Efecto: todas las piezas reciben un golpe seco hacia arriba con un
 * componente lateral aleatorio. Las más grandes (pesadas) saltan menos.
 */

import { SHAKE, EVENTS } from '../config/constants.js';
import { PIECES } from '../config/pieces.js';
import { rng as defaultRng } from '../utils/random.js';
import { clamp01 } from '../utils/math.js';

const MIN_RADIUS = PIECES[0].radius;
const MAX_RADIUS = PIECES[PIECES.length - 1].radius;
/** Giro aleatorio máximo que recibe cada pieza (rad/s). */
const MAX_SPIN = 6;

export class ShakeSystem {
  /**
   * @param {object} deps
   * @param {import('../physics/World.js').World} deps.world
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('../utils/random.js').Random} [deps.rng]
   */
  constructor({ world, state, bus, rng = defaultRng }) {
    this.world = world;
    this.state = state;
    this.bus = bus;
    this.rng = rng;

    this._unsubscribe = [
      bus.on(EVENTS.PIECE_DROPPED, () => this.addCharge(SHAKE.CHARGE_PER_DROP)),
      bus.on(EVENTS.PIECE_MERGED, (e) => this._onMerge(e)),
      bus.on(EVENTS.MAX_LEVEL_MERGED, (e) => this._onMerge(e)),
      bus.on(EVENTS.DEVOURED, () => this.addCharge(1)),
    ];
  }

  get charge() {
    return this.state.shakeCharge;
  }

  get isReady() {
    return this.state.shakeCharge >= 1;
  }

  canShake() {
    return this.state.isPlaying && this.isReady;
  }

  /** Consume el tiempo de bono. Llamar en cada paso fijo. */
  update(dt) {
    const s = this.state;
    if (s.shakeBonusTimer > 0) s.shakeBonusTimer = Math.max(0, s.shakeBonusTimer - dt);
  }

  _onMerge({ combo }) {
    let amount = SHAKE.CHARGE_PER_MERGE;
    if (combo >= 2) amount += SHAKE.CHARGE_PER_COMBO_MERGE;
    this.addCharge(amount);
  }

  /** Suma carga (limitada a 1) y anuncia el cambio. */
  addCharge(amount) {
    const s = this.state;
    if (s.shakeCharge >= 1) return;
    const before = s.shakeCharge;
    // Redondeo para evitar errores de coma flotante (0.1 × 10 = 0.9999…)
    s.shakeCharge = clamp01(Math.round((s.shakeCharge + amount) * 1000) / 1000);
    this._emitCharge(before < 1 && s.shakeCharge >= 1);
  }

  /**
   * Ejecuta la sacudida si está disponible.
   * @returns {boolean} true si se ha sacudido.
   */
  shake() {
    if (!this.canShake()) return false;

    this.world.wakeAll();
    for (const body of this.world.bodies) {
      if (body.isStatic || body.removed) continue;
      // 1 = pieza más pequeña, (1 - MASS_INFLUENCE) = la más grande
      const sizeT = clamp01((body.radius - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS));
      const factor = 1 - SHAKE.MASS_INFLUENCE * sizeT;

      const up = (SHAKE.IMPULSE_UP + this.rng.range(-1, 1) * SHAKE.IMPULSE_UP_VARIANCE) * factor;
      const side = this.rng.range(-1, 1) * SHAKE.IMPULSE_SIDE * factor;
      body.applyImpulse(side * body.mass, -up * body.mass);
      body.angularVelocity += this.rng.range(-MAX_SPIN, MAX_SPIN);
    }

    const s = this.state;
    s.shakeCharge = 0;
    s.shakeBonusTimer = SHAKE.BONUS_TIME;
    s.stats.shakesUsed++;
    this.bus.emit(EVENTS.SHAKE_USED, {
      intensity: SHAKE.CAMERA_SHAKE,
      duration: SHAKE.CAMERA_SHAKE_TIME,
    });
    this._emitCharge(false);
    return true;
  }

  _emitCharge(becameReady) {
    this.bus.emit(EVENTS.SHAKE_CHARGE_CHANGED, {
      charge: this.state.shakeCharge,
      ready: this.isReady,
      becameReady,
    });
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
