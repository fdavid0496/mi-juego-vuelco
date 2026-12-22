/**
 * Screens: pantallas superpuestas (DOM) de menú, pausa y fin de partida.
 *
 * Solo muestra/oculta y notifica decisiones del jugador mediante handlers;
 * no cambia la fase del juego por su cuenta (eso es tarea de Game.js).
 * Estilos en css/styles.css (clases .screen*).
 */

import { getPiece, MAX_LEVEL } from '../config/pieces.js';

export const SCREENS = Object.freeze({
  MENU: 'menu',
  PAUSE: 'pause',
  GAME_OVER: 'gameOver',
});

const REASON_TEXT = Object.freeze({
  overflow: 'El caldero se desbordó',
});

/** Formatea segundos como m:ss. */
function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class Screens {
  /**
   * @param {object} deps
   * @param {HTMLElement} deps.root Contenedor donde se montan las pantallas.
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {{ play?: Function, resume?: Function, restart?: Function, menu?: Function }} deps.handlers
   */
  constructor({ root, state, handlers }) {
    this.root = root;
    this.state = state;
    this.handlers = handlers;
    this.current = null;

    this._build();
    this._onKey = this._onKey.bind(this);
    window.addEventListener('keydown', this._onKey);
  }

  // ---------------------------------------------------------------------------
  // Construcción
  // ---------------------------------------------------------------------------

  _build() {
    this.root.classList.add('screens');
    this.root.innerHTML = `
      <section class="screen screen-menu" data-screen="${SCREENS.MENU}" aria-labelledby="menu-title" hidden>
        <div class="screen-card">
          <h1 class="screen-title" id="menu-title">Vuelco</h1>
          <p class="screen-subtitle">Funde esencias en el caldero</p>
          <ul class="screen-rules">
            <li>Suelta esencias: dos iguales se funden en una mayor.</li>
            <li>Rompe las piedras con fusiones que las toquen.</li>
            <li>Tras una <b>Sacudida</b>, las fusiones valen el doble 2 segundos.</li>
            <li>Si algo se queda sobre la línea, pierdes.</li>
          </ul>
          <p class="screen-best">Récord <b data-ref="menuBest">0</b></p>
          <button class="screen-btn is-primary" type="button" data-action="play">Jugar</button>
          <p class="screen-hint">
            <span class="only-keys"><kbd>←</kbd><kbd>→</kbd> apuntar · <kbd>↓</kbd> soltar · <kbd>Espacio</kbd> sacudir · <kbd>Esc</kbd> pausa</span>
            <span class="only-touch">Arrastra para apuntar y suelta el dedo para soltar</span>
          </p>
        </div>
      </section>

      <section class="screen screen-pause" data-screen="${SCREENS.PAUSE}" aria-labelledby="pause-title" hidden>
        <div class="screen-card">
          <h2 class="screen-title" id="pause-title">Pausa</h2>
          <button class="screen-btn is-primary" type="button" data-action="resume">Continuar</button>
          <button class="screen-btn" type="button" data-action="restart">Reiniciar</button>
          <button class="screen-btn is-ghost" type="button" data-action="menu">Menú</button>
        </div>
      </section>

      <section class="screen screen-over" data-screen="${SCREENS.GAME_OVER}" aria-labelledby="over-title" hidden>
        <div class="screen-card">
          <h2 class="screen-title" id="over-title">Fin de la partida</h2>
          <p class="screen-subtitle" data-ref="reason"></p>
          <p class="screen-record" data-ref="newRecord" hidden>¡Nuevo récord!</p>
          <div class="screen-final">
            <span class="screen-final-label">Puntos</span>
            <span class="screen-final-value" data-ref="finalScore">0</span>
            <span class="screen-best">Récord <b data-ref="overBest">0</b></span>
          </div>
          <dl class="screen-stats">
            <div><dt>Esencia mayor</dt><dd data-ref="highest"></dd></div>
            <div><dt>Fusiones</dt><dd data-ref="merges">0</dd></div>
            <div><dt>Combo máximo</dt><dd data-ref="maxCombo">0</dd></div>
            <div><dt>Piedras rotas</dt><dd data-ref="stones">0</dd></div>
            <div><dt>Sacudidas</dt><dd data-ref="shakes">0</dd></div>
            <div><dt>Tiempo</dt><dd data-ref="time">0:00</dd></div>
          </dl>
          <button class="screen-btn is-primary" type="button" data-action="restart">Jugar otra vez</button>
          <button class="screen-btn is-ghost" type="button" data-action="menu">Menú</button>
        </div>
      </section>
    `;

    this.el = {};
    for (const node of this.root.querySelectorAll('[data-ref]')) this.el[node.dataset.ref] = node;
    this.screens = {};
    for (const node of this.root.querySelectorAll('[data-screen]')) this.screens[node.dataset.screen] = node;

    for (const button of this.root.querySelectorAll('[data-action]')) {
      button.addEventListener('pointerdown', (e) => e.stopPropagation());
      button.addEventListener('click', (e) => {
        e.preventDefault();
        this.handlers[button.dataset.action]?.();
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Mostrar / ocultar
  // ---------------------------------------------------------------------------

  get isOpen() {
    return this.current !== null;
  }

  /**
   * @param {string} name Uno de SCREENS.
   * @param {{ reason?: string }} [data] Datos extra (p. ej. motivo del fin).
   */
  show(name, data = {}) {
    if (!this.screens[name]) throw new Error(`Pantalla desconocida: ${name}`);
    if (name === SCREENS.MENU) this._fillMenu();
    if (name === SCREENS.GAME_OVER) this._fillGameOver(data.reason);

    for (const [key, node] of Object.entries(this.screens)) {
      const visible = key === name;
      node.hidden = !visible;
      node.classList.toggle('is-visible', visible);
    }
    this.current = name;
    this.root.classList.add('is-open');

    // Foco al botón principal (teclado / lectores de pantalla)
    requestAnimationFrame(() => this.screens[name].querySelector('.is-primary')?.focus({ preventScroll: true }));
  }

  hide() {
    for (const node of Object.values(this.screens)) {
      node.hidden = true;
      node.classList.remove('is-visible');
    }
    this.current = null;
    this.root.classList.remove('is-open');
    if (document.activeElement && this.root.contains(document.activeElement)) document.activeElement.blur();
  }

  // ---------------------------------------------------------------------------
  // Contenido
  // ---------------------------------------------------------------------------

  _fillMenu() {
    this.el.menuBest.textContent = String(this.state.highScore);
  }

  _fillGameOver(reason) {
    const { state } = this;
    const { stats } = state;
    this.el.reason.textContent = REASON_TEXT[reason] ?? '';
    this.el.finalScore.textContent = String(state.score);
    this.el.overBest.textContent = String(state.highScore);
    this.el.newRecord.hidden = !state.isNewHighScore;

    const level = Math.min(Math.max(stats.highestLevel, 1), MAX_LEVEL);
    const piece = getPiece(level);
    this.el.highest.textContent = `${piece.name} (${level})`;
    this.el.highest.style.color = piece.color;
    this.el.merges.textContent = String(stats.merges);
    this.el.maxCombo.textContent = state.maxCombo > 1 ? `x${state.maxCombo}` : '—';
    this.el.stones.textContent = String(stats.stonesBroken);
    this.el.shakes.textContent = String(stats.shakesUsed);
    this.el.time.textContent = formatTime(stats.time);
  }

  /** Atajos de teclado mientras hay una pantalla abierta. */
  _onKey(e) {
    if (!this.current || e.repeat) return;
    if (e.code !== 'Enter' && e.code !== 'Space') return;
    // Si el foco está en un botón, el navegador ya lo activa
    if (document.activeElement?.tagName === 'BUTTON' && this.root.contains(document.activeElement)) return;
    e.preventDefault();
    const action = { [SCREENS.MENU]: 'play', [SCREENS.PAUSE]: 'resume', [SCREENS.GAME_OVER]: 'restart' }[this.current];
    this.handlers[action]?.();
  }

  destroy() {
    window.removeEventListener('keydown', this._onKey);
    this.root.innerHTML = '';
    this.current = null;
  }
}
