/**
 * Utilidades matemáticas puras (sin estado ni efectos secundarios).
 * Usadas por física, sistemas, render y UI.
 */

export const EPSILON = 1e-6;
export const TAU = Math.PI * 2;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

/** Limita `value` al rango [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Limita `value` al rango [0, 1]. */
export function clamp01(value) {
  return clamp(value, 0, 1);
}

/** Interpolación lineal entre `a` y `b` según `t`. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Inversa de lerp: devuelve el `t` de `value` dentro de [a, b]. */
export function inverseLerp(a, b, value) {
  return a === b ? 0 : (value - a) / (b - a);
}

/** Reasigna `value` del rango [inMin, inMax] al rango [outMin, outMax]. */
export function remap(value, inMin, inMax, outMin, outMax, clamped = false) {
  let t = inverseLerp(inMin, inMax, value);
  if (clamped) t = clamp01(t);
  return lerp(outMin, outMax, t);
}

/** Acerca `current` hacia `target` sin sobrepasarlo, avanzando como máximo `maxDelta`. */
export function approach(current, target, maxDelta) {
  if (current < target) return Math.min(current + maxDelta, target);
  if (current > target) return Math.max(current - maxDelta, target);
  return target;
}

/**
 * Suavizado exponencial independiente del framerate.
 * `rate` = fracción por segundo que se acerca al objetivo (mayor = más rápido).
 */
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}

/** Compara dos números con tolerancia. */
export function nearlyEqual(a, b, epsilon = EPSILON) {
  return Math.abs(a - b) <= epsilon;
}

/** Módulo siempre positivo (útil para índices cíclicos). */
export function mod(n, m) {
  return ((n % m) + m) % m;
}

/** Distancia al cuadrado entre dos puntos (evita la raíz cuadrada). */
export function distanceSq(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

/** Distancia euclidiana entre dos puntos. */
export function distance(x1, y1, x2, y2) {
  return Math.sqrt(distanceSq(x1, y1, x2, y2));
}

/** Indica si dos círculos se solapan (o tocan, con `margin` opcional). */
export function circlesOverlap(x1, y1, r1, x2, y2, r2, margin = 0) {
  const r = r1 + r2 + margin;
  return distanceSq(x1, y1, x2, y2) <= r * r;
}

/** Curvas de easing para animaciones (t en [0, 1]). */
export const Easing = Object.freeze({
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => t * (2 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t) => {
    if (t === 0 || t === 1) return t;
    const c4 = TAU / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
});
