/**
 * Generador de números aleatorios con semilla opcional (algoritmo Mulberry32).
 * Con semilla, las partidas son reproducibles (útil para depurar y probar).
 */

export class Random {
  /** @param {number} [seed] Semilla entera. Si se omite, se genera una aleatoria. */
  constructor(seed = Random.randomSeed()) {
    this.setSeed(seed);
  }

  static randomSeed() {
    return (Math.random() * 0xffffffff) >>> 0;
  }

  setSeed(seed) {
    this.seed = seed >>> 0;
    this._state = this.seed;
  }

  /** Punto actual de la secuencia: permite guardarla y continuarla después. */
  get state() {
    return this._state;
  }

  set state(value) {
    this._state = value >>> 0;
  }

  /** Flotante en [0, 1). */
  next() {
    let t = (this._state = (this._state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Flotante en [min, max). */
  range(min, max) {
    return min + this.next() * (max - min);
  }

  /** Entero en [min, max] (ambos incluidos). */
  int(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Devuelve true con probabilidad `p` (0..1). */
  chance(p) {
    return this.next() < p;
  }

  /** Devuelve -1 o 1. */
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }

  /** Elemento aleatorio de un array (undefined si está vacío). */
  pick(array) {
    return array.length ? array[Math.floor(this.next() * array.length)] : undefined;
  }

  /**
   * Índice aleatorio según pesos. Ej.: [4, 3, 2, 1] → el índice 0 sale el 40% de las veces.
   * @param {number[]} weights Pesos no negativos.
   * @returns {number} Índice elegido, o -1 si todos los pesos son 0.
   */
  weightedIndex(weights) {
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    if (total <= 0) return -1;

    let roll = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      roll -= Math.max(0, weights[i]);
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }

  /**
   * Elemento aleatorio según su peso.
   * @param {T[]} items
   * @param {(item: T) => number} getWeight
   * @template T
   */
  weightedPick(items, getWeight) {
    const index = this.weightedIndex(items.map(getWeight));
    return index === -1 ? undefined : items[index];
  }

  /** Baraja el array en sitio (Fisher-Yates) y lo devuelve. */
  shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }
}

/** Instancia compartida por defecto para todo el juego. */
export const rng = new Random();
