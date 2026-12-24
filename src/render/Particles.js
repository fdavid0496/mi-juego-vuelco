/**
 * Particles: sistema de partículas con pool fijo (sin crear objetos por frame).
 *
 * Tipos:
 *  - SPARK: chispa luminosa con velocidad, gravedad y desvanecimiento.
 *  - RING:  onda expansiva circular.
 *  - SHARD: esquirla de piedra que gira y cae.
 *  - TEXT:  texto flotante (puntos, combos).
 *
 * Incluye efectos prefabricados (fusión, piedra golpeada/rota, puntos…).
 * Todas las coordenadas son lógicas (se dibuja con la transformación del mundo).
 */

import { RENDER } from '../config/constants.js';
import { rng } from '../utils/random.js';
import { TAU, clamp01, Easing } from '../utils/math.js';
import { rgba } from '../utils/color.js';

export const PARTICLE_TYPES = Object.freeze({
  SPARK: 0,
  RING: 1,
  SHARD: 2,
  TEXT: 3,
});

const SPARK_GRAVITY = 420;
const SHARD_GRAVITY = 1400;
const TEXT_RISE = 70;

function createParticle() {
  return {
    type: 0,
    x: 0, y: 0, vx: 0, vy: 0,
    life: 0, maxLife: 1,
    size: 1, endSize: 0,
    angle: 0, spin: 0,
    color: '#ffffff',
    text: '',
    gravity: 0,
  };
}

export class Particles {
  constructor(capacity = RENDER.MAX_PARTICLES) {
    this.capacity = capacity;
    this._pool = Array.from({ length: capacity }, createParticle);
    /** Número de partículas vivas: ocupan las posiciones [0, count) del pool. */
    this.count = 0;
  }

  /** Reserva una partícula; si el pool está lleno, recicla la más antigua. */
  _spawn(type, x, y, life) {
    let p;
    if (this.count < this.capacity) {
      p = this._pool[this.count++];
    } else {
      p = this._pool[0]; // La más antigua (aprox.): se sobrescribe
    }
    p.type = type;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.life = life;
    p.maxLife = life;
    p.size = 1;
    p.endSize = 0;
    p.angle = 0;
    p.spin = 0;
    p.gravity = 0;
    p.text = '';
    return p;
  }

  clear() {
    this.count = 0;
  }

  update(dt) {
    const pool = this._pool;
    let i = 0;
    while (i < this.count) {
      const p = pool[i];
      p.life -= dt;
      if (p.life <= 0) {
        // Quitar intercambiando con la última viva (O(1))
        this.count--;
        pool[i] = pool[this.count];
        pool[this.count] = p;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      i++;
    }
  }

  /** @param {CanvasRenderingContext2D} ctx Con la transformación del mundo aplicada. */
  draw(ctx) {
    if (this.count === 0) return;
    const pool = this._pool;
    ctx.save();

    // Pasada 1: brillos aditivos (chispas y ondas)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.count; i++) {
      const p = pool[i];
      const t = 1 - p.life / p.maxLife; // 0 → 1
      if (p.type === PARTICLE_TYPES.SPARK) {
        const size = p.size + (p.endSize - p.size) * t;
        ctx.fillStyle = rgba(p.color, 1 - t);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(size, 0.1), 0, TAU);
        ctx.fill();
      } else if (p.type === PARTICLE_TYPES.RING) {
        const radius = p.size + (p.endSize - p.size) * Easing.outCubic(t);
        ctx.strokeStyle = rgba(p.color, (1 - t) * 0.8);
        ctx.lineWidth = Math.max(0.5, 6 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, TAU);
        ctx.stroke();
      }
    }

