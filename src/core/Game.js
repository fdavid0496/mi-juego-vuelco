/**
 * Game: orquestador. Crea y conecta todos los módulos y gestiona el flujo
 * de fases (jugando ⇄ pausa → fin / menú → ...). Arranca directamente jugando,
 * salvo que haya una partida guardada que retomar, o que un jugador que ya sabe
 * jugar tenga pendiente el reto del día.
 *
 * Es el único sitio que cambia la fase del juego y que conoce a todos los
 * sistemas; el resto se comunica por el EventBus.
 */

import { EVENTS, KEYS, UI } from '../config/constants.js';
import { EventBus } from './EventBus.js';
import { GameState, PHASES } from './GameState.js';
import { GameLoop } from './GameLoop.js';
import { World } from '../physics/World.js';
import { Spawner } from '../systems/Spawner.js';
import { MergeSystem } from '../systems/MergeSystem.js';
import { ScoreSystem } from '../systems/ScoreSystem.js';
import { ShakeSystem } from '../systems/ShakeSystem.js';
import { WaveSystem } from '../systems/WaveSystem.js';
import { DangerLine } from '../systems/DangerLine.js';
import { Tutorial, TUTORIAL_STEPS } from '../systems/Tutorial.js';
import { PairHint } from '../systems/PairHint.js';
import { DailyChallenge } from '../systems/DailyChallenge.js';
import { Collection } from '../systems/Collection.js';
import { MatchSave } from '../systems/MatchSave.js';
import { Random, rng } from '../utils/random.js';
import { InputManager } from '../input/InputManager.js';
import { Renderer } from '../render/Renderer.js';
import { AudioManager } from '../audio/AudioManager.js';
import { Haptics } from '../ui/Haptics.js';
import { HUD } from '../ui/HUD.js';
import { Screens, SCREENS } from '../ui/Screens.js';

export class Game {
  /**
   * @param {object} dom
   * @param {HTMLCanvasElement} dom.canvas
   * @param {HTMLElement} dom.hudRoot
   * @param {HTMLElement} dom.screensRoot
   * @param {() => void} [dom.onFatal] El juego se ha detenido por errores continuos.
   */
  constructor({ canvas, hudRoot, screensRoot, onFatal = () => {} }) {
    this.canvas = canvas;
    this.onFatal = onFatal;
    this._isRestored = false; // La partida actual viene del almacenamiento
    this._gameOverTimer = -1;
    this._gameOverData = null;
    this._askingRestart = false; // Pausa abierta con la tecla R, a la espera de confirmar
    this._listeners = [];

    // ---- Núcleo y simulación ----
    this.bus = new EventBus();
    this.state = new GameState();
    this.world = new World().buildBowl();

    const { bus, state, world } = this;
    this.spawner = new Spawner({ world, state, bus });
    this.merger = new MergeSystem({ world, state, bus });
    this.shaker = new ShakeSystem({ world, state, bus });
    this.waves = new WaveSystem({ state, bus });
    this.danger = new DangerLine({ state, bus });
    this.score = new ScoreSystem({ state, bus });
    this.tutorial = new Tutorial({ state, bus, spawner: this.spawner });
    this.pairHint = new PairHint({ state, bus, tutorial: this.tutorial });
    this.daily = new DailyChallenge({ state, bus });
    this.collection = new Collection({ bus });
    this.matchSave = new MatchSave({
      state, world, bus, spawner: this.spawner, shaker: this.shaker, daily: this.daily,
    });

    // ---- Presentación ----
    this.renderer = new Renderer({
      canvas, bus, state, world, danger: this.danger, tutorial: this.tutorial, pairHint: this.pairHint,
    });
    this.audio = new AudioManager({ bus });
    this.haptics = new Haptics({ bus, isMuted: () => this.audio.muted });
    this.hud = new HUD({
      root: hudRoot,
      bus,
      state,
      daily: this.daily,
      muted: this.audio.muted,
      handlers: {
        shake: () => {
          this.audio.unlock();
          this.shake();
        },
        pause: () => this.togglePause(),
        toggleMute: () => this.toggleMute(),
      },
    });
    this.screens = new Screens({
      root: screensRoot,
      state,
      daily: this.daily,
      collection: this.collection,
      handlers: {
        play: () => this._fromUI(() => this.newGame({ daily: false })),
        daily: () => this._fromUI(() => this.newGame({ daily: true })),
        collection: () => this._fromUI(() => this.screens.show(SCREENS.COLLECTION)),
        restart: () => this._fromUI(() => this.newGame()),
        resume: () => this._fromUI(() => this.resume()),
        menu: () => this._fromUI(() => this.toMenu()),
      },
    });

    // ---- Entrada ----
    this.input = new InputManager({
      target: canvas,
      toWorldX: (clientX) => this.renderer.toWorldX(clientX),
      handlers: {
        anyPress: () => this.audio.unlock(),
        aim: (x) => {
          if (!this.state.isPlaying) return;
          this.tutorial.notifyAim();
          this.spawner.setAim(x);
        },
        moveAim: (dx) => {
          this.tutorial.notifyAim();
          this.spawner.moveAim(dx);
        },
        drop: () => this.drop(),
        shake: () => this.shake(),
        pause: () => this.togglePause(),
      },
    });

    // ---- Bucle ----
    this.loop = new GameLoop({
      fixedUpdate: (step) => this._fixedUpdate(step),
      update: (dt) => this._update(dt),
      render: (alpha) => this.renderer.render(alpha),
      onError: (error, streak) => this._onFrameError(error, streak),
    });

    this._bindEvents();
  }

