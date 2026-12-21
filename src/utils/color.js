/**
 * Utilidades de color (hex "#rrggbb") para el render.
 */

import { clamp } from './math.js';

const cache = new Map();

/** "#rrggbb" → { r, g, b } (0..255). Resultados cacheados. */
export function hexToRgb(hex) {
  let rgb = cache.get(hex);
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    cache.set(hex, rgb);
  }
  return rgb;
}

/** Color hex con transparencia → "rgba(r,g,b,a)". */
export function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

/**
 * Aclara (amount > 0) u oscurece (amount < 0) un color.
 * @param {string} hex
 * @param {number} amount -1..1
 */
export function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  const mix = (c) => Math.round(c + (target - c) * t);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}
