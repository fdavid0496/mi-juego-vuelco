/**
 * Camera: encaja el mundo lógico (WORLD.WIDTH × WORLD.HEIGHT) en el canvas
 * sea cual sea la pantalla, convierte coordenadas pantalla ↔ mundo y aplica
 * el temblor de pantalla (sacudida, impactos).
 *
 * El mundo nunca se deforma y el caldero nunca queda bajo los botones:
 *  - Si caben a los lados (horizontal, computador), el mundo entero se centra.
 *  - Si no (celular vertical), se reserva una franja inferior para ellos y el
 *    fondo del caldero queda justo por encima.
 */

import { WORLD, BOWL, LAYOUT, RENDER } from '../config/constants.js';
import { clamp01 } from '../utils/math.js';

/** Borde y resplandor del caldero por fuera de la zona de juego (unidades lógicas). */
const BOWL_MARGIN = 14;

/** Frecuencias del ruido del temblor (mezcla de senos = movimiento orgánico). */
const SHAKE_FREQ_X = [31, 47];
const SHAKE_FREQ_Y = [37, 53];
/** Rotación máxima del temblor (radianes) a intensidad completa. */
const SHAKE_MAX_ROTATION = 0.012;

export class Camera {
  constructor() {
    /** Píxeles de dispositivo por unidad lógica. */
    this.scale = 1;
    /** Desplazamiento (píxeles de dispositivo) del origen del mundo. */
    this.offsetX = 0;
    this.offsetY = 0;
    this.dpr = 1;
    /** true si los botones caben a los lados del caldero. */
    this.controlsAtSides = false;
    this.cssWidth = 0;
    this.cssHeight = 0;

    // Temblor
    this._shakeIntensity = 0; // Desplazamiento máximo en unidades lógicas
    this._shakeDuration = 0;
    this._shakeTime = 0;      // Tiempo restante
    this._clock = 0;

    /** Desplazamiento actual del temblor (unidades lógicas), útil para el HUD. */
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeRotation = 0;
  }

  /**
   * Recalcula el encaje para un tamaño de canvas.
   * @param {number} cssWidth  Ancho CSS del canvas.
   * @param {number} cssHeight Alto CSS del canvas.
   * @param {number} [devicePixelRatio]
   * @param {{top?:number, bottom?:number}} [insets] Zonas ocultas del dispositivo (muesca, barra), en CSS.
   * @returns {{width:number, height:number}} Tamaño en píxeles de dispositivo
   *   que debe tener el buffer del canvas.
   */
  resize(cssWidth, cssHeight, devicePixelRatio = 1, { top = 0, bottom = 0 } = {}) {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = Math.min(Math.max(devicePixelRatio, 1), RENDER.MAX_DPR);

    const width = Math.max(1, Math.round(cssWidth * this.dpr));
    const height = Math.max(1, Math.round(cssHeight * this.dpr));

    // En píxeles CSS: el mundo entero, o solo hasta el fondo del caldero si los botones van debajo
    const free = Math.max(1, cssHeight - top - bottom);
    const bowlHalf = (BOWL.RIGHT - BOWL.LEFT) / 2 + BOWL_MARGIN;
    const full = Math.min(cssWidth / WORLD.WIDTH, free / WORLD.HEIGHT);
    this.controlsAtSides = cssWidth / 2 - bowlHalf * full >= LAYOUT.CONTROLS_WIDTH;

    const area = this.controlsAtSides ? free : Math.max(1, free - LAYOUT.CONTROLS_HEIGHT);
    const used = this.controlsAtSides ? WORLD.HEIGHT : BOWL.BOTTOM + BOWL_MARGIN;
    const scale = Math.min(cssWidth / WORLD.WIDTH, area / used);
    this.scale = scale * this.dpr;
    this.offsetX = (width - WORLD.WIDTH * this.scale) / 2;
    this.offsetY = (top + (area - used * scale) / 2) * this.dpr;
    return { width, height };
  }

