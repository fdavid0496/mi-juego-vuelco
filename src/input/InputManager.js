/**
 * InputManager: traduce ratón, táctil y teclado a acciones del juego.
 *
 * No conoce las reglas: solo llama a los manejadores que se le pasan.
 *
 * Esquema de control:
 *  - Ratón: mover = apuntar, clic = soltar.
 *  - Táctil: arrastrar = apuntar, levantar el dedo = soltar (cómodo con una mano).
 *  - Teclado: ←/→ (o A/D) apuntar, ↓/S/Enter soltar, Espacio sacudir,
 *    Esc/P pausa.
 *
 * Las coordenadas de pantalla se convierten a X lógica con `toWorldX`
 * (lo proporciona la cámara/render).
 */

import { KEYS, INPUT } from '../config/constants.js';

/**
 * @typedef {object} InputHandlers
 * @property {(x:number) => void} [aim]       Apuntar a una X lógica.
 * @property {(dx:number) => void} [moveAim] Desplazar el apuntado.
 * @property {() => void} [drop]
 * @property {() => void} [shake]
 * @property {() => void} [pause]
 * @property {() => void} [anyPress]        Cualquier pulsación (p. ej. desbloquear audio).
 */

/** Teclas con las que el navegador pulsa el botón enfocado. */
const BUTTON_KEYS = ['Enter', 'NumpadEnter', 'Space'];

const actionOf = (code) => {
  for (const [action, codes] of Object.entries(KEYS)) {
    if (codes.includes(code)) return action;
  }
  return null;
};

export class InputManager {
  /**
   * @param {object} options
   * @param {HTMLElement} options.target      Elemento que recibe el puntero (el canvas).
   * @param {(clientX:number) => number} options.toWorldX
   * @param {InputHandlers} options.handlers
   * @param {Window} [options.keyTarget]
   */
  constructor({ target, toWorldX, handlers, keyTarget = window }) {
    this.target = target;
    this.toWorldX = toWorldX;
    this.handlers = handlers;
    this.keyTarget = keyTarget;
    this.enabled = true;

    this._held = new Set();      // Acciones de teclado mantenidas
    this._pointerId = null;      // Puntero activo (solo uno a la vez)

    // Referencias fijas para poder quitar los listeners en destroy().
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerCancel = this._onPointerCancel.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);

    target.addEventListener('pointerdown', this._onPointerDown);
    target.addEventListener('pointermove', this._onPointerMove);
    target.addEventListener('pointerup', this._onPointerUp);
    target.addEventListener('pointercancel', this._onPointerCancel);
    target.addEventListener('contextmenu', preventDefault);
    keyTarget.addEventListener('keydown', this._onKeyDown);
    keyTarget.addEventListener('keyup', this._onKeyUp);
    keyTarget.addEventListener('blur', this._onBlur);
  }

  /** Aplica las acciones continuas (teclas mantenidas). Llamar cada frame. */
  update(dt) {
    if (!this.enabled) return;
    let dir = 0;
    if (this._held.has('MOVE_LEFT')) dir -= 1;
    if (this._held.has('MOVE_RIGHT')) dir += 1;
    if (dir !== 0) this._call('moveAim', dir * INPUT.KEY_AIM_SPEED * dt);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this._reset();
  }

  // ---------------------------------------------------------------------------
  // Puntero (ratón y táctil unificados con Pointer Events)
  // ---------------------------------------------------------------------------

  _onPointerDown(e) {
    this._call('anyPress');
    if (!this.enabled || this._pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this._pointerId = e.pointerId;
    this._capture(e.pointerId, true);
    this._call('aim', this.toWorldX(e.clientX));
  }

  /** Captura/libera el puntero para seguir recibiendo eventos fuera del canvas. */
  _capture(pointerId, capture) {
    try {
      if (capture) this.target.setPointerCapture?.(pointerId);
      else this.target.releasePointerCapture?.(pointerId);
    } catch {
      // El puntero ya no existe (p. ej. eventos sintéticos): no es un error.
    }
  }

  _onPointerMove(e) {
    if (!this.enabled) return;
    // El ratón apunta aunque no esté pulsado; el dedo solo mientras toca.
    const isActive = e.pointerId === this._pointerId;
    if (isActive || (e.pointerType === 'mouse' && this._pointerId === null)) {
      this._call('aim', this.toWorldX(e.clientX));
    }
  }

  _onPointerUp(e) {
    if (e.pointerId !== this._pointerId) return;
    this._capture(e.pointerId, false);
    this._pointerId = null;
    if (!this.enabled) return;
    this._call('aim', this.toWorldX(e.clientX));
    this._call('drop');
  }

  _onPointerCancel(e) {
    if (e.pointerId === this._pointerId) this._pointerId = null;
  }

  // ---------------------------------------------------------------------------
  // Teclado
  // ---------------------------------------------------------------------------

  _onKeyDown(e) {
    const action = actionOf(e.code);
    // Ya atendida (p. ej. por una pantalla): no debe además soltar o sacudir
    if (!action || e.defaultPrevented) return;
    // Con un botón enfocado, Enter y Espacio son para pulsarlo
    if (BUTTON_KEYS.includes(e.code) && e.target?.closest?.('button')) return;
    e.preventDefault(); // Evita el scroll con Espacio / flechas
    this._call('anyPress');

    // La pausa funciona siempre (también para reanudar).
    if (action === 'PAUSE') {
      if (!e.repeat) this._call('pause');
      return;
    }
    if (!this.enabled) return;

    if (action === 'MOVE_LEFT' || action === 'MOVE_RIGHT') {
      this._held.add(action);
    } else if (!e.repeat) {
      if (action === 'DROP') this._call('drop');
      else if (action === 'SHAKE') this._call('shake');
    }
  }

  _onKeyUp(e) {
    const action = actionOf(e.code);
    if (action) this._held.delete(action);
  }

  /** Al perder el foco se sueltan todas las teclas (evita teclas "pegadas"). */
  _onBlur() {
    this._reset();
  }

  _reset() {
    this._held.clear();
    this._pointerId = null;
  }

  _call(name, ...args) {
    const fn = this.handlers[name];
    if (typeof fn === 'function') fn(...args);
  }

  /** Quita todos los listeners. */
  destroy() {
    const t = this.target;
    t.removeEventListener('pointerdown', this._onPointerDown);
    t.removeEventListener('pointermove', this._onPointerMove);
    t.removeEventListener('pointerup', this._onPointerUp);
    t.removeEventListener('pointercancel', this._onPointerCancel);
    t.removeEventListener('contextmenu', preventDefault);
    this.keyTarget.removeEventListener('keydown', this._onKeyDown);
    this.keyTarget.removeEventListener('keyup', this._onKeyUp);
    this.keyTarget.removeEventListener('blur', this._onBlur);
    this._reset();
  }
}

function preventDefault(e) {
  e.preventDefault();
}
