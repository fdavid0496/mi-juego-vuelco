/**
 * Piedra bloqueada: no se fusiona con nada y solo estorba.
 * Se rompe cuando ocurren fusiones pegadas a ella:
 *  - normal: 1 golpe
 *  - reforzada: 2 golpes (se agrieta tras el primero)
 */

import { Entity, ENTITY_TYPES } from './Entity.js';
import { STONE, PHYSICS } from '../config/constants.js';
import { STONE_TYPES } from '../config/pieces.js';
import { rng } from '../utils/random.js';
import { clamp01 } from '../utils/math.js';

/** Duración del destello visual al recibir un golpe. */
const HIT_FLASH_TIME = 0.25;

export class Stone extends Entity {
  /**
   * @param {import('../physics/World.js').World} world
   * @param {object} options
   * @param {number} options.x
   * @param {number} options.y
   * @param {string} [options.kind] STONE_TYPES.NORMAL | STONE_TYPES.REINFORCED
   */
  constructor(world, { x, y, kind = STONE_TYPES.NORMAL }) {
    if (!Object.values(STONE_TYPES).includes(kind)) {
      throw new RangeError(`Tipo de piedra inválido: ${kind}`);
    }
    super(world, {
      x,
      y,
      radius: STONE.RADIUS,
      density: PHYSICS.DENSITY * STONE.DENSITY_MULTIPLIER,
    });

    this.type = ENTITY_TYPES.STONE;
    this.kind = kind;
    this.maxHits = kind === STONE_TYPES.REINFORCED ? STONE.REINFORCED_HITS : STONE.NORMAL_HITS;
    this.hitsRemaining = this.maxHits;

    /** Semilla para que el render dibuje siempre las mismas grietas para esta piedra. */
    this.crackSeed = rng.int(1, 0xffffff);
    /** Tiempo restante del destello de golpe. */
    this.hitFlash = 0;
  }

  get isReinforced() {
    return this.kind === STONE_TYPES.REINFORCED;
  }

  /** Daño acumulado de 0 (intacta) a 1 (rota). */
  get damage() {
    return 1 - this.hitsRemaining / this.maxHits;
  }

  get isCracked() {
    return this.hitsRemaining < this.maxHits && this.hitsRemaining > 0;
  }

  /** Intensidad actual del destello de golpe (0..1). */
  get flashIntensity() {
    return clamp01(this.hitFlash / HIT_FLASH_TIME);
  }

  /** Puntos que da al romperse. */
  get breakScore() {
    return this.isReinforced ? STONE.REINFORCED_BREAK_SCORE : STONE.BREAK_SCORE;
  }

  /**
   * Comprueba si una fusión en (x, y) que crea una pieza de radio `mergeRadius`
   * ocurre lo bastante pegada a la piedra como para golpearla.
   */
  isWithinBlast(x, y, mergeRadius) {
    const dx = this.x - x;
    const dy = this.y - y;
    const reach = this.radius + mergeRadius + STONE.BREAK_DISTANCE;
    return dx * dx + dy * dy <= reach * reach;
  }

  /**
   * Recibe un golpe de una fusión cercana.
   * @returns {boolean} true si la piedra se ha roto con este golpe.
   */
  hit() {
    if (this.destroyed || this.hitsRemaining <= 0) return false;
    this.hitsRemaining--;
    this.hitFlash = HIT_FLASH_TIME;
    this.body.wake();
    return this.hitsRemaining === 0;
  }

  update(dt) {
    super.update(dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
  }
}
