/**
 * PieceRenderer: dibuja las esencias y las piedras.
 *
 * Rendimiento: cada nivel de esencia se pre-renderiza una vez en dos
 * "sprites" (lienzos fuera de pantalla) a la resolución real de pantalla:
 *  - base: halo, cuerpo con degradado y brillo (no rota),
 *  - runa: el símbolo del nivel (rota con la pieza).
 * Así cada frame solo hace drawImage, sin degradados ni sombras costosas.
 * Los sprites se regeneran si cambia la escala (redimensionar ventana).
 *
 * Las piedras son pocas y su forma es única por piedra, así que se dibujan
 * con trazados (geometría cacheada por piedra).
 */

import { PIECES, STONE_TYPES, STONE_STYLES } from '../config/pieces.js';
import { STONE } from '../config/constants.js';
import { QUEUE_KINDS } from '../core/GameState.js';
import { Random } from '../utils/random.js';
import { TAU } from '../utils/math.js';
import { rgba, shade } from '../utils/color.js';
import { createLayer, releaseLayer } from './layer.js';

/** Margen del sprite respecto al radio para que quepa el halo. */
const GLOW_PAD = 1.55;
/** Pulso suave de "respiración" de las esencias. */
const BREATH_SPEED = 2.2;
const BREATH_AMOUNT = 0.025;
/** Puntos del contorno irregular de las piedras. */
const STONE_VERTICES = 11;

export class PieceRenderer {
  /** @param {{ onRestored?: () => void }} [opts] Aviso de que los sprites se han perdido (ver layer.js). */
  constructor({ onRestored = null } = {}) {
    this._onRestored = onRestored;
    this._pixelScale = 0;
    /** @type {Array<{base: CanvasImageSource, rune: CanvasImageSource, size: number}>} */
    this._sprites = [];
    /** Geometría de cada piedra (contorno y grietas), generada una vez. */
    this._stoneShapes = new WeakMap();
  }

  /**
   * Ajusta la resolución de los sprites a la escala de pantalla
   * (píxeles de dispositivo por unidad lógica).
   */
  setScale(pixelScale) {
    // Se redondea para no regenerar por cambios mínimos.
    const rounded = Math.max(0.25, Math.round(pixelScale * 20) / 20);
    if (rounded === this._pixelScale) return;
    this._pixelScale = rounded;
    this.rebuild();
  }

  /** Vuelve a dibujar los sprites (cambio de escala o contenido perdido). */
  rebuild() {
    if (this._pixelScale === 0) return;
    this._sprites.forEach((sprite) => this._releaseSprite(sprite));
    this._sprites = PIECES.map((def) => this._buildEssenceSprites(def, this._pixelScale));
  }

  _releaseSprite({ base, rune }) {
    releaseLayer(base, this._onRestored);
    releaseLayer(rune, this._onRestored);
  }

  // ---------------------------------------------------------------------------
  // Esencias
  // ---------------------------------------------------------------------------

  /**
   * @param {CanvasRenderingContext2D} ctx  Con la transformación del mundo aplicada.
   * @param {import('../entities/Essence.js').Essence} essence
   * @param {number} x
   * @param {number} y
   * @param {number} angle
   * @param {object} [opts]
   * @param {number} [opts.time]     Reloj para animaciones.
   * @param {number} [opts.danger]   0..1, resalta la pieza que rebasa la línea.
   */
  drawEssence(ctx, essence, x, y, angle, { time = 0, danger = 0 } = {}) {
    const breath = 1 + Math.sin(time * BREATH_SPEED + essence.id) * BREATH_AMOUNT;
    this._drawEssenceSprite(ctx, essence.level, x, y, angle, essence.visualScale * breath);

    if (danger > 0) {
      const r = essence.radius * essence.visualScale;
      const pulse = 0.5 + 0.5 * Math.sin(time * 14);
      ctx.strokeStyle = rgba('#ff4d6d', 0.35 + 0.55 * pulse * danger);
      ctx.lineWidth = 3 + 2 * pulse;
      ctx.beginPath();
      ctx.arc(x, y, r + 4, 0, TAU);
      ctx.stroke();
    }
  }