  // ---------------------------------------------------------------------------
  // Ciclo de vida
  // ---------------------------------------------------------------------------

  /**
   * Retoma la partida guardada, en pausa. Si no hay, arranca directamente en
   * una nueva: nada avanza en contra hasta soltar la primera pieza. Si queda
   * reto del día por cumplir (y ya se sabe jugar), abre el menú para ofrecerlo.
   */
  start() {
    if (!this._restoreMatch()) {
      if (this.tutorial.step === TUTORIAL_STEPS.DONE && !this.daily.isDone) {
        this._resetMatch();
        this.toMenu();
      } else {
        this.newGame({ daily: false });
      }
    }
    this.loop.start();
    return this;
  }

  destroy() {
    this.loop.stop();
    for (const [target, type, fn] of this._listeners) target.removeEventListener(type, fn);
    this._listeners = [];
    this.input.destroy();
    this.hud.destroy();
    this.screens.destroy();
    this.renderer.destroy();
    this.audio.destroy();
    this.haptics.destroy();
    this.merger.destroy();
    this.shaker.destroy();
    this.waves.destroy();
    this.score.destroy();
    this.tutorial.destroy();
    this.pairHint.destroy();
    this.daily.destroy();
    this.collection.destroy();
    this.matchSave.destroy();
    this.bus.clear();
  }

  _bindEvents() {
    this.bus.on(EVENTS.GAME_OVER, (e) => this._onGameOver(e));

    this._listen(window, 'resize', () => this.renderer.resize());
    this._listen(window, 'orientationchange', () => this.renderer.resize());
    this._listen(window, 'keydown', (e) => this._onKey(e));
    this._listen(document, 'visibilitychange', () => this._onVisibility());
    // Evita el menú contextual (pulsación larga en móvil) sobre el juego
    this._listen(this.canvas, 'contextmenu', (e) => e.preventDefault());
  }

  _listen(target, type, fn) {
    target.addEventListener(type, fn);
    this._listeners.push([target, type, fn]);
  }

  // ---------------------------------------------------------------------------
  // Flujo de fases
  // ---------------------------------------------------------------------------

  /** Deja la partida limpia (sin cambiar de fase). */
  _resetMatch() {
    this.state.clearEntities();
    this.world.clear();
    this.state.reset();
    this.waves.start();
    this.danger.start();
    this.spawner.start();
    this.spawner.fillBowl();
    this._gameOverTimer = -1;
    this._gameOverData = null;
  }

  /**
   * @param {{ daily?: boolean }} [options] Partida del reto o libre; por
   *   defecto, la misma modalidad que la anterior.
   */
  newGame({ daily = this.daily.active } = {}) {
    this.daily.setActive(daily);
    this._setRandom(daily);
    this._resetMatch();
    this._isRestored = false;
    this._enterMatch({ restored: false });
  }

  /**
   * Retoma la partida guardada, en pausa para que el jugador se sitúe.
   * @returns {boolean} false si no había o estaba dañada.
   */
  _restoreMatch() {
    const saved = this.matchSave.load();
    if (!saved) return false;
    try {
      const isDaily = Boolean(saved.daily);
      this.daily.setActive(isDaily, saved.daily?.day);
      this._setRandom(isDaily);
      this._resetMatch();
      this.matchSave.apply(saved);
    } catch (error) {
      console.error(error);
      this.matchSave.clear();
      this.daily.setActive(false);
      return false;
    }
    this._isRestored = true;
    this._enterMatch({ restored: true });
    this.pause({ restored: true });
    return true;
  }

  _setRandom(daily) {
    // En el reto, el azar sale de la semilla del día: igual para todos
    this.spawner.rng = daily ? new Random(this.daily.seed) : rng;
    this.shaker.rng = daily ? new Random(this.daily.seed + 1) : rng;
  }

  _enterMatch({ restored }) {
    this._setPhase(PHASES.PLAYING);
    this.screens.hide();
    this.hud.setVisible(true);
    this.bus.emit(EVENTS.GAME_START, { restored });
  }

