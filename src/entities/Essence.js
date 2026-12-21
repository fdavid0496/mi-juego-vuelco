/**
 * Esencia: pieza fusionable del caldero (niveles 1..MAX_LEVEL).
 * Sus datos visuales y de puntuación vienen de config/pieces.js.
 */

import { Entity, ENTITY_TYPES } from './Entity.js';
import { getPiece, isMaxLevel } from '../config/pieces.js';

export class Essence extends Entity {
  /**
   * @param {import('../physics/World.js').World} world
   * @param {object} options
   * @param {number} options.level
   * @param {number} options.x
   * @param {number} options.y
   * @param {boolean} [options.fromMerge] Nacida de una fusión (anima su aparición).
   */
  constructor(world, { level, x, y, fromMerge = false }) {
    const def = getPiece(level);
    super(world, { x, y, radius: def.radius });

    this.type = ENTITY_TYPES.ESSENCE;
    this.level = level;
    this.def = def;
    this.fromMerge = fromMerge;
    // Las soltadas aparecen ya a tamaño completo; las de fusión hacen "pop".
    this.spawnProgress = fromMerge ? 0 : 1;

    /**
     * Bloqueo de fusión: se activa cuando la esencia ya participa en una
     * fusión este paso, para que no se fusione dos veces a la vez.
     */
    this.mergeLocked = false;
  }

  get isMaxLevel() {
    return isMaxLevel(this.level);
  }

  /** Indica si puede fusionarse con otra entidad. */
  canMergeWith(other) {
    return (
      other !== this &&
      other?.type === ENTITY_TYPES.ESSENCE &&
      other.level === this.level &&
      !this.destroyed &&
      !other.destroyed &&
      !this.mergeLocked &&
      !other.mergeLocked
    );
  }
}
