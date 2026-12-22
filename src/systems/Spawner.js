/**
 * Spawner: gestiona la cola de piezas (actual + siguiente), el apuntado y el
 * soltado.
 *
 * Reglas:
 *  - Las esencias salen según SPAWN_STAGES: al principio solo niveles 1–2;
 *    los niveles 3 y 4 se habilitan al crear esencias más altas.
 *  - Según la oleada activa, cada `stoneInterval` turnos se genera una piedra
 *    (normal o reforzada según `reinforcedChance`).
 *  - Las piezas se generan un turno antes de usarse, así una piedra se ve
 *    siempre en la vista previa antes de caer.
 *  - Nunca se generan dos piedras seguidas.
 */

import { DROP, BOWL, EVENTS, STONE } from '../config/constants.js';
import { getSpawnTable, STONE_TYPES, getPiece } from '../config/pieces.js';
import { NO_CONSECUTIVE_STONES } from '../config/waves.js';
import { QUEUE_KINDS } from '../core/GameState.js';
import { Essence } from '../entities/Essence.js';
import { Stone } from '../entities/Stone.js';
import { rng as defaultRng } from '../utils/random.js';
import { clamp } from '../utils/math.js';

export class Spawner {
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
  }

  /** Prepara la cola para una partida nueva. */
  start() {
    const s = this.state;
    s.turnsSinceStone = 0;
    s.lastWasStone = false;
    s.current = this._generate();
    s.next = this._generate();
    s.aimX = (BOWL.LEFT + BOWL.RIGHT) / 2;
    s.dropCooldown = 0;
    this._emitQueue();
  }

  update(dt) {
    if (this.state.dropCooldown > 0) {
      this.state.dropCooldown = Math.max(0, this.state.dropCooldown - dt);
    }
  }

  // ---------------------------------------------------------------------------
  // Apuntado y soltado
  // ---------------------------------------------------------------------------

  /** Radio del elemento de la cola indicado. */
  static radiusOf(item) {
    if (!item) return 0;
    return item.kind === QUEUE_KINDS.STONE ? STONE.RADIUS : getPiece(item.level).radius;
  }

  /** Límites horizontales válidos para soltar la pieza actual. */
  aimLimits() {
    const r = Spawner.radiusOf(this.state.current) + DROP.EDGE_PADDING;
    return { min: BOWL.LEFT + r, max: BOWL.RIGHT - r };
  }

  /** Mueve el punto de soltado (coordenada X lógica), limitado al caldero. */
  setAim(x) {
    const { min, max } = this.aimLimits();
    this.state.aimX = clamp(x, min, max);
  }

  /** Desplaza el apuntado (teclado). */
  moveAim(dx) {
    this.setAim(this.state.aimX + dx);
  }

  canDrop() {
    return this.state.isPlaying && this.state.dropCooldown <= 0 && this.state.current !== null;
  }

  /**
   * Suelta la pieza actual en la posición de apuntado.
   * @returns {import('../entities/Entity.js').Entity|null} La entidad creada.
   */
  drop() {
    if (!this.canDrop()) return null;
    const s = this.state;
    this.setAim(s.aimX); // Re-limitar por si cambió el radio
    const item = s.current;

    const entity =
      item.kind === QUEUE_KINDS.STONE
        ? new Stone(this.world, { x: s.aimX, y: DROP.Y, kind: item.stoneKind })
        : new Essence(this.world, { level: item.level, x: s.aimX, y: DROP.Y });
    entity.body.velocity.y = DROP.INITIAL_VELOCITY_Y;
    s.addEntity(entity);

    s.turn++;
    s.dropCooldown = DROP.COOLDOWN;

    // Avanza la cola: la siguiente pasa a la mano y se genera una nueva.
    s.current = s.next;
    s.next = this._generate();
    this.setAim(s.aimX);

    this.bus.emit(EVENTS.PIECE_DROPPED, { entity, item });
    if (item.kind === QUEUE_KINDS.STONE) this.bus.emit(EVENTS.STONE_SPAWNED, { stone: entity });
    this._emitQueue();
    return entity;
  }

  // ---------------------------------------------------------------------------
  // Generación
  // ---------------------------------------------------------------------------

  /** Genera el siguiente elemento de la cola aplicando las reglas de la oleada. */
  _generate() {
    const s = this.state;
    const { stoneInterval, reinforcedChance } = s.wave;
    s.turnsSinceStone++;

    const stoneDue = stoneInterval !== null && s.turnsSinceStone >= stoneInterval;
    const blocked = NO_CONSECUTIVE_STONES && s.lastWasStone;

    if (stoneDue && !blocked) {
      s.turnsSinceStone = 0;
      s.lastWasStone = true;
      const stoneKind = this.rng.chance(reinforcedChance) ? STONE_TYPES.REINFORCED : STONE_TYPES.NORMAL;
      return { kind: QUEUE_KINDS.STONE, stoneKind };
    }

    s.lastWasStone = false;
    const level = this.rng.weightedPick(getSpawnTable(s.stats.highestLevel), (entry) => entry.weight).level;
    return { kind: QUEUE_KINDS.ESSENCE, level };
  }

  _emitQueue() {
    this.bus.emit(EVENTS.QUEUE_CHANGED, { current: this.state.current, next: this.state.next });
  }
}