  /** Píxeles CSS por unidad lógica. */
  get cssScale() {
    return this.scale / this.dpr;
  }

  // ---------------------------------------------------------------------------
  // Conversión de coordenadas
  // ---------------------------------------------------------------------------

  /**
   * Coordenadas de cliente (evento de puntero) → coordenadas lógicas.
   * @param {number} clientX
   * @param {number} clientY
   * @param {DOMRect} rect Rectángulo del canvas (getBoundingClientRect).
   */
  screenToWorld(clientX, clientY, rect) {
    const px = (clientX - rect.left) * (this.dpr * (this.cssWidth / (rect.width || 1)));
    const py = (clientY - rect.top) * (this.dpr * (this.cssHeight / (rect.height || 1)));
    return {
      x: (px - this.offsetX) / this.scale,
      y: (py - this.offsetY) / this.scale,
    };
  }

  /** Coordenadas lógicas → píxeles CSS relativos al canvas (para colocar DOM encima). */
  worldToCss(x, y) {
    return {
      x: (x * this.scale + this.offsetX) / this.dpr,
      y: (y * this.scale + this.offsetY) / this.dpr,
    };
  }

  // ---------------------------------------------------------------------------
  // Temblor
  // ---------------------------------------------------------------------------

  /**
   * Inicia un temblor. Si ya hay uno más fuerte en curso, se conserva.
   * @param {number} intensity Desplazamiento máximo (unidades lógicas).
   * @param {number} duration  Segundos.
   */
  shake(intensity, duration) {
    const current = this._currentStrength();
    if (intensity >= current) {
      this._shakeIntensity = intensity;
      this._shakeDuration = duration;
      this._shakeTime = duration;
    }
  }

  get isShaking() {
    return this._shakeTime > 0;
  }

  /** Fuerza actual del temblor (decae cuadráticamente: golpe seco y suave final). */
  _currentStrength() {
    if (this._shakeTime <= 0 || this._shakeDuration <= 0) return 0;
    const t = clamp01(this._shakeTime / this._shakeDuration);
    return this._shakeIntensity * t * t;
  }

  update(dt) {
    this._clock += dt;
    if (this._shakeTime > 0) this._shakeTime = Math.max(0, this._shakeTime - dt);

    const strength = this._currentStrength();
    if (strength <= 0) {
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeRotation = 0;
      return;
    }
    const c = this._clock;
    const noise = (f) => (Math.sin(c * f[0]) + Math.sin(c * f[1] + 1.7)) / 2;
    this.shakeX = noise(SHAKE_FREQ_X) * strength;
    this.shakeY = noise(SHAKE_FREQ_Y) * strength;
    this.shakeRotation = noise([SHAKE_FREQ_X[1], SHAKE_FREQ_Y[0]]) * SHAKE_MAX_ROTATION *
      (strength / Math.max(this._shakeIntensity, 1e-6));
  }

  // ---------------------------------------------------------------------------
  // Transformaciones del contexto
  // ---------------------------------------------------------------------------

  /** Transformación de pantalla completa (píxeles de dispositivo, sin mundo). */
  applyScreen(ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /**
   * Transformación del mundo lógico.
   * @param {CanvasRenderingContext2D} ctx
   * @param {boolean} [withShake] Incluir el temblor (el HUD fijo no lo usa).
   */
  applyWorld(ctx, withShake = true) {
    const s = this.scale;
    ctx.setTransform(s, 0, 0, s, this.offsetX, this.offsetY);
    if (withShake && (this.shakeX || this.shakeY || this.shakeRotation)) {
      const cx = WORLD.WIDTH / 2;
      const cy = WORLD.HEIGHT / 2;
      ctx.translate(cx + this.shakeX, cy + this.shakeY);
      ctx.rotate(this.shakeRotation);
      ctx.translate(-cx, -cy);
    }
  }
}
