/**
 * HUD: interfaz superpuesta al canvas, hecha con DOM (nítida a cualquier
 * resolución y accesible).
 *
 *  - Puntuación (con conteo animado) y récord.
 *  - Oleada actual + aviso al cambiar.
 *  - Botón de Sacudida con anillo de carga (grande, cómodo con el pulgar).
 *  - Botones de pausa y sonido.
 *  - Avisos breves (nuevo récord, oleada).
 *
 * La pieza siguiente se dibuja en el canvas (Renderer). Los estilos están en
 * css/styles.css (clases .hud-*).
 */

import { COLLECTION, EVENTS, SHAKE } from '../config/constants.js';
import { GOAL_TYPES } from '../config/daily.js';
import { getPiece } from '../config/pieces.js';
import { TUTORIAL_STEPS } from '../systems/Tutorial.js';
import { clamp01 } from '../utils/math.js';

/** Velocidad del conteo animado de la puntuación (fracción por segundo). */
const SCORE_COUNT_RATE = 10;
const TOAST_TIME = 2.2;

const WAVE_HINTS = Object.freeze({
  1: 'Calma en el caldero',
  2: 'Rompe las piedras con fusiones que las toquen',
  3: 'Aparecen piedras reforzadas',
  4: 'Las piedras caen sin tregua',
});

/** Texto de cada paso del tutorial (los demás pasos no muestran nada). */
const TUTORIAL_HINTS = Object.freeze({
  [TUTORIAL_STEPS.AIM]: `
    <span class="only-touch"><strong>Arrastra</strong> y levanta el dedo para soltar</span>
    <span class="only-keys"><strong>Mueve</strong> el ratón y haz clic para soltar</span>`,
  [TUTORIAL_STEPS.MERGE]: '<span><strong>Junta dos iguales</strong> para crear una mayor</span>',
  [TUTORIAL_STEPS.SHAKE]: '<span><strong>¡Pulsa SACUDIR!</strong> Las parejas que junte valen el doble</span>',
});

const ICONS = Object.freeze({
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  soundOn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  soundOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  shake: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13a7 7 0 0 0 14 0z"/><path d="M3 8l2 2M21 8l-2 2M8 4l1 3M16 4l-1 3M12 3v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
});

export class HUD {
  /**
   * @param {object} deps
   * @param {HTMLElement} deps.root Contenedor donde se monta el HUD.
   * @param {import('../core/EventBus.js').EventBus} deps.bus
   * @param {import('../core/GameState.js').GameState} deps.state
   * @param {{ shake?: Function, pause?: Function, toggleMute?: Function }} deps.handlers
   * @param {import('../systems/DailyChallenge.js').DailyChallenge} [deps.daily]
   * @param {boolean} [deps.muted]
   */
  constructor({ root, bus, state, handlers, daily = null, muted = false }) {
    this.root = root;
    this.bus = bus;
    this.state = state;
    this.daily = daily;
    this.handlers = handlers;

    this._displayScore = 0;
    this._toastTimer = 0;
    this._goalText = '';

    this._build();
    this.setMuted(muted);
    this._unsubscribe = this._bindEvents();
    this.reset();
  }

  // ---------------------------------------------------------------------------
  // Construcción del DOM
  // ---------------------------------------------------------------------------

  _build() {
    this.root.classList.add('hud');
    this.root.innerHTML = `
      <div class="hud-score" aria-live="polite">
        <span class="hud-label">Puntos</span>
        <span class="hud-score-value" data-ref="score">0</span>
        <span class="hud-best">Récord <b data-ref="best">0</b></span>
      </div>
      <div class="hud-wave" data-ref="wave"></div>
      <div class="hud-goal" data-ref="goal" hidden></div>
      <div class="hud-toast" data-ref="toast" role="status"></div>
      <div class="hud-tutorial" data-ref="tutorial" role="status" hidden></div>
      <div class="hud-controls">
        <button class="hud-btn" type="button" data-ref="pause" aria-label="Pausa">${ICONS.pause}</button>
        <button class="hud-btn" type="button" data-ref="mute" aria-label="Sonido"></button>
      </div>
      <button class="hud-shake" type="button" data-ref="shake" aria-label="Sacudir el caldero">
        <span class="hud-shake-ring"></span>
        <span class="hud-shake-icon">${ICONS.shake}</span>
        <span class="hud-shake-label">Sacudir</span>
        <kbd class="hud-key">Espacio</kbd>
      </button>
    `;

    this.el = {};
    for (const node of this.root.querySelectorAll('[data-ref]')) this.el[node.dataset.ref] = node;

    // Los botones no deben robar el foco (las teclas siguen yendo al juego)
    // ni propagar el toque al canvas (no debe soltar una pieza).
    const bind = (button, handlerName) => {
      button.addEventListener('pointerdown', (e) => e.stopPropagation());
      button.addEventListener('click', (e) => {
        e.preventDefault();
        button.blur();
        this.handlers[handlerName]?.();
      });
    };
    bind(this.el.shake, 'shake');
    bind(this.el.pause, 'pause');
    bind(this.el.mute, 'toggleMute');
  }

