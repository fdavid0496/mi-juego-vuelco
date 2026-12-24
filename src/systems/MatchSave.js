/**
 * MatchSave: conserva la partida en curso si la página se cierra o recarga
 * (en móvil, el sistema cierra las páginas en segundo plano sin avisar).
 *
 *  - Guarda tras cada pieza soltada y al pausar (ocultar la página pausa).
 *  - Se borra al terminar, al empezar otra partida o al volver al menú.
 *  - Unos datos dañados o de otra versión nunca deben impedir jugar: `load`
 *    los descarta y `apply` lanza un error que Game resuelve empezando de cero.
 */

import { EVENTS, MATCH_SAVE } from '../config/constants.js';
import { STONE_TYPES, getPiece } from '../config/pieces.js';
import { getWaveForScore } from '../config/waves.js';
import { QUEUE_KINDS } from '../core/GameState.js';
import { ENTITY_TYPES } from '../entities/Entity.js';
import { Essence } from '../entities/Essence.js';
import { Stone } from '../entities/Stone.js';
import { storage } from '../utils/storage.js';

/** Datos de GameState que se copian tal cual. */
const NUMBERS = Object.freeze([
  'score', 'previousBest', 'turn', 'turnsSinceStone', 'aimX', 'maxCombo',
  'shakeCharge', 'shakeBonusTimer', 'dangerTimer',
]);

const round = (n) => Math.round(n * 100) / 100;

function number(value) {
  if (!Number.isFinite(value)) throw new TypeError('Partida guardada dañada');
  return value;
}

/** Comprueba un elemento de la cola (esencia o piedra). */
function queueItem(item) {
  if (item?.kind === QUEUE_KINDS.ESSENCE) return { kind: item.kind, level: getPiece(item.level).level };
  if (item?.kind === QUEUE_KINDS.STONE && Object.values(STONE_TYPES).includes(item.stoneKind)) {
    return { kind: item.kind, stoneKind: item.stoneKind };
  }
  throw new TypeError('Partida guardada dañada');
}

export class MatchSave {
  /**
   * @param {object} deps
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../physics/World.js').World} deps.world
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('./Spawner.js').Spawner} deps.spawner
   * @param {import('./ShakeSystem.js').ShakeSystem} deps.shaker
   * @param {import('./DailyChallenge.js').DailyChallenge} deps.daily
   */
  constructor({ state, world, bus, spawner, shaker, daily }) {
    this.state = state;
    this.world = world;
    this.spawner = spawner;
    this.shaker = shaker;
    this.daily = daily;

    this._unsubscribe = [
      bus.on(EVENTS.PIECE_DROPPED, () => this.save()),
      bus.on(EVENTS.GAME_PAUSE, () => this.save()),
      bus.on(EVENTS.GAME_OVER, () => this.clear()),
      bus.on(EVENTS.GAME_START, ({ restored }) => !restored && this.clear()),
    ];
  }

  // ---------- Guardar ----------

  /** Guarda la partida si hay algo que perder. */
  save() {
    const { state: s, daily } = this;
    if (!(s.isPlaying || s.isPaused) || s.turn === 0) return;

    const data = {
      version: MATCH_SAVE.VERSION,
      isNewHighScore: s.isNewHighScore,
      lastWasStone: s.lastWasStone,
      current: s.current,
      next: s.next,
      stats: { ...s.stats },
      entities: s.entities.filter((e) => !e.destroyed).map((e) => this._packEntity(e)),
      // En el reto, el azar debe seguir donde iba: es igual para todos
      daily: daily.active
        ? { day: daily.day, spawner: this.spawner.rng.state, shaker: this.shaker.rng.state }
        : null,
    };
    for (const key of NUMBERS) data[key] = s[key];
    storage.set(MATCH_SAVE.KEY, data);
  }

  clear() {
    storage.remove(MATCH_SAVE.KEY);
  }

  _packEntity(e) {
    const { position: p, velocity: v, angle, angularVelocity } = e.body;
    const data = {
      type: e.type,
      x: round(p.x),
      y: round(p.y),
      vx: round(v.x),
      vy: round(v.y),
      angle: round(angle),
      spin: round(angularVelocity),
      age: round(e.age),
    };
    if (e.type === ENTITY_TYPES.STONE) {
      return { ...data, kind: e.kind, hits: e.hitsRemaining, crackSeed: e.crackSeed };
    }
    return { ...data, level: e.level };
  }

  // ---------- Recuperar ----------

  /** Partida pendiente, o null si no hay (o es de otra versión). */
  load() {
    const data = storage.get(MATCH_SAVE.KEY, null);
    if (data?.version !== MATCH_SAVE.VERSION || !Array.isArray(data.entities)) return null;
    if (data.daily && !Number.isInteger(data.daily.day)) return null;
    return data;
  }

  /**
   * Vuelca una partida guardada sobre una partida recién reiniciada.
   * @throws Si los datos están dañados (la partida queda a medias: hay que reiniciarla).
   */
  apply(data) {
    const { state: s, world } = this;
    s.clearEntities();
    world.clear();

    for (const key of NUMBERS) s[key] = number(data[key]);
    for (const key of Object.keys(s.stats)) s.stats[key] = number(data.stats?.[key]);
    s.isNewHighScore = data.isNewHighScore === true;
    s.lastWasStone = data.lastWasStone === true;
    s.inDanger = s.dangerTimer > 0;
    s.wave = getWaveForScore(s.score);
    s.current = queueItem(data.current);
    s.next = queueItem(data.next);
    for (const entity of data.entities) s.addEntity(this._unpackEntity(entity));

    if (data.daily) {
      this.spawner.rng.state = number(data.daily.spawner);
      this.shaker.rng.state = number(data.daily.shaker);
    }
  }

  _unpackEntity(data) {
    const x = number(data.x);
    const y = number(data.y);
    let entity;
    if (data.type === ENTITY_TYPES.STONE) {
      entity = new Stone(this.world, { x, y, kind: data.kind });
      entity.hitsRemaining = Math.min(Math.max(number(data.hits), 1), entity.maxHits);
      entity.crackSeed = number(data.crackSeed);
    } else {
      entity = new Essence(this.world, { level: data.level, x, y });
    }
    entity.age = number(data.age);
    entity.spawnProgress = 1;
    entity.body.velocity.set(number(data.vx), number(data.vy));
    entity.body.angle = number(data.angle);
    entity.body.previousAngle = entity.body.angle;
    entity.body.angularVelocity = number(data.spin);
    return entity;
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