  /** Dibuja el sprite de un nivel con escala adicional (vista previa, pop). */
  _drawEssenceSprite(ctx, level, x, y, angle, scale = 1) {
    const sprite = this._sprites[level - 1];
    if (!sprite || scale <= 0) return;
    const size = sprite.size * scale;
    const half = size / 2;
    ctx.drawImage(sprite.base, x - half, y - half, size, size);
    if (angle) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.drawImage(sprite.rune, -half, -half, size, size);
      ctx.restore();
    } else {
      ctx.drawImage(sprite.rune, x - half, y - half, size, size);
    }
  }

  /**
   * Dibuja una esencia suelta ocupando un lienzo cuadrado (para la interfaz).
   * @param {HTMLCanvasElement} canvas
   * @param {number} level
   */
  drawIcon(canvas, level) {
    const def = PIECES[level - 1];
    const px = canvas.width;
    const sprite = this._buildEssenceSprites(def, px / (def.radius * 2 * GLOW_PAD));
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, px, px);
    ctx.drawImage(sprite.base, 0, 0, px, px);
    ctx.drawImage(sprite.rune, 0, 0, px, px);
    this._releaseSprite(sprite);
  }

  _buildEssenceSprites(def, pixelScale) {
    const size = def.radius * 2 * GLOW_PAD; // unidades lógicas
    const px = Math.max(4, Math.ceil(size * pixelScale));
    const k = px / size; // píxeles por unidad dentro del sprite
    const c = px / 2;
    const r = def.radius * k;

    // --- Base ---
    const base = createLayer(px, px, this._onRestored);
    const g = base.getContext('2d');

    // Halo exterior
    const halo = g.createRadialGradient(c, c, r * 0.7, c, c, r * GLOW_PAD);
    halo.addColorStop(0, rgba(def.glow, 0.45));
    halo.addColorStop(1, rgba(def.glow, 0));
    g.fillStyle = halo;
    g.fillRect(0, 0, px, px);

    // Cuerpo con luz desde arriba-izquierda
    const body = g.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.05, c, c, r);
    body.addColorStop(0, def.core);
    body.addColorStop(0.35, def.color);
    body.addColorStop(1, shade(def.color, -0.45));
    g.fillStyle = body;
    g.beginPath();
    g.arc(c, c, r, 0, TAU);
    g.fill();

    // Borde luminoso
    g.strokeStyle = rgba(def.glow, 0.85);
    g.lineWidth = Math.max(1, r * 0.06);
    g.beginPath();
    g.arc(c, c, r - g.lineWidth / 2, 0, TAU);
    g.stroke();

    // Reflejo especular
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.beginPath();
    g.ellipse(c - r * 0.35, c - r * 0.45, r * 0.32, r * 0.18, -0.6, 0, TAU);
    g.fill();

    // --- Runa ---
    const rune = createLayer(px, px, this._onRestored);
    const rg = rune.getContext('2d');
    rg.translate(c, c);
    const runeColor = def.rune ?? def.core;
    rg.strokeStyle = rgba(runeColor, 0.9);
    rg.fillStyle = rgba(runeColor, 0.9);
    rg.lineWidth = Math.max(1, r * 0.09);
    rg.lineCap = 'round';
    rg.lineJoin = 'round';
    rg.shadowColor = def.glow;
    rg.shadowBlur = r * 0.25;
    drawSymbol(rg, def.symbol, r * 0.48);

    return { base, rune, size };
  }

  // ---------------------------------------------------------------------------
  // Piedras
  // ---------------------------------------------------------------------------

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../entities/Stone.js').Stone} stone
   */
  drawStone(ctx, stone, x, y, angle, { time = 0, danger = 0 } = {}) {
    const shape = this._stoneShape(stone);
    const r = stone.radius * stone.visualScale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    this._drawStoneBody(ctx, stone.kind, shape, r, {
      damage: stone.damage,
      flash: stone.flashIntensity,
      time,
    });
    ctx.restore();

    if (danger > 0) {
      ctx.strokeStyle = rgba('#ff4d6d', 0.4 + 0.5 * danger);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, TAU);
      ctx.stroke();
    }
  }

  _drawStoneBody(ctx, kind, shape, r, { damage = 0, flash = 0, time = 0 }) {
    const style = STONE_STYLES[kind];

    // Contorno irregular
    ctx.beginPath();
    shape.outline.forEach(([px, py], i) => (i ? ctx.lineTo(px * r, py * r) : ctx.moveTo(px * r, py * r)));
    ctx.closePath();
    const fill = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    fill.addColorStop(0, shade(style.edge, -0.1));
    fill.addColorStop(1, style.color);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = style.edge;
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.stroke();

    // Sello rúnico de la reforzada (se apaga con el daño)
    if (kind === STONE_TYPES.REINFORCED) {
      const glow = (1 - damage) * (0.7 + 0.3 * Math.sin(time * 3));
      ctx.strokeStyle = rgba(style.rune, 0.25 + 0.6 * glow);
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - Math.PI / 2;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52);
      }
      ctx.stroke();
    }

    // Grietas (visibles cuando tiene daño)
    if (damage > 0) {
      ctx.strokeStyle = style.crack;
      ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.lineCap = 'round';
      ctx.shadowColor = style.crack;
      ctx.shadowBlur = r * 0.3;
      ctx.beginPath();
      for (const crack of shape.cracks) {
        crack.forEach(([px, py], i) => (i ? ctx.lineTo(px * r, py * r) : ctx.moveTo(px * r, py * r)));
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Destello al recibir un golpe
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.55 * flash})`;
      ctx.beginPath();
      shape.outline.forEach(([px, py], i) => (i ? ctx.lineTo(px * r, py * r) : ctx.moveTo(px * r, py * r)));
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Genera (una vez) el contorno y las grietas de una piedra, en radios unitarios. */
  _stoneShape(stone) {
    let shape = this._stoneShapes.get(stone);
    if (!shape) {
      shape = buildStoneShape(stone.crackSeed);
      this._stoneShapes.set(stone, shape);
    }
    return shape;
  }

  // ---------------------------------------------------------------------------
  // Vista previa (cola actual / siguiente)
  // ---------------------------------------------------------------------------

  /**
   * Dibuja un elemento de la cola (esencia o piedra) sin entidad física.
   * @param {{kind:string, level?:number, stoneKind?:string}} item
   */
  drawQueueItem(ctx, item, x, y, { scale = 1, alpha = 1, time = 0 } = {}) {
    if (!item) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (item.kind === QUEUE_KINDS.STONE) {
      ctx.translate(x, y);
      this._drawStoneBody(ctx, item.stoneKind, PREVIEW_STONE_SHAPE, STONE.RADIUS * scale, { time });
    } else {
      this._drawEssenceSprite(ctx, item.level, x, y, 0, scale);
    }
    ctx.restore();
  }
}

// -----------------------------------------------------------------------------
// Geometría de piedras
// -----------------------------------------------------------------------------

function buildStoneShape(seed) {
  const r = new Random(seed);
  const outline = [];
  for (let i = 0; i < STONE_VERTICES; i++) {
    const a = (i / STONE_VERTICES) * TAU + r.range(-0.15, 0.15);
    const d = r.range(0.86, 1.0);
    outline.push([Math.cos(a) * d, Math.sin(a) * d]);
  }

  // 3 grietas quebradas que salen de un punto cercano al centro
  const cracks = [];
  const ox = r.range(-0.15, 0.15);
  const oy = r.range(-0.15, 0.15);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + r.range(-0.4, 0.4);
    const crack = [[ox, oy]];
    let d = 0;
    while (d < 0.8) {
      d += r.range(0.2, 0.32);
      const ja = a + r.range(-0.35, 0.35);
      crack.push([ox + Math.cos(ja) * d, oy + Math.sin(ja) * d]);
    }
    cracks.push(crack);
  }
  return { outline, cracks };
}

const PREVIEW_STONE_SHAPE = buildStoneShape(12345);

// -----------------------------------------------------------------------------
// Runas de cada nivel (dibujadas centradas en el origen, tamaño s)
// -----------------------------------------------------------------------------

function drawSymbol(g, symbol, s) {
  g.beginPath();
  switch (symbol) {
    case 'dot':
      g.arc(0, 0, s * 0.32, 0, TAU);
      g.fill();
      return;

    case 'drop':
      g.moveTo(0, -s * 0.8);
      g.bezierCurveTo(s * 0.7, -s * 0.05, s * 0.55, s * 0.7, 0, s * 0.7);
      g.bezierCurveTo(-s * 0.55, s * 0.7, -s * 0.7, -s * 0.05, 0, -s * 0.8);
      break;

    case 'triangle':
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - Math.PI / 2;
        const p = [Math.cos(a) * s * 0.75, Math.sin(a) * s * 0.75 + s * 0.1];
        i ? g.lineTo(...p) : g.moveTo(...p);
      }
      g.closePath();
      break;

    case 'leaf':
      g.moveTo(0, -s * 0.8);
      g.quadraticCurveTo(s * 0.8, 0, 0, s * 0.8);
      g.quadraticCurveTo(-s * 0.8, 0, 0, -s * 0.8);
      g.moveTo(0, -s * 0.5);
      g.lineTo(0, s * 0.6);
      break;

    case 'wave':
      for (let row = -1; row <= 1; row += 2) {
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const px = (t - 0.5) * s * 1.6;
          const py = Math.sin(t * TAU) * s * 0.18 + row * s * 0.3;
          i ? g.lineTo(px, py) : g.moveTo(px, py);
        }
      }
      break;

    case 'diamond':
      g.moveTo(0, -s * 0.85);
      g.lineTo(s * 0.6, 0);
      g.lineTo(0, s * 0.85);
      g.lineTo(-s * 0.6, 0);
      g.closePath();
      g.moveTo(-s * 0.6, 0);
      g.lineTo(s * 0.6, 0);
      break;

    case 'moon':
      g.arc(0, 0, s * 0.7, Math.PI * 0.3, Math.PI * 1.7);
      g.arc(s * 0.3, 0, s * 0.5, Math.PI * 1.55, Math.PI * 0.45, true);
      g.closePath();
      g.fill();
      return;

    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU - Math.PI / 2;
        const d = i % 2 === 0 ? s * 0.85 : s * 0.36;
        i ? g.lineTo(Math.cos(a) * d, Math.sin(a) * d) : g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      g.closePath();
      break;

    case 'eye':
      g.moveTo(-s * 0.9, 0);
      g.quadraticCurveTo(0, -s * 0.75, s * 0.9, 0);
      g.quadraticCurveTo(0, s * 0.75, -s * 0.9, 0);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, s * 0.25, 0, TAU);
      g.fill();
      return;

    case 'spirit':
      g.arc(0, 0, s * 0.42, 0, TAU);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const inner = s * 0.58;
        const outer = i % 2 === 0 ? s * 0.95 : s * 0.75;
        g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        g.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      }
      g.stroke();
      g.beginPath();
      g.arc(0, 0, s * 0.16, 0, TAU);
      g.fill();
      return;

    default:
      g.arc(0, 0, s * 0.5, 0, TAU);
  }
  g.stroke();
}
