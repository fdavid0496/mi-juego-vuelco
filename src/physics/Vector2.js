/**
 * Vector 2D mutable.
 *
 * Por rendimiento (el bucle de física corre ~120 veces por segundo) los métodos
 * de instancia MODIFICAN el vector y lo devuelven para encadenar:
 *   v.add(other).scale(0.5)
 * Para obtener uno nuevo sin tocar el original usar `clone()` o los estáticos.
 */

import { EPSILON } from '../utils/math.js';

export class Vector2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  // ---------- Creación ----------

  static zero() {
    return new Vector2(0, 0);
  }

  static fromAngle(angle, length = 1) {
    return new Vector2(Math.cos(angle) * length, Math.sin(angle) * length);
  }

  clone() {
    return new Vector2(this.x, this.y);
  }

  set(x, y) {
    this.x = x;
    this.y = y;
    return this;
  }

  copy(v) {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  // ---------- Aritmética (mutable) ----------

  add(v) {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  sub(v) {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }

  scale(s) {
    this.x *= s;
    this.y *= s;
    return this;
  }

  /** this += v * s (muy usado en integración: pos += vel * dt). */
  addScaled(v, s) {
    this.x += v.x * s;
    this.y += v.y * s;
    return this;
  }

  negate() {
    this.x = -this.x;
    this.y = -this.y;
    return this;
  }

  normalize() {
    const len = this.length();
    if (len > EPSILON) {
      this.x /= len;
      this.y /= len;
    } else {
      this.x = 0;
      this.y = 0;
    }
    return this;
  }

  /** Limita la longitud del vector a `max`. */
  limit(max) {
    const lenSq = this.lengthSq();
    if (lenSq > max * max) this.scale(max / Math.sqrt(lenSq));
    return this;
  }

  /** Perpendicular (gira 90° en sentido antihorario en pantalla). */
  perp() {
    const x = this.x;
    this.x = this.y;
    this.y = -x;
    return this;
  }

  rotate(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const x = this.x * c - this.y * s;
    this.y = this.x * s + this.y * c;
    this.x = x;
    return this;
  }

  // ---------- Consultas (no mutan) ----------

  length() {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }

  lengthSq() {
    return this.x * this.x + this.y * this.y;
  }

  dot(v) {
    return this.x * v.x + this.y * v.y;
  }

  /** Producto cruz 2D (escalar z). */
  cross(v) {
    return this.x * v.y - this.y * v.x;
  }

  distanceTo(v) {
    return Math.sqrt(this.distanceSqTo(v));
  }

  distanceSqTo(v) {
    const dx = v.x - this.x;
    const dy = v.y - this.y;
    return dx * dx + dy * dy;
  }

  angle() {
    return Math.atan2(this.y, this.x);
  }

  equals(v, epsilon = EPSILON) {
    return Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon;
  }

  isZero(epsilon = EPSILON) {
    return Math.abs(this.x) <= epsilon && Math.abs(this.y) <= epsilon;
  }

  toString() {
    return `(${this.x.toFixed(2)}, ${this.y.toFixed(2)})`;
  }

  // ---------- Estáticos (devuelven un vector nuevo) ----------

  static add(a, b) {
    return new Vector2(a.x + b.x, a.y + b.y);
  }

  static sub(a, b) {
    return new Vector2(a.x - b.x, a.y - b.y);
  }

  static scale(v, s) {
    return new Vector2(v.x * s, v.y * s);
  }

  static lerp(a, b, t) {
    return new Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  }

  static distance(a, b) {
    return a.distanceTo(b);
  }
}
