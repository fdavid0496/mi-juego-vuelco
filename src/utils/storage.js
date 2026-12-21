/**
 * Envoltorio seguro de localStorage con prefijo y serialización JSON.
 * Si localStorage no está disponible (modo privado, bloqueado, cuota llena),
 * usa un almacenamiento en memoria para que el juego nunca falle por esto.
 */

const PREFIX = 'vuelco:';

function detectLocalStorage() {
  try {
    const testKey = `${PREFIX}__test__`;
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

class Storage {
  constructor() {
    this._backend = typeof window !== 'undefined' ? detectLocalStorage() : null;
    this._memory = new Map();
  }

  /** Indica si los datos persisten entre sesiones. */
  get isPersistent() {
    return this._backend !== null;
  }

  /**
   * Lee un valor. Devuelve `fallback` si no existe o está corrupto.
   * @template T
   * @param {string} key
   * @param {T} fallback
   * @returns {T}
   */
  get(key, fallback = null) {
    const raw = this._backend
      ? this._safe(() => this._backend.getItem(PREFIX + key), null)
      : this._memory.get(key) ?? null;

    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  /** Guarda un valor serializable. Devuelve true si se guardó. */
  set(key, value) {
    const raw = JSON.stringify(value);
    if (this._backend) {
      return this._safe(() => {
        this._backend.setItem(PREFIX + key, raw);
        return true;
      }, false);
    }
    this._memory.set(key, raw);
    return true;
  }

  /** Elimina un valor. */
  remove(key) {
    if (this._backend) this._safe(() => this._backend.removeItem(PREFIX + key));
    this._memory.delete(key);
  }

  _safe(fn, fallback) {
    try {
      return fn();
    } catch {
      return fallback;
    }
  }
}

/** Instancia compartida por defecto para todo el juego. */
export const storage = new Storage();
