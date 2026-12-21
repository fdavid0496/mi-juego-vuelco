/**
 * Base común de las entidades del caldero (esencias y piedras).
 *
 * Una entidad = un cuerpo físico (Body) + datos de juego. La entidad se
 * registra como `owner` del cuerpo, de modo que los sistemas puedan pasar de
 * un contacto físico a la entidad correspondiente.
 */

import { MERGE } from '../config/constants.js';
import { clamp01, Easing } from '../utils/math.js';

let nextId = 1;

/** Tipos de entidad (para distinguirlas sin `instanceof` entre módulos). */
export const ENTITY_TYPES = Object.freeze({
  ESSENCE: 'essence',
  STONE: 'stone',
});

export class Entity {
  /**
   * @param {import('../physics/World.js').World} world
   * @param {object} bodyOptions Opciones para World.createBody (x, y, radius, density...).
   */
  constructor(world, bodyOptions) {
    this.id = nextId++;
    this.world = world;
    this.body = world.createBody({ ...bodyOptions, owner: this });

    /** Segundos desde que existe (se usa p. ej. para la inmunidad de la línea límite). */
    this.age = 0;
    /** Progreso de la animación de aparición (0 → 1). */
    this.spawnProgress = 0;
    /** true cuando ya fue eliminada del mundo. */
    this.destroyed = false;
  }

  get x() {
    return this.body.position.x;
  }

  get y() {
    return this.body.position.y;
  }

  get radius() {
    return this.body.radius;
  }

  /** Borde superior (y mínima) de la entidad. */
  get top() {
    return this.body.position.y - this.body.radius;
  }

  /** Escala visual de la animación de aparición (efecto "pop"). */
  get visualScale() {
    return this.spawnProgress >= 1 ? 1 : Math.max(0, Easing.outBack(this.spawnProgress));
  }

  /** Avanza los temporizadores de la entidad. */
  update(dt) {
    this.age += dt;
    if (this.spawnProgress < 1) {
      this.spawnProgress = clamp01(this.spawnProgress + dt / MERGE.POP_SCALE_TIME);
    }
  }

  /** Elimina la entidad y su cuerpo del mundo (idempotente). */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.world.removeBody(this.body);
  }
}
