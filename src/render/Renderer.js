/**
 * Renderer: dibuja un frame completo del juego en el canvas.
 *
 * Orden de capas:
 *  1. Fondo + caldero (pre-renderizados en un lienzo estático; solo se
 *     regeneran al cambiar el tamaño de pantalla o si el dispositivo borra
 *     su contenido, ver layer.js).
 *  2. Motas de ambiente.
 *  3. Línea límite (con aviso y cuenta atrás en peligro).
 *  4. Guía de apuntado + pieza en la mano + vista previa de la siguiente.
 *  5. Esencias y piedras (posición interpolada entre pasos de física).
 *  6. Partículas.
 *  7. Viñeta roja de peligro y capa de depuración (si DEBUG).
 *
 * También conecta los eventos del juego con los efectos visuales
 * (partículas y temblor de cámara). El HUD con DOM vive en ui/HUD.js.
 */

import { WORLD, BOWL, DANGER, DROP, RENDER, EVENTS, DEBUG, LAYOUT, SHAKE, STONE } from '../config/constants.js';
import { STONE_STYLES, getPiece } from '../config/pieces.js';
import { QUEUE_KINDS } from '../core/GameState.js';
import { TUTORIAL_STEPS } from '../systems/Tutorial.js';
import { ENTITY_TYPES } from '../entities/Entity.js';
import { Camera } from './Camera.js';
import { PieceRenderer } from './PieceRenderer.js';
import { Particles } from './Particles.js';
import { rng } from '../utils/random.js';
import { TAU } from '../utils/math.js';
import { rgba } from '../utils/color.js';
import { createLayer, releaseLayer } from './layer.js';

const COLORS = Object.freeze({
  danger: '#ff4d6d',
  gold: '#ffd60a',
  text: '#e6e1ff',
  textDim: '#8f86b8',
  rim: '#6b5f8a',
  rimGlow: '#9d8cff',
  bowlTop: '#15121f',
  bowlBottom: '#211a33',
  liquid: '#7a6cff',
});

/** Vista previa "siguiente" (unidades lógicas). Su sitio depende de la pantalla: ver _placePreview. */
const PREVIEW = Object.freeze({ X: WORLD.WIDTH - 65, RADIUS: 26, FRAME: 10, TEXT: 13, SIDE_GAP: 34, MAX_ZOOM: 1.8, SMALL_SCREEN: 0.75 });
const AMBIENT_MOTES = 26;
const MAX_MERGE_SHAKE_LEVEL_FACTOR = 0.6; // Temblor leve en fusiones grandes

/** Zonas ocultas del dispositivo (muesca, barra inferior), definidas en el CSS. */
function safeInsets() {
  const css = getComputedStyle(document.documentElement);
  const read = (name) => parseFloat(css.getPropertyValue(name)) || 0;
  return { top: read('--safe-top'), bottom: read('--safe-bottom') };
}

/** Mano con el índice hacia arriba; (x, y) es la punta del dedo. */
function drawHand(ctx, x, y) {
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(x, y + 9); // Índice
    ctx.lineTo(x, y + 44);
    ctx.moveTo(x + 13, y + 32); // Dedos recogidos
    ctx.lineTo(x + 13, y + 50);
    ctx.moveTo(x + 26, y + 36);
    ctx.lineTo(x + 26, y + 52);
    ctx.moveTo(x - 13, y + 40); // Pulgar
    ctx.lineTo(x + 2, y + 56);
    ctx.moveTo(x + 6, y + 54); // Palma
    ctx.lineTo(x + 20, y + 54);
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#15121f';
  ctx.lineWidth = 20;
  shape();
  ctx.strokeStyle = COLORS.text;
  ctx.lineWidth = 14;
  shape();
  ctx.restore();
}

export class Renderer {
  /**
   * @param {object} deps
   * @param {HTMLCanvasElement} deps.canvas
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {import('../physics/World.js').World} deps.world
   * @param {import('../systems/DangerLine.js').DangerLine} deps.danger
   * @param {import('../systems/Tutorial.js').Tutorial} deps.tutorial
   * @param {import('../systems/PairHint.js').PairHint} deps.pairHint
   */
  constructor({ canvas, bus, state, world, danger, tutorial, pairHint }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.bus = bus;
    this.state = state;
    this.world = world;
    this.danger = danger;
    this.tutorial = tutorial;
    this.pairHint = pairHint;

    this.camera = new Camera();
    this.invalidate = this.invalidate.bind(this);
    this.pieces = new PieceRenderer({ onRestored: this.invalidate });
    this.particles = new Particles();

    this.time = 0;
    this.fps = 60;
    this._static = null; // Fondo + caldero pre-renderizados
    this._stale = false; // Dibujos guardados perdidos: rehacerlos en el próximo cuadro
    this._motes = Array.from({ length: AMBIENT_MOTES }, () => ({
      x: rng.range(0, WORLD.WIDTH),
      y: rng.range(0, WORLD.HEIGHT),
      r: rng.range(0.8, 2.4),
      speed: rng.range(6, 18),
      phase: rng.range(0, TAU),
    }));

    this._unsubscribe = this._bindEvents();
    canvas.addEventListener('contextrestored', this.invalidate);
    this.resize();
  }