    // Pasada 2: elementos opacos (esquirlas y texto)
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.count; i++) {
      const p = pool[i];
      const t = 1 - p.life / p.maxLife;
      if (p.type === PARTICLE_TYPES.SHARD) {
        ctx.fillStyle = rgba(p.color, clamp01((1 - t) * 1.5));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.beginPath();
        ctx.moveTo(-p.size, -p.size * 0.6);
        ctx.lineTo(p.size, -p.size * 0.2);
        ctx.lineTo(-p.size * 0.2, p.size);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.type === PARTICLE_TYPES.TEXT) {
        const pop = t < 0.15 ? Easing.outBack(t / 0.15) : 1;
        const alpha = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1;
        ctx.font = `800 ${Math.round(p.size * pop)}px system-ui, sans-serif`;
        ctx.lineWidth = Math.max(2, p.size * 0.18);
        ctx.strokeStyle = `rgba(11,10,18,${0.8 * alpha})`;
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = rgba(p.color, alpha);
        ctx.fillText(p.text, p.x, p.y);
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Emisores básicos
  // ---------------------------------------------------------------------------

  /** Ráfaga radial de chispas. */
  sparks(x, y, color, { count = 16, speed = 260, size = 4, life = 0.6, spread = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, TAU);
      const v = speed * rng.range(0.35, 1);
      const p = this._spawn(PARTICLE_TYPES.SPARK, x + Math.cos(a) * spread, y + Math.sin(a) * spread, life * rng.range(0.6, 1));
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.size = size * rng.range(0.6, 1.2);
      p.endSize = 0;
      p.gravity = SPARK_GRAVITY;
      p.color = color;
    }
  }

  /** Onda expansiva. */
  ring(x, y, color, { from = 10, to = 80, life = 0.45 } = {}) {
    const p = this._spawn(PARTICLE_TYPES.RING, x, y, life);
    p.size = from;
    p.endSize = to;
    p.color = color;
  }

  /** Esquirlas que saltan y caen. */
  shards(x, y, color, { count = 10, speed = 380, size = 7, life = 0.9 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rng.range(-Math.PI, 0); // Hacia arriba
      const v = speed * rng.range(0.4, 1);
      const p = this._spawn(PARTICLE_TYPES.SHARD, x, y, life * rng.range(0.7, 1));
      p.vx = Math.cos(a) * v;
      p.vy = Math.sin(a) * v;
      p.size = size * rng.range(0.6, 1.3);
      p.spin = rng.range(-12, 12);
      p.angle = rng.range(0, TAU);
      p.gravity = SHARD_GRAVITY;
      p.color = color;
    }
  }

  /** Texto flotante que sube y se desvanece. */
  text(x, y, str, color, { size = 26, life = 0.9 } = {}) {
    const p = this._spawn(PARTICLE_TYPES.TEXT, x, y, life);
    p.vy = -TEXT_RISE;
    p.size = size;
    p.text = str;
    p.color = color;
  }

  // ---------------------------------------------------------------------------
  // Efectos prefabricados del juego
  // ---------------------------------------------------------------------------

  /** Fusión: onda, chispas del color de la nueva pieza (más grandes cuanto mayor). */
  merge(x, y, radius, color, glow) {
    this.ring(x, y, glow, { from: radius * 0.6, to: radius * 2.2, life: 0.5 });
    this.sparks(x, y, color, { count: 10 + Math.round(radius / 6), speed: 160 + radius * 3, size: 3 + radius * 0.05, spread: radius * 0.5 });
  }

  /** Fusión de dos piezas de nivel máximo: explosión grande. */
  maxMerge(x, y, radius, color) {
    this.ring(x, y, '#ffffff', { from: radius * 0.4, to: radius * 3.2, life: 0.8 });
    this.ring(x, y, color, { from: radius * 0.2, to: radius * 2.4, life: 0.65 });
    this.sparks(x, y, color, { count: 60, speed: 620, size: 6, life: 1.1, spread: radius * 0.4 });
    this.sparks(x, y, '#ffffff', { count: 30, speed: 400, size: 4, life: 0.9 });
  }

  /** La Quimera despeja el caldero: onda enorme y un estallido en cada esencia devorada. */
  devour(x, y, glow, eaten) {
    this.ring(x, y, glow, { from: 60, to: 520, life: 0.8 });
    for (const e of eaten) this.sparks(e.x, e.y, e.color, { count: 10, speed: 220, size: 4, spread: e.radius * 0.5 });
  }

  /** Golpe a una piedra (sin romperse). */
  stoneHit(x, y, crackColor) {
    this.ring(x, y, crackColor, { from: 20, to: 60, life: 0.3 });
    this.shards(x, y, '#4a4560', { count: 4, speed: 220, size: 5 });
  }

  /** Piedra rota. */
  stoneBreak(x, y, edgeColor, crackColor) {
    this.ring(x, y, crackColor, { from: 20, to: 110, life: 0.5 });
    this.shards(x, y, edgeColor, { count: 14, speed: 420, size: 8 });
    this.sparks(x, y, crackColor, { count: 14, speed: 240, size: 3 });
  }

  /** Texto de puntos (+N), con el multiplicador si hay combo. */
  score(x, y, delta, multiplier = 1) {
    const big = multiplier > 1;
    this.text(x, y, `+${delta}`, big ? '#ffd60a' : '#e6e1ff', { size: big ? 30 : 24 });
  }

  /** Aviso de combo. */
  combo(x, y, combo) {
    this.text(x, y - 34, `COMBO x${combo}`, '#ff9f1c', { size: 22 + Math.min(combo, 8) * 2, life: 1.1 });
  }
}
