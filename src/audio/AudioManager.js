/**
 * AudioManager: efectos de sonido sintetizados con Web Audio (sin archivos).
 *
 *  - El AudioContext se crea/desbloquea en la primera interacción del
 *    usuario (los navegadores bloquean el audio antes).
 *  - Silencio persistente (se recuerda entre visitas).
 *  - Escucha los eventos del juego y suena por su cuenta.
 *
 * Los tonos de fusión siguen una escala pentatónica: suben con el nivel y con
 * el combo, así las cadenas "suenan" como una melodía ascendente.
 */

import { AUDIO, EVENTS } from '../config/constants.js';
import { storage } from '../utils/storage.js';
import { clamp } from '../utils/math.js';

/** Escala pentatónica mayor (semitonos sobre la nota base). */
const PENTATONIC = [0, 2, 4, 7, 9];
const BASE_FREQ = 261.63; // Do4
/** Tiempo mínimo entre dos reproducciones del mismo sonido (evita saturar). */
const MIN_GAP = 0.03;
/** Intervalo de los pitidos de peligro: de lento a rápido según el progreso. */
const DANGER_BEEP_SLOW = 0.55;
const DANGER_BEEP_FAST = 0.14;

/** Frecuencia de la nota n-ésima de la escala pentatónica. */
function scaleFreq(step) {
  const octave = Math.floor(step / PENTATONIC.length);
  const semis = PENTATONIC[((step % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length] + octave * 12;
  return BASE_FREQ * Math.pow(2, semis / 12);
}

export class AudioManager {
  /** @param {{ bus: import('../core/EventBus.js').EventBus }} deps */
  constructor({ bus }) {
    this.bus = bus;
    this.ctx = null;
    this.master = null;
    this._noise = null;
    this._lastPlayed = new Map();
    this._dangerBeepTimer = 0;
    this.muted = storage.get(AUDIO.MUTED_KEY, false);

    this._unsubscribe = this._bindEvents();
  }

  // ---------------------------------------------------------------------------
  // Ciclo de vida
  // ---------------------------------------------------------------------------

  /** Crea o reanuda el AudioContext. Llamar desde un gesto del usuario. */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return; // Navegador sin Web Audio: el juego sigue en silencio
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : AUDIO.MASTER_VOLUME;
      this.master.connect(this.ctx.destination);
      this._noise = this._createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  get ready() {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  setMuted(muted) {
    this.muted = muted;
    storage.set(AUDIO.MUTED_KEY, muted);
    if (this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(muted ? 0 : AUDIO.MASTER_VOLUME, now, 0.02);
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Suspende el audio (pausa / pestaña oculta) y lo reanuda. */
  suspend() {
    if (this.ctx?.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  }

  /**
   * Pitidos de la cuenta atrás de la línea límite (cada vez más rápidos).
   * @param {number} dt
   * @param {number} dangerProgress 0..1 (0 = sin peligro)
   */
  update(dt, dangerProgress) {
    if (dangerProgress <= 0) {
      this._dangerBeepTimer = 0;
      return;
    }
    this._dangerBeepTimer -= dt;
    if (this._dangerBeepTimer <= 0) {
      this._dangerBeepTimer = DANGER_BEEP_SLOW + (DANGER_BEEP_FAST - DANGER_BEEP_SLOW) * dangerProgress;
      this.playDangerBeep(dangerProgress);
    }
  }

  destroy() {
    for (const off of this._unsubscribe) off();
    this._unsubscribe = [];
    this.ctx?.close();
    this.ctx = null;
  }

  _bindEvents() {
    const { bus } = this;
    return [
      bus.on(EVENTS.PIECE_DROPPED, () => this.playDrop()),
      bus.on(EVENTS.PIECE_MERGED, (e) => this.playMerge(e.level, e.combo)),
      bus.on(EVENTS.MAX_LEVEL_MERGED, () => this.playMaxMerge()),
      bus.on(EVENTS.DEVOURED, () => this.playMaxMerge()),
      bus.on(EVENTS.STONE_HIT, (e) => (e.broken ? this.playStoneBreak() : this.playStoneHit())),
      bus.on(EVENTS.SHAKE_USED, () => this.playShake()),
      bus.on(EVENTS.SHAKE_CHARGE_CHANGED, (e) => e.becameReady && this.playShakeReady()),
      bus.on(EVENTS.WAVE_CHANGED, () => this.playWave()),
      bus.on(EVENTS.HIGH_SCORE, () => this.playHighScore()),
      bus.on(EVENTS.GAME_OVER, () => this.playGameOver()),
    ];
  }

  // ---------------------------------------------------------------------------
  // Utilidades de síntesis
  // ---------------------------------------------------------------------------

  /** Comprueba que se puede sonar y aplica el límite de repetición por sonido. */
  _canPlay(name) {
    if (!this.ready || this.muted) return false;
    const now = this.ctx.currentTime;
    const last = this._lastPlayed.get(name) ?? -1;
    if (now - last < MIN_GAP) return false;
    this._lastPlayed.set(name, now);
    return true;
  }

  _createNoiseBuffer() {
    const length = this.ctx.sampleRate; // 1 s
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /**
   * Tono con envolvente (ataque rápido, caída exponencial).
   * @param {object} o
   */
  _tone({ freq, type = 'sine', start = 0, attack = 0.005, decay = 0.3, volume = 0.3, slideTo = null, detune = 0 }) {
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.value = detune;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + attack + decay);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  /** Ráfaga de ruido filtrado (golpes, crujidos, retumbos). */
  _noiseBurst({ start = 0, duration = 0.2, volume = 0.3, filter = 'lowpass', freq = 1200, q = 1, freqTo = null }) {
    const t = this.ctx.currentTime + start;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const biquad = this.ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t);
    if (freqTo) biquad.frequency.exponentialRampToValueAtTime(freqTo, t + duration);
    biquad.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(biquad).connect(gain).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + duration + 0.05);
  }

  // ---------------------------------------------------------------------------
  // Sonidos del juego
  // ---------------------------------------------------------------------------

  playDrop() {
    if (!this._canPlay('drop')) return;
    this._tone({ freq: 520, slideTo: 300, decay: 0.12, volume: 0.12, type: 'sine' });
  }

  /** Fusión: nota de campana según nivel y combo. */
  playMerge(level, combo = 1) {
    if (!this._canPlay('merge')) return;
    const step = clamp(level - 2 + (combo - 1), 0, 14);
    const freq = scaleFreq(step);
    const volume = 0.18 + Math.min(level, 10) * 0.012;
    this._tone({ freq, type: 'triangle', decay: 0.45, volume });
    this._tone({ freq: freq * 2, type: 'sine', decay: 0.3, volume: volume * 0.35, detune: 6 });
    // Las piezas grandes añaden un golpe grave
    if (level >= 6) this._tone({ freq: freq / 2, type: 'sine', decay: 0.5, volume: volume * 0.6 });
  }

  /** Espíritus fusionados: arpegio brillante + destello. */
  playMaxMerge() {
    if (!this._canPlay('maxMerge')) return;
    [0, 2, 4, 5, 7].forEach((s, i) => {
      this._tone({ freq: scaleFreq(s + 5), type: 'triangle', start: i * 0.07, decay: 0.7, volume: 0.2 });
    });
    this._noiseBurst({ duration: 0.8, volume: 0.12, filter: 'highpass', freq: 4000 });
  }

  playStoneHit() {
    if (!this._canPlay('stoneHit')) return;
    this._noiseBurst({ duration: 0.12, volume: 0.35, filter: 'bandpass', freq: 900, q: 2 });
    this._tone({ freq: 140, slideTo: 80, decay: 0.15, volume: 0.25 });
  }

  playStoneBreak() {
    if (!this._canPlay('stoneBreak')) return;
    this._noiseBurst({ duration: 0.4, volume: 0.45, filter: 'lowpass', freq: 3000, freqTo: 300 });
    this._tone({ freq: 110, slideTo: 50, decay: 0.35, volume: 0.35 });
  }

  /** Sacudida: retumbo grave del caldero. */
  playShake() {
    if (!this._canPlay('shake')) return;
    this._noiseBurst({ duration: 0.5, volume: 0.5, filter: 'lowpass', freq: 400, freqTo: 80 });
    this._tone({ freq: 70, slideTo: 40, decay: 0.45, volume: 0.45 });
    this._tone({ freq: 220, slideTo: 110, decay: 0.2, volume: 0.12, type: 'square' });
  }

  playShakeReady() {
    if (!this._canPlay('shakeReady')) return;
    this._tone({ freq: scaleFreq(7), type: 'sine', decay: 0.2, volume: 0.15 });
    this._tone({ freq: scaleFreq(9), type: 'sine', start: 0.08, decay: 0.3, volume: 0.15 });
  }

  playWave() {
    if (!this._canPlay('wave')) return;
    this._tone({ freq: 98, type: 'triangle', decay: 1.2, volume: 0.3 });
    this._tone({ freq: 147, type: 'sine', decay: 1.0, volume: 0.15, detune: -8 });
  }

  playHighScore() {
    if (!this._canPlay('highScore')) return;
    [0, 2, 4, 7].forEach((s, i) => {
      this._tone({ freq: scaleFreq(s + 5), type: 'square', start: i * 0.09, decay: 0.18, volume: 0.07 });
    });
  }

  playDangerBeep(progress) {
    if (!this._canPlay('danger')) return;
    this._tone({ freq: 660 + progress * 330, type: 'square', decay: 0.07, volume: 0.06 });
  }

  playGameOver() {
    if (!this._canPlay('gameOver')) return;
    [7, 4, 2, 0].forEach((s, i) => {
      this._tone({ freq: scaleFreq(s), type: 'triangle', start: i * 0.16, decay: 0.4, volume: 0.22 });
    });
    this._noiseBurst({ start: 0.6, duration: 0.6, volume: 0.15, filter: 'lowpass', freq: 600, freqTo: 100 });
  }

  /** Clic de interfaz. */
  playClick() {
    if (!this._canPlay('click')) return;
    this._tone({ freq: 880, decay: 0.05, volume: 0.08, type: 'triangle' });
  }
}