  // ---------------------------------------------------------------------------
  // Tamaño
  // ---------------------------------------------------------------------------

  /** Ajusta el canvas al tamaño CSS actual (llamar en 'resize'). */
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const size = this.camera.resize(rect.width, rect.height, window.devicePixelRatio || 1, safeInsets());
    if (this.canvas.width !== size.width) this.canvas.width = size.width;
    if (this.canvas.height !== size.height) this.canvas.height = size.height;
    this.pieces.setScale(this.camera.scale);
    this._rebuildStatic();
    this._placePreview();
  }

  /**
   * Coloca la vista previa: a la derecha del caldero si hay sitio; si no, en la
   * esquina superior. La letra (y al lado, todo) crece si la pantalla es pequeña.
   */
  _placePreview() {
    const { cssScale, controlsAtSides } = this.camera;
    const text = Math.max(PREVIEW.TEXT, LAYOUT.MIN_TEXT / cssScale);
    const zoom = controlsAtSides ? Math.min(Math.max(PREVIEW.SMALL_SCREEN / cssScale, 1), PREVIEW.MAX_ZOOM) : 1;
    const radius = PREVIEW.RADIUS * zoom;
    const frame = radius + PREVIEW.FRAME;
    this._preview = {
      text,
      radius,
      frame,
      x: controlsAtSides ? BOWL.RIGHT + PREVIEW.SIDE_GAP + frame : PREVIEW.X,
      y: text + 5 + frame,
    };
  }

  /**
   * Marca los dibujos guardados (fondo y esencias) para rehacerlos. Se llama
   * cuando el dispositivo puede haberlos borrado.
   */
  invalidate() {
    this._stale = true;
  }

  _rebuildStatic() {
    releaseLayer(this._static, this.invalidate);
    this._static = this._buildStaticLayer(this.canvas.width, this.canvas.height);
  }

  /** Convierte coordenadas de cliente a X lógica (para InputManager). */
  toWorldX(clientX) {
    return this.camera.screenToWorld(clientX, 0, this.canvas.getBoundingClientRect()).x;
  }

  // ---------------------------------------------------------------------------
  // Eventos → efectos
  // ---------------------------------------------------------------------------

  _bindEvents() {
    const { bus, particles: fx, camera } = this;
    return [
      bus.on(EVENTS.PIECE_MERGED, (e) => {
        fx.merge(e.x, e.y, e.radius, e.entity.def.color, e.entity.def.glow);
        if (e.combo >= 2) fx.combo(e.x, e.y - e.radius, e.combo);
        if (e.level >= 7) camera.shake(SHAKE.CAMERA_SHAKE * MAX_MERGE_SHAKE_LEVEL_FACTOR * (e.level / 10), 0.25);
      }),
      bus.on(EVENTS.MAX_LEVEL_MERGED, (e) => {
        fx.maxMerge(e.x, e.y, e.radius, getPiece(10).color);
        camera.shake(SHAKE.CAMERA_SHAKE * 1.4, 0.6);
      }),
      bus.on(EVENTS.SCORE_CHANGED, (e) => {
        if (e.x !== undefined) fx.score(e.x, e.y, e.delta, e.multiplier);
      }),
      bus.on(EVENTS.STONE_HIT, ({ stone, broken }) => {
        const style = STONE_STYLES[stone.kind];
        if (broken) fx.stoneBreak(stone.x, stone.y, style.edge, style.crack);
        else fx.stoneHit(stone.x, stone.y, style.crack);
      }),
      bus.on(EVENTS.DEVOURED, ({ by, eaten }) => {
        fx.devour(by.x, by.y, by.def.glow, eaten.map((e) => ({ x: e.x, y: e.y, radius: e.radius, color: e.def.color })));
        camera.shake(SHAKE.CAMERA_SHAKE, 0.5);
      }),
      bus.on(EVENTS.SHAKE_USED, (e) => camera.shake(e.intensity, e.duration)),
      bus.on(EVENTS.GAME_START, () => fx.clear()),
    ];
  }

  // ---------------------------------------------------------------------------
  // Frame
  // ---------------------------------------------------------------------------

  /** Avanza las animaciones visuales (no la física). */
  update(dt) {
    this.time += dt;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    this.camera.update(dt);
    if (!this.state.isPaused) this.particles.update(dt);
    for (const m of this._motes) {
      m.y -= m.speed * dt;
      if (m.y < -10) {
        m.y = WORLD.HEIGHT + 10;
        m.x = rng.range(0, WORLD.WIDTH);
      }
    }
  }

  /**
   * Dibuja el frame.
   * @param {number} alpha Fracción entre el último paso de física y el siguiente (0..1).
   */
  render(alpha) {
    const { ctx, camera } = this;

    if (this._stale) {
      this._stale = false;
      this._rebuildStatic();
      this.pieces.rebuild();
    }

    camera.applyScreen(ctx);
    // El color base borra siempre el cuadro anterior, aunque el fondo guardado se haya perdido
    ctx.fillStyle = RENDER.BACKGROUND;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this._static, 0, 0);

    camera.applyWorld(ctx);
    this._drawMotes(ctx);
    this._drawShakeBonus(ctx);
    this._drawDangerLine(ctx);
    this._drawHand(ctx);
    this._drawNextPreview(ctx);
    this._drawEntities(ctx, alpha);
    this._drawDangerCountdown(ctx);
    this._drawTutorial(ctx);
    this.particles.draw(ctx);

    camera.applyScreen(ctx);
    this._drawDangerVignette(ctx);
    if (DEBUG) this._drawDebug(ctx, alpha);
  }

  // ---------------------------------------------------------------------------
  // Capa estática (fondo + caldero)
  // ---------------------------------------------------------------------------

  _buildStaticLayer(width, height) {
    const layer = createLayer(width, height, this.invalidate);
    const g = layer.getContext('2d');

    // Fondo: degradado oscuro con un leve resplandor en el centro
    g.fillStyle = RENDER.BACKGROUND;
    g.fillRect(0, 0, width, height);
    const glow = g.createRadialGradient(width / 2, height * 0.7, 0, width / 2, height * 0.7, Math.max(width, height) * 0.7);
    glow.addColorStop(0, 'rgba(122,108,255,0.10)');
    glow.addColorStop(1, 'rgba(122,108,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, width, height);

    // Caldero en coordenadas lógicas
    this.camera.applyWorld(g, false);
    const { LEFT: l, RIGHT: r, TOP: t, BOTTOM: b, CORNER_RADIUS: cr } = BOWL;
    const rimW = 10;

    const bowlPath = () => {
      g.beginPath();
      g.moveTo(l, t);
      g.lineTo(l, b - cr);
      g.arcTo(l, b, l + cr, b, cr);
      g.lineTo(r - cr, b);
      g.arcTo(r, b, r, b - cr, cr);
      g.lineTo(r, t);
    };

    // Interior
    bowlPath();
    g.closePath();
    const inner = g.createLinearGradient(0, t, 0, b);
    inner.addColorStop(0, rgba(COLORS.bowlTop, 0.55));
    inner.addColorStop(1, COLORS.bowlBottom);
    g.fillStyle = inner;
    g.fill();

    // Brillo de "líquido" mágico en el fondo
    g.save();
    bowlPath();
    g.closePath();
    g.clip();
    const liquid = g.createRadialGradient((l + r) / 2, b + 40, 10, (l + r) / 2, b + 40, (r - l) * 0.75);
    liquid.addColorStop(0, rgba(COLORS.liquid, 0.28));
    liquid.addColorStop(1, rgba(COLORS.liquid, 0));
    g.fillStyle = liquid;
    g.fillRect(l, t, r - l, b - t);
    g.restore();

    // Borde con resplandor (el borde va por fuera de la zona de juego)
    g.save();
    g.shadowColor = COLORS.rimGlow;
    g.shadowBlur = 18 * this.camera.scale;
    g.strokeStyle = COLORS.rim;
    g.lineWidth = rimW;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(l - rimW / 2, t);
    g.lineTo(l - rimW / 2, b - cr);
    g.arcTo(l - rimW / 2, b + rimW / 2, l + cr, b + rimW / 2, cr + rimW / 2);
    g.lineTo(r - cr, b + rimW / 2);
    g.arcTo(r + rimW / 2, b + rimW / 2, r + rimW / 2, b - cr, cr + rimW / 2);
    g.lineTo(r + rimW / 2, t);
    g.stroke();
    g.restore();

    // Labios del caldero
    g.fillStyle = COLORS.rimGlow;
    for (const x of [l - rimW / 2, r + rimW / 2]) {
      g.beginPath();
      g.ellipse(x, t, rimW * 0.9, rimW * 0.5, 0, 0, TAU);
      g.fill();
    }

    return layer;
  }

  // ---------------------------------------------------------------------------
  // Capas dinámicas
  // ---------------------------------------------------------------------------

  _drawMotes(ctx) {
    for (const m of this._motes) {
      const a = 0.25 + 0.25 * Math.sin(this.time * 1.5 + m.phase);
      ctx.fillStyle = rgba(COLORS.rimGlow, a);
      ctx.beginPath();
      ctx.arc(m.x + Math.sin(this.time * 0.6 + m.phase) * 8, m.y, m.r, 0, TAU);
      ctx.fill();
    }
  }

  /** Resplandor dorado del caldero mientras dura el bono de la Sacudida. */
  _drawShakeBonus(ctx) {
    const t = this.state.shakeBonusTimer / SHAKE.BONUS_TIME;
    if (t <= 0) return;
    const { LEFT: l, RIGHT: r, TOP: top, BOTTOM: b, CORNER_RADIUS: cr } = BOWL;
    ctx.save();
    ctx.strokeStyle = rgba(COLORS.gold, 0.25 + 0.75 * t);
    ctx.fillStyle = rgba(COLORS.gold, 0.1 * t);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(l - 5, top);
    ctx.lineTo(l - 5, b - cr);
    ctx.arcTo(l - 5, b + 5, l + cr, b + 5, cr + 5);
    ctx.lineTo(r - cr, b + 5);
    ctx.arcTo(r + 5, b + 5, r + 5, b - cr, cr + 5);
    ctx.lineTo(r + 5, top);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawDangerLine(ctx) {
    const p = this.danger.progress;
    const y = DANGER.LINE_Y;
    const pulse = p > 0 ? 0.5 + 0.5 * Math.sin(this.time * (8 + p * 14)) : 0;

    ctx.save();
    ctx.strokeStyle = rgba(COLORS.danger, p > 0 ? 0.55 + 0.45 * pulse : 0.35);
    ctx.lineWidth = p > 0 ? 3 + 2 * pulse : 2;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -this.time * 20;
    if (p > 0) {
      ctx.shadowColor = COLORS.danger;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.moveTo(BOWL.LEFT, y);
    ctx.lineTo(BOWL.RIGHT, y);
    ctx.stroke();
    ctx.restore();
  }

  /** Cuenta atrás de peligro: por delante de las piezas, con borde oscuro para leerse sobre cualquiera. */
  _drawDangerCountdown(ctx) {
    const p = this.danger.progress;
    if (p <= 0) return;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * (8 + p * 14));
    const text = this.danger.timeLeft.toFixed(1);
    const x = WORLD.WIDTH / 2;
    const y = DANGER.LINE_Y + 50;
    ctx.save();
    ctx.font = `800 ${54 + pulse * 8}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = RENDER.BACKGROUND;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = COLORS.danger;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  _drawHand(ctx) {
    const s = this.state;
    if (!s.isPlaying || !s.current) return;
    const x = s.aimX;
    const ready = s.dropCooldown <= 0;

    // Guía vertical que se desvanece hacia abajo
    const guide = ctx.createLinearGradient(0, DROP.Y, 0, BOWL.BOTTOM);
    guide.addColorStop(0, 'rgba(230,225,255,0.28)');
    guide.addColorStop(1, 'rgba(230,225,255,0)');
    ctx.strokeStyle = guide;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.moveTo(x, DROP.Y);
    ctx.lineTo(x, BOWL.BOTTOM);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ligero balanceo de la pieza en espera
    const bob = Math.sin(this.time * 3) * 2;
    this.pieces.drawQueueItem(ctx, s.current, x, DROP.Y + bob, {
      alpha: ready ? 1 : 0.45,
      time: this.time,
    });
  }

  _drawNextPreview(ctx) {
    const item = this.state.next;
    if (!item) return;
    const { x, y, radius: maxRadius, frame, text } = this._preview;
    const isStone = item.kind === QUEUE_KINDS.STONE;
    const radius = isStone ? STONE.RADIUS : getPiece(item.level).radius;
    const scale = Math.min(maxRadius / PREVIEW.RADIUS, maxRadius / radius);

    ctx.save();
    // Marco
    ctx.strokeStyle = isStone ? rgba(COLORS.danger, 0.6 + 0.4 * Math.sin(this.time * 6)) : rgba(COLORS.rim, 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, frame, 0, TAU);
    ctx.stroke();

    // Etiqueta
    ctx.font = `700 ${text}px system-ui, sans-serif`;
    ctx.fillStyle = isStone ? COLORS.danger : COLORS.textDim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isStone ? '¡PIEDRA!' : 'SIGUIENTE', x, y - frame - 2 - text / 2);
    ctx.restore();

    this.pieces.drawQueueItem(ctx, item, x, y, { scale, time: this.time });
  }

  _drawEntities(ctx, alpha) {
    const offenders = this.danger.offenders;
    const dangerLevel = Math.max(this.danger.progress, 0.3);
    for (const e of this.state.entities) {
      if (e.destroyed) continue;
      const b = e.body;
      const x = b.interpolatedX(alpha);
      const y = b.interpolatedY(alpha);
      const angle = b.interpolatedAngle(alpha);
      const opts = { time: this.time, danger: offenders.includes(e) ? dangerLevel : 0 };
      if (e.type === ENTITY_TYPES.STONE) this.pieces.drawStone(ctx, e, x, y, angle, opts);
      else this.pieces.drawEssence(ctx, e, x, y, angle, opts);
    }
  }

  /** Ayudas de la primera partida: mano del gesto y parejas que acercar. */
  _drawTutorial(ctx) {
    const { tutorial, state } = this;
    if (!state.isPlaying) return;
    if (tutorial.demo) drawHand(ctx, state.aimX, DROP.Y + 48 + Math.sin(this.time * 4) * 3);

    if (tutorial.step === TUTORIAL_STEPS.SHAKE) {
      this._drawPairs(ctx, tutorial.pairs, 0.6 + 0.4 * Math.sin(this.time * 6), 4);
    } else {
      this._drawPairs(ctx, this.pairHint.pairs, 0.7 + 0.25 * Math.sin(this.time * 3), 4);
    }
  }

  /** Aro dorado en las parejas que una Sacudida puede juntar. */
  _drawPairs(ctx, pairs, alpha, lineWidth) {
    if (pairs.length === 0) return;
    ctx.save();
    ctx.strokeStyle = rgba(COLORS.gold, alpha);
    ctx.lineWidth = lineWidth;
    // Sin repetir: una esencia puede estar en varias parejas
    for (const e of new Set(pairs.filter(([a, b]) => !a.destroyed && !b.destroyed).flat())) {
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 3, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Bordes rojos que laten mientras corre la cuenta atrás. */
  _drawDangerVignette(ctx) {
    const p = this.danger.progress;
    if (p <= 0) return;
    const { width, height } = this.canvas;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * (8 + p * 14));
    const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.75);
    v.addColorStop(0, 'rgba(255,77,109,0)');
    v.addColorStop(1, rgba(COLORS.danger, (0.12 + 0.25 * p) * (0.6 + 0.4 * pulse)));
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  _drawDebug(ctx, alpha) {
    this.camera.applyWorld(ctx, false);
    ctx.lineWidth = 1;
    for (const b of this.world.bodies) {
      ctx.strokeStyle = b.sleeping ? 'rgba(120,120,120,0.8)' : 'rgba(0,255,160,0.8)';
      ctx.beginPath();
      ctx.arc(b.interpolatedX(alpha), b.interpolatedY(alpha), b.radius, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,200,255,0.6)';
    for (const s of this.world.segments) {
      ctx.beginPath();
      ctx.moveTo(s.x1, Math.max(s.y1, 0));
      ctx.lineTo(s.x2, Math.max(s.y2, 0));
      ctx.stroke();
    }
    this.camera.applyScreen(ctx);
    ctx.fillStyle = '#00ffa0';
    ctx.font = `${12 * this.camera.dpr}px ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(
      `FPS ${this.fps.toFixed(0)} · cuerpos ${this.world.bodies.length} · partículas ${this.particles.count}`,
      8 * this.camera.dpr,
      this.canvas.height - 10 * this.camera.dpr,
    );
  }

  destroy() {
    this.canvas.removeEventListener('contextrestored', this.invalidate);
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
  }
}
