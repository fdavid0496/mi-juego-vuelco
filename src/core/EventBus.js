/**
 * Bus de eventos simple (publicar / suscribir) para desacoplar sistemas.
 * Los nombres de evento viven en config/constants.js → EVENTS.
 *
 * Ejemplo:
 *   const off = bus.on(EVENTS.PIECE_MERGED, (data) => { ... });
 *   bus.emit(EVENTS.PIECE_MERGED, { level: 3 });
 *   off(); // cancela la suscripción
 */

export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  /**
   * Suscribe un callback a un evento.
   * @returns {() => void} Función que cancela la suscripción.
   */
  on(event, callback) {
    if (typeof callback !== 'function') {
      throw new TypeError(`EventBus.on("${event}"): el callback debe ser una función`);
    }
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(callback);
    return () => this.off(event, callback);
  }

  /** Suscribe un callback que se ejecuta una sola vez. */
  once(event, callback) {
    const off = this.on(event, (payload) => {
      off();
      callback(payload);
    });
    return off;
  }

  /** Cancela la suscripción de un callback. */
  off(event, callback) {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(callback);
    if (set.size === 0) this._listeners.delete(event);
  }

  /**
   * Emite un evento. Un error en un listener no impide que se ejecuten los demás.
   * @param {string} event
   * @param {*} [payload]
   */
  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    // Copia para permitir que los listeners se den de baja durante la emisión.
    for (const callback of [...set]) {
      try {
        callback(payload);
      } catch (err) {
        console.error(`EventBus: error en listener de "${event}"`, err);
      }
    }
  }

  /** Elimina los listeners de un evento, o todos si no se indica evento. */
  clear(event) {
    if (event === undefined) this._listeners.clear();
    else this._listeners.delete(event);
  }

  /** Número de listeners de un evento (útil en pruebas y depuración). */
  listenerCount(event) {
    return this._listeners.get(event)?.size ?? 0;
  }
}
