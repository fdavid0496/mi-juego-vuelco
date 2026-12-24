/**
 * MergeSystem: fusiones de esencias, combos y golpes a piedras cercanas.
 *
 * Tras cada paso de física recorre los contactos del mundo:
 *  - Dos esencias iguales que se tocan desaparecen y nace una del nivel
 *    siguiente en el punto medio, con una onda de empuje alrededor.
 *  - Dos esencias del nivel máximo se funden y desaparecen (gran bonificación).
 *  - Cada fusión golpea a las piedras que toca: las que están pegadas a
 *    cualquiera de las dos esencias o a la que nace.
 *  - Crear una Quimera devora las piedras y las esencias pequeñas (DEVOUR).
 *  - Combo = reacción en cadena: fusiones seguidas (separadas menos de
 *    COMBO_WINDOW) provocadas por la MISMA acción del jugador. Soltar una
 *    pieza o sacudir corta la cadena anterior, así que soltar deprisa no
 *    infla los combos.
 *
 * No suma puntos ni carga la sacudida: lo anuncia por el EventBus y de eso se
 * encargan ScoreSystem y ShakeSystem.
 */

import { DEVOUR, MERGE, EVENTS } from '../config/constants.js';
import { MAX_LEVEL, getPiece } from '../config/pieces.js';
import { ENTITY_TYPES } from '../entities/Entity.js';
import { Essence } from '../entities/Essence.js';

export class MergeSystem {
  /**
   * @param {object} deps
   * @param {import('../physics/World.js').World} deps.world
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   */
  constructor({ world, state, bus }) {
    this.world = world;
    this.state = state;
    this.bus = bus;

    const breakChain = () => this.resetCombo();
    this._unsubscribe = [bus.on(EVENTS.PIECE_DROPPED, breakChain), bus.on(EVENTS.SHAKE_USED, breakChain)];
  }

  /** Corta la cadena actual (nueva acción del jugador). */
  resetCombo() {
    this.state.combo = 0;
    this.state.comboTimer = 0;
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }

  /** Llamar después de cada `world.step()`. */
  update(dt) {
    this._tickCombo(dt);
    this._processContacts();
  }

  // ---------------------------------------------------------------------------
  // Combo
  // ---------------------------------------------------------------------------

  _tickCombo(dt) {
    const s = this.state;
    if (s.comboTimer <= 0) return;
    s.comboTimer -= dt;
    if (s.comboTimer <= 0) {
      s.comboTimer = 0;
      s.combo = 0;
    }
  }

  /** Registra una fusión en el combo y devuelve el valor actual del combo. */
  _registerCombo() {
    const s = this.state;
    s.combo = s.comboTimer > 0 ? s.combo + 1 : 1;
    s.comboTimer = MERGE.COMBO_WINDOW;
    s.maxCombo = Math.max(s.maxCombo, s.combo);
    if (s.combo >= 2) this.bus.emit(EVENTS.COMBO, { combo: s.combo });
    return s.combo;
  }

  // ---------------------------------------------------------------------------
  // Fusiones
  // ---------------------------------------------------------------------------

  _processContacts() {
    const contacts = this.world.contacts;
    for (let i = 0; i < contacts.length; i++) {
      const a = contacts[i].a.owner;
      const b = contacts[i].b.owner;
      if (a && b && a.type === ENTITY_TYPES.ESSENCE && a.canMergeWith(b)) {
        this.merge(a, b);
      }
    }
    this.state.pruneDestroyed();
  }

  /**
   * Fusiona dos esencias iguales.
   * @returns {Essence|null} La nueva esencia, o null si eran de nivel máximo.
   */
  merge(a, b) {
    a.mergeLocked = true;
    b.mergeLocked = true;

    const s = this.state;
    const fromLevel = a.level;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    const vx = (a.body.velocity.x + b.body.velocity.x) / 2;
    const vy = (a.body.velocity.y + b.body.velocity.y) / 2;

    // Zonas que golpean piedras: las dos esencias que desaparecen (y luego la nueva)
    const zones = [a, b].map((e) => ({ x: e.x, y: e.y, radius: e.radius }));

    a.destroy();
    b.destroy();

    const combo = this._registerCombo();
    s.stats.merges++;

    // --- Nivel máximo + nivel máximo: ambas desaparecen ---
    if (fromLevel >= MAX_LEVEL) {
      const radius = getPiece(MAX_LEVEL).radius;
      this._blast(x, y, radius, [a, b], zones);
      this.bus.emit(EVENTS.MAX_LEVEL_MERGED, { x, y, radius, combo });
      return null;
    }

    // --- Fusión normal: nace el nivel siguiente ---
    const level = fromLevel + 1;
    const essence = new Essence(this.world, { level, x, y, fromMerge: true });
    essence.body.velocity.set(vx, vy);
    s.addEntity(essence);
    s.stats.highestLevel = Math.max(s.stats.highestLevel, level);

    this._blast(x, y, essence.radius, essence, zones);

    this.bus.emit(EVENTS.PIECE_MERGED, {
      entity: essence,
      fromLevel,
      level,
      x,
      y,
      radius: essence.radius,
      combo,
    });
    if (level === DEVOUR.LEVEL) this._devour(essence);
    return essence;
  }

  /** La esencia recién nacida despeja el caldero de piedras y esencias pequeñas. */
  _devour(by) {
    for (const stone of this.state.stones) this._breakStone(stone);
    const eaten = this.state.essences.filter((e) => e.level <= DEVOUR.MAX_LEVEL);
    for (const e of eaten) e.destroy();
    this.world.wakeAll();
    this.bus.emit(EVENTS.DEVOURED, { by, eaten });
  }

  /**
   * Efectos de la explosión de una fusión: onda de empuje y golpes a piedras.
   * @param {*} exclude Entidad(es) que no reciben el empuje.
   * @param {Array<{x:number, y:number, radius:number}>} zones Círculos fusionados.
   */
  _blast(x, y, radius, exclude, zones) {
    const excluded = (Array.isArray(exclude) ? exclude : [exclude]).map((e) => e.body);
    this.world.applyRadialImpulse(x, y, radius * MERGE.PUSH_RADIUS_FACTOR, MERGE.PUSH_IMPULSE, excluded);
    this._hitStones([...zones, { x, y, radius }]);
  }

  /** Golpea (una vez) a las piedras que toca alguna zona; destruye las que se rompen. */
  _hitStones(zones) {
    for (const stone of this.state.stones) {
      if (!zones.some((z) => stone.isWithinBlast(z.x, z.y, z.radius))) continue;
      const broken = stone.hit();
      this.bus.emit(EVENTS.STONE_HIT, { stone, broken });
      if (broken) this._breakStone(stone);
    }
  }

  _breakStone(stone) {
    this.state.stats.stonesBroken++;
    stone.destroy();
    this.bus.emit(EVENTS.STONE_BROKEN, { stone, x: stone.x, y: stone.y, score: stone.breakScore });
  }
}