  _bindEvents() {
    const { bus } = this;
    return [
      bus.on(EVENTS.SHAKE_CHARGE_CHANGED, () => this._renderShake()),
      bus.on(EVENTS.WAVE_CHANGED, ({ wave }) => {
        this._renderWave();
        this.toast(`Oleada ${wave.id} · ${wave.name}`, WAVE_HINTS[wave.id]);
      }),
      bus.on(EVENTS.SHAKE_USED, () =>
        this.toast(`¡Puntos x${SHAKE.BONUS_MULTIPLIER}!`, 'Fusiona ahora', 'gold big', SHAKE.BONUS_TIME)),
      bus.on(EVENTS.HIGH_SCORE, () => this.toast('¡Nuevo récord!', null, 'gold')),
      bus.on(EVENTS.GAME_START, () => this.reset()),
      bus.on(EVENTS.DAILY_COMPLETED, ({ streak }) =>
        this.toast('¡Reto cumplido!', streak > 1 ? `Racha: ${streak} días` : 'Vuelve mañana por otro', 'gold')),
      bus.on(EVENTS.ESSENCE_DISCOVERED, ({ level, discovered, total }) => {
        if (level < COLLECTION.TOAST_MIN_LEVEL) return;
        this.toast(`¡Nueva: ${getPiece(level).name}!`, `Colección ${discovered}/${total}`, 'gold');
      }),
      bus.on(EVENTS.DEVOURED, ({ by }) =>
        this.toast(`¡${by.def.name}!`, 'Sacudida recargada', 'gold')),
      bus.on(EVENTS.TUTORIAL_STEP, ({ step }) => this._renderTutorial(step)),
    ];
  }

  // ---------------------------------------------------------------------------
  // Actualización
  // ---------------------------------------------------------------------------

  /** Deja el HUD en el estado de una partida nueva. */
  reset() {
    this._displayScore = this.state.score;
    this.el.score.textContent = String(this.state.score);
    this.el.best.textContent = String(this.state.highScore);
    this._renderWave();
    this._renderShake();
    this.hideToast();
  }

  /** Animaciones por frame (conteo de puntos, temporizador de avisos). */
  update(dt) {
    const target = this.state.score;
    if (this._displayScore !== target) {
      const diff = target - this._displayScore;
      const step = Math.max(1, Math.abs(diff) * clamp01(SCORE_COUNT_RATE * dt));
      this._displayScore += Math.sign(diff) * Math.min(Math.abs(diff), step);
      this._displayScore = Math.round(this._displayScore);
      this.el.score.textContent = String(this._displayScore);
      this.el.best.textContent = String(this.state.highScore);
    }

    if (this._toastTimer > 0) {
      this._toastTimer -= dt;
      if (this._toastTimer <= 0) this.hideToast();
    }

    this._renderGoal();

    // Peligro: el marcador se tiñe mientras corre la cuenta atrás
    this.root.classList.toggle('is-danger', this.state.inDanger);
  }

  _renderWave() {
    const { wave } = this.state;
    this.el.wave.textContent = `Oleada ${wave.id}`;
    this.el.wave.title = wave.name;
  }

  /** Reto en juego, con su avance (solo toca el DOM si cambia). */
  _renderGoal() {
    let text = '';
    if (this.daily?.active) {
      const { goal, value, isDone } = this.daily;
      const counts = goal.type === GOAL_TYPES.STONES || goal.type === GOAL_TYPES.COMBO;
      if (isDone) text = '✓ Reto cumplido';
      else text = `Reto: ${this.daily.text}${counts ? ` · ${value}/${goal.target}` : ''}`;
    }
    if (text === this._goalText) return;
    this._goalText = text;
    this.el.goal.textContent = text;
    this.el.goal.hidden = text === '';
    this.el.goal.classList.toggle('is-done', Boolean(text) && this.daily.isDone);
  }

  _renderShake() {
    const charge = clamp01(this.state.shakeCharge);
    const ready = charge >= 1;
    this.el.shake.style.setProperty('--charge', String(charge));
    this.el.shake.classList.toggle('is-ready', ready);
    this.el.shake.setAttribute('aria-disabled', String(!ready));
    this.el.shake.setAttribute('aria-label', ready ? 'Sacudir el caldero' : `Sacudida cargando: ${Math.round(charge * 100)}%`);
  }

  /** Muestra la ayuda del paso y oculta la Sacudida hasta que toca aprenderla. */
  _renderTutorial(step) {
    const hint = TUTORIAL_HINTS[step];
    this.el.tutorial.hidden = !hint;
    this.el.tutorial.innerHTML = hint ?? '';
    this.el.shake.hidden = step !== TUTORIAL_STEPS.SHAKE && step !== TUTORIAL_STEPS.DONE;
    this.el.shake.classList.toggle('is-taught', step === TUTORIAL_STEPS.SHAKE);
  }

  setMuted(muted) {
    this.el.mute.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
    this.el.mute.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    this.el.mute.classList.toggle('is-off', muted);
  }

  // ---------------------------------------------------------------------------
  // Avisos
  // ---------------------------------------------------------------------------

  /**
   * Muestra un aviso breve en el centro superior.
   * @param {string} title
   * @param {string|null} [subtitle]
   * @param {string} [variant] Clases de estilo extra (p. ej. 'gold').
   * @param {number} [time] Segundos visible.
   */
  toast(title, subtitle = null, variant = '', time = TOAST_TIME) {
    const t = this.el.toast;
    t.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = title;
    t.append(strong);
    if (subtitle) {
      const small = document.createElement('span');
      small.textContent = subtitle;
      t.append(small);
    }
    t.className = `hud-toast is-visible ${variant}`.trim();
    this._toastTimer = time;
  }

  hideToast() {
    this.el.toast.className = 'hud-toast';
    this._toastTimer = 0;
  }

  setVisible(visible) {
    this.root.classList.toggle('is-hidden', !visible);
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
    this.root.innerHTML = '';
  }
}
