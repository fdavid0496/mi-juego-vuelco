/**
 * Screens: pantallas superpuestas (DOM) de menú, pausa y fin de partida.
 *
 * Solo muestra/oculta y notifica decisiones del jugador mediante handlers;
 * no cambia la fase del juego por su cuenta (eso es tarea de Game.js).
 * Estilos en css/styles.css (clases .screen*).
 */

import { UI } from '../config/constants.js';
import { GOAL_TYPES } from '../config/daily.js';
import { getPiece, MAX_LEVEL, PIECES } from '../config/pieces.js';
import { PieceRenderer } from '../render/PieceRenderer.js';

export const SCREENS = Object.freeze({
  MENU: 'menu',
  PAUSE: 'pause',
  GAME_OVER: 'gameOver',
  COLLECTION: 'collection',
});

/** Resolución de los iconos de la colección (px). */
const ICON_SIZE = 128;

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
   * @param {import('../systems/DailyChallenge.js').DailyChallenge} [deps.daily]
   * @param {import('../systems/Collection.js').Collection} [deps.collection]
   * @param {{ play?: Function, daily?: Function, collection?: Function, resume?: Function, restart?: Function, menu?: Function }} deps.handlers
   */
  constructor({ root, state, handlers, daily = null, collection = null }) {
    this.root = root;
    this.state = state;
    this.daily = daily;
    this.collection = collection;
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
          <button class="screen-btn screen-daily" type="button" data-action="daily">
            <span>Reto del día</span>
            <small data-ref="menuDaily"></small>
          </button>
          <button class="screen-btn is-ghost" type="button" data-action="collection">Colección <span data-ref="menuCollection"></span></button>
          <p class="screen-hint">
            <span class="only-keys"><kbd>←</kbd><kbd>→</kbd> apuntar · <kbd>↓</kbd> soltar · <kbd>Espacio</kbd> sacudir · <kbd>Esc</kbd> pausa</span>
            <span class="only-touch">Arrastra para apuntar y suelta el dedo para soltar</span>
          </p>
        </div>
      </section>

      <section class="screen screen-pause" data-screen="${SCREENS.PAUSE}" aria-labelledby="pause-title" hidden>
        <div class="screen-card">
          <h2 class="screen-title" id="pause-title" data-ref="pauseTitle">Pausa</h2>
          <p class="screen-subtitle" data-ref="pauseNote" hidden>Perderás esta partida. Pulsa <kbd>R</kbd> otra vez para confirmar.</p>
          <button class="screen-btn is-primary" type="button" data-action="resume">Continuar</button>
          <button class="screen-btn" type="button" data-action="restart">Reiniciar</button>
          <button class="screen-btn is-ghost" type="button" data-action="menu">Menú</button>
        </div>
      </section>

      <section class="screen screen-over" data-screen="${SCREENS.GAME_OVER}" aria-labelledby="over-title" hidden>
        <div class="screen-card">
          <h2 class="screen-title" id="over-title">Fin de la partida</h2>
          <p class="screen-subtitle" data-ref="reason"></p>
          <p class="screen-record" data-ref="newRecord" hidden></p>
          <div class="screen-final">
            <span class="screen-final-label">Puntos</span>
            <span class="screen-final-value" data-ref="finalScore">0</span>
            <span class="screen-best">Récord <b data-ref="overBest">0</b></span>
          </div>
          <p class="screen-goal" data-ref="goal"></p>
          <button class="screen-btn is-primary" type="button" data-action="restart">Jugar otra vez</button>
          <button class="screen-btn screen-daily" type="button" data-action="daily" data-ref="overDailyBtn">
            <span>Reto del día</span>
            <small data-ref="overDaily"></small>
          </button>
          <dl class="screen-stats">
            <div><dt>Esencia mayor</dt><dd data-ref="highest"></dd></div>
            <div><dt>Combo máximo</dt><dd data-ref="maxCombo">0</dd></div>
            <div><dt>Tiempo</dt><dd data-ref="time">0:00</dd></div>
          </dl>
          <button class="screen-btn is-ghost" type="button" data-action="menu">Menú</button>
        </div>
      </section>

      <section class="screen screen-collection" data-screen="${SCREENS.COLLECTION}" aria-labelledby="collection-title" hidden>
        <div class="screen-card">
          <h2 class="screen-title" id="collection-title">Colección</h2>
          <p class="screen-subtitle" data-ref="collectionCount"></p>
          <ul class="collection-grid" data-ref="collectionGrid"></ul>
          <button class="screen-btn is-primary" type="button" data-action="menu">Volver</button>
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
   * @param {{ reason?: string, askRestart?: boolean, restored?: boolean }} [data] Datos extra de la pantalla.
   */
  show(name, data = {}) {
    if (!this.screens[name]) throw new Error(`Pantalla desconocida: ${name}`);
    if (name === SCREENS.MENU) this._fillMenu();
    if (name === SCREENS.COLLECTION) this._fillCollection();
    if (name === SCREENS.PAUSE) {
      this.el.pauseTitle.textContent = data.askRestart ? '¿Reiniciar?' : data.restored ? 'Partida guardada' : 'Pausa';
      this.el.pauseNote.hidden = !data.askRestart;
    }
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
    if (this.daily) this.el.menuDaily.textContent = this._dailyStatus();
    if (this.collection) {
      this.el.menuCollection.textContent = `${this.collection.discovered}/${this.collection.total}`;
    }
  }

  /** "Rompe 12 piedras · Racha: 3 días" o su versión ya cumplida. */
  _dailyStatus() {
    const { text, isDone, streak } = this.daily;
    const parts = [isDone ? '✓ Cumplido hoy' : text];
    if (streak > 0) parts.push(`Racha: ${streak} ${streak === 1 ? 'día' : 'días'}`);
    return parts.join(' · ');
  }

  _fillCollection() {
    if (!this.collection) return;
    const { collection } = this;
    const icons = this._buildIcons(); // En cada apertura: el dispositivo pudo borrar los anteriores
    this.el.collectionCount.textContent =
      collection.discovered === collection.total
        ? '¡Has creado todas las esencias!'
        : `${collection.discovered} de ${collection.total} descubiertas`;

    this.el.collectionGrid.replaceChildren(
      ...PIECES.map(({ level, name }) => {
        const known = collection.has(level);
        const item = document.createElement('li');
        item.className = known ? 'collection-item' : 'collection-item is-unknown';
        const label = document.createElement('b');
        label.textContent = known ? name : '???';
        const times = document.createElement('small');
        times.textContent = known && collection.count(level) > 0 ? `×${collection.count(level)}` : '';
        const mystery = document.createElement('span');
        mystery.className = 'collection-mystery';
        mystery.textContent = '?';
        item.append(known ? icons[level - 1] : mystery, label, times);
        return item;
      }),
    );
  }

  _buildIcons() {
    const renderer = new PieceRenderer();
    return PIECES.map(({ level }) => {
      const canvas = document.createElement('canvas');
      canvas.width = ICON_SIZE;
      canvas.height = ICON_SIZE;
      canvas.setAttribute('aria-hidden', 'true');
      renderer.drawIcon(canvas, level);
      return canvas;
    });
  }

  _fillGameOver(reason) {
    const { state } = this;
    const { stats } = state;
    this.el.reason.textContent = REASON_TEXT[reason] ?? '';
    this.el.finalScore.textContent = String(state.score);
    this.el.overBest.textContent = String(state.highScore);
    this.el.newRecord.hidden = !state.isNewHighScore;
    this.el.newRecord.textContent =
      state.previousBest > 0 ? `¡Nuevo récord! +${state.score - state.previousBest}` : '¡Tu primer récord!';
    this._fillGoal();
    // El reto se ofrece al acabar una partida libre, si sigue pendiente
    const offer = this.daily && !this.daily.active && !this.daily.isDone;
    this.el.overDailyBtn.hidden = !offer;
    if (offer) this.el.overDaily.textContent = this._dailyStatus();

    const level = Math.min(Math.max(stats.highestLevel, 1), MAX_LEVEL);
    const piece = getPiece(level);
    this.el.highest.textContent = `${piece.name} (${level})`;
    this.el.highest.style.color = piece.color;
    this.el.maxCombo.textContent = state.maxCombo > 1 ? `x${state.maxCombo}` : '—';
    this.el.time.textContent = formatTime(stats.time);
  }

  /**
   * Meta para la revancha: lo que faltó para el récord si estuvo cerca; si no,
   * la siguiente esencia por crear (una meta lejana no anima a repetir).
   */
  _fillGoal() {
    const { state } = this;
    const { goal } = this.el;
    const strong = document.createElement('b');
    if (this.daily?.active) {
      this._fillDailyGoal(strong);
      return;
    }
    const missing = state.highScore - state.score;

    if (!state.isNewHighScore && missing > 0 && state.score >= state.highScore * UI.NEAR_RECORD) {
      strong.textContent = missing === 1 ? '1 punto' : `${missing} puntos`;
      goal.replaceChildren('Te faltó poco: ', strong, ' para tu récord');
      return;
    }
    const next = Math.max(state.stats.highestLevel, 1) + 1;
    if (next > MAX_LEVEL) {
      strong.textContent = `dos ${getPiece(MAX_LEVEL).name}s`;
      strong.style.color = getPiece(MAX_LEVEL).color;
      goal.replaceChildren('Próxima meta: juntar ', strong);
      return;
    }
    strong.textContent = getPiece(next).name;
    strong.style.color = getPiece(next).color;
    goal.replaceChildren('Próxima meta: crear ', strong);
  }

  /** Resultado del reto del día: cumplido, o lo que faltó. */
  _fillDailyGoal(strong) {
    const { goal } = this.el;
    const { isDone, streak, text, value, goal: target } = this.daily;
    if (isDone) {
      strong.textContent = '✓ Reto cumplido';
      goal.replaceChildren(strong, streak > 1 ? ` · Racha: ${streak} días` : ' · Vuelve mañana por otro');
      return;
    }
    strong.textContent = text;
    const missing = target.target - value;
    const left = {
      [GOAL_TYPES.SCORE]: () => ` · te faltaron ${missing} puntos`,
      [GOAL_TYPES.STONES]: () => (missing === 1 ? ' · te faltó 1' : ` · te faltaron ${missing}`),
      [GOAL_TYPES.COMBO]: () => (value > 1 ? ` · llegaste a x${value}` : ''),
      [GOAL_TYPES.LEVEL]: () => (value > 0 ? ` · llegaste a ${getPiece(value).name}` : ''),
    };
    goal.replaceChildren('Reto: ', strong, left[target.type]());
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
