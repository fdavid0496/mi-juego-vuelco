/**
 * Punto de entrada: localiza el DOM, arranca el juego y gestiona errores
 * fatales con un mensaje amable en lugar de una pantalla en negro.
 */

import { Game } from './core/Game.js';
import { DEBUG } from './config/constants.js';

const DOM_IDS = Object.freeze({
  canvas: 'game-canvas',
  hud: 'hud',
  screens: 'screens',
  error: 'fatal-error',
});

/** Muestra un error irrecuperable dentro de la página, con un botón para recargar si sirve de algo. */
function showFatalError(message, { canReload = true } = {}) {
  let box = document.getElementById(DOM_IDS.error);
  if (!box) {
    box = document.createElement('div');
    box.id = DOM_IDS.error;
    document.body.append(box);
  }
  box.hidden = false;
  box.setAttribute('role', 'alert');
  box.textContent = message;
  if (!canReload) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'screen-btn is-primary';
  button.textContent = 'Recargar';
  button.addEventListener('click', () => location.reload());
  box.append(button);
}

function getElement(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id} en index.html`);
  return el;
}

function supportsGame() {
  const canvas = document.createElement('canvas');
  return Boolean(canvas.getContext && canvas.getContext('2d'));
}

function boot() {
  if (!supportsGame()) {
    showFatalError('Tu navegador no puede ejecutar este juego. Prueba con una versión reciente de Chrome, Firefox, Safari o Edge.', { canReload: false });
    return;
  }

  try {
    const game = new Game({
      canvas: getElement(DOM_IDS.canvas),
      hudRoot: getElement(DOM_IDS.hud),
      screensRoot: getElement(DOM_IDS.screens),
      onFatal: () => showFatalError('El juego ha tenido un problema. Recarga para continuar.'),
    }).start();

    document.documentElement.classList.add('is-ready');
    if (DEBUG) window.game = game;
  } catch (error) {
    console.error(error);
    showFatalError('No se pudo iniciar el juego. Recarga para intentarlo de nuevo.');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