  /** Vuelve al menú: abandona la partida en curso. */
  toMenu() {
    this.matchSave.clear();
    this._setPhase(PHASES.MENU);
    this._gameOverTimer = -1;
    this.hud.setVisible(false);
    this.screens.show(SCREENS.MENU);
  }

  /**
   * @param {object} [options]
   * @param {boolean} [options.askRestart] Pregunta si se quiere reiniciar.
   * @param {boolean} [options.restored] Se acaba de retomar una partida guardada.
   */
  pause({ askRestart = false, restored = false } = {}) {
    if (!this.state.isPlaying) return;
    this._askingRestart = askRestart;
    this.spawner.cancelBuffered();
    this._setPhase(PHASES.PAUSED);
    this.screens.show(SCREENS.PAUSE, { askRestart, restored });
    this.bus.emit(EVENTS.GAME_PAUSE, {});
  }

  resume() {
    if (!this.state.isPaused) return;
    this._setPhase(PHASES.PLAYING);
    this.screens.hide();
    this.audio.resume();
    this.bus.emit(EVENTS.GAME_RESUME, {});
  }

  togglePause() {
    if (this.state.isPlaying) this.pause();
    else if (this.state.isPaused) this.resume();
  }

  /** Única vía para cambiar de fase: mantiene el bucle sincronizado. */
  _setPhase(phase) {
    this.state.setPhase(phase);
    this.loop.setSimulating(this.state.isPlaying);
  }

  _onGameOver(e) {
    if (this.state.isGameOver) return;
    this._setPhase(PHASES.GAME_OVER);
    this.hud.setVisible(false);
    this._gameOverData = e;
    this._gameOverTimer = UI.GAME_OVER_DELAY;
  }

  // ---------------------------------------------------------------------------
  // Acciones del jugador
  // ---------------------------------------------------------------------------

  drop() {
    if (this.state.isPlaying) this.spawner.requestDrop();
  }

  shake() {
    if (this.state.isPlaying) this.shaker.shake();
  }

  toggleMute() {
    this.hud.setMuted(this.audio.toggleMuted());
  }

  /** Acción desde un botón de pantalla: desbloquea audio y suena el clic. */
  _fromUI(action) {
    this.audio.unlock();
    this.audio.playClick();
    action();
  }

  _onKey(e) {
    if (e.repeat) return;
    if (KEYS.MUTE.includes(e.code)) this.toggleMute();
    else if (KEYS.RESTART.includes(e.code)) this._onRestartKey();
  }

  /** R pide confirmación (otra R o el botón) si ya hay partida que perder. */
  _onRestartKey() {
    if (this.state.isPlaying) {
      if (this.state.turn > 0) this.pause({ askRestart: true });
    } else if (this.state.isPaused && this._askingRestart) {
      this.newGame();
    }
  }

  _onVisibility() {
    if (document.visibilityState === 'hidden') {
      if (UI.AUTO_PAUSE_ON_HIDE) this.pause();
      this.audio.suspend();
      return;
    }
    // En segundo plano el dispositivo pudo borrar los dibujos guardados
    this.renderer.invalidate();
    if (!this.state.isPlaying || !UI.AUTO_PAUSE_ON_HIDE) this.audio.resume();
  }

  // ---------------------------------------------------------------------------
  // Bucle
  // ---------------------------------------------------------------------------

  /** Un error suelto se tolera; si se repite sin parar, se detiene el juego y se avisa. */
  _onFrameError(error, streak) {
    if (streak === 1) console.error(error);
    if (streak < UI.MAX_FRAME_ERRORS) return;
    this.loop.stop();
    // Si la partida retomada es la que falla, al recargar volvería a fallar
    if (this._isRestored) this.matchSave.clear();
    this.onFatal();
  }

  _fixedUpdate(step) {
    const { state } = this;
    this.world.step(step);
    for (const entity of state.entities) entity.update(step);
    this.merger.update(step);
    this.spawner.update(step);
    this.shaker.update(step);
    this.danger.update(step);
    this.tutorial.update(step);
    this.pairHint.update(step);
    if (state.turn > 0) state.stats.time += step; // El reloj empieza con la primera pieza
    // Si este paso terminó la partida, no se simulan más en este frame
    this.loop.setSimulating(state.isPlaying);
  }

  _update(dt) {
    const { state } = this;
    this.loop.setSimulating(state.isPlaying);
    if (state.isPlaying) this.input.update(dt);

    if (this._gameOverTimer > 0) {
      this._gameOverTimer -= dt;
      if (this._gameOverTimer <= 0 && state.isGameOver) {
        this.screens.show(SCREENS.GAME_OVER, this._gameOverData ?? {});
      }
    }

    this.audio.update(dt, state.isPlaying ? this.danger.progress : 0);
    this.renderer.update(dt);
    this.hud.update(dt);
  }
}
