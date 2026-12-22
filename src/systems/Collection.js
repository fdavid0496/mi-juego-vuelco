/**
 * Collection: esencias que el jugador ha descubierto en todas sus partidas y
 * cuántas veces ha creado cada una.
 *
 * El nivel 1 se conoce desde el principio (no se puede crear). Los demás se
 * descubren al crearlos con una fusión.
 */

import { COLLECTION, EVENTS } from '../config/constants.js';
import { MIN_LEVEL, PIECES } from '../config/pieces.js';
import { storage } from '../utils/storage.js';

export class Collection {
  /** @param {{ bus: import('../core/EventBus.js').EventBus }} deps */
  constructor({ bus }) {
    this.bus = bus;
    /** @type {Record<string, number>} Veces creada, por nivel. */
    this._counts = {};
    const saved = storage.get(COLLECTION.KEY, null) ?? {};
    for (const { level } of PIECES) {
      if (Number.isInteger(saved[level]) && saved[level] > 0) this._counts[level] = saved[level];
    }
    this._unsubscribe = [bus.on(EVENTS.PIECE_MERGED, ({ level }) => this._add(level))];
  }

  /** Veces que se ha creado una esencia de este nivel. */
  count(level) {
    return this._counts[level] ?? 0;
  }

  has(level) {
    return level === MIN_LEVEL || this.count(level) > 0;
  }

  get discovered() {
    return PIECES.filter(({ level }) => this.has(level)).length;
  }

  get total() {
    return PIECES.length;
  }

  _add(level) {
    const isNew = !this.has(level);
    this._counts[level] = this.count(level) + 1;
    storage.set(COLLECTION.KEY, this._counts);
    if (isNew) this.bus.emit(EVENTS.ESSENCE_DISCOVERED, { level, discovered: this.discovered, total: this.total });
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
