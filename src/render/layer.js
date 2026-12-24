/**
 * Lienzos fuera de pantalla donde se guardan dibujos ya hechos (fondo, esencias).
 *
 * El dispositivo puede borrar su contenido en cualquier momento (fallo gráfico,
 * falta de memoria, app en segundo plano). El navegador avisa con
 * `contextrestored` cuando se puede volver a dibujar, pero los devuelve VACÍOS:
 * quien los usa debe rehacerlos.
 */

/**
 * @param {number} width
 * @param {number} height
 * @param {(() => void)|null} [onRestored] Aviso de que hay que rehacer el dibujo.
 */
export function createLayer(width, height, onRestored = null) {
  let layer;
  if (typeof OffscreenCanvas !== 'undefined') {
    layer = new OffscreenCanvas(width, height);
  } else {
    layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
  }
  if (onRestored) layer.addEventListener('contextrestored', onRestored);
  return layer;
}

/** Libera la memoria gráfica de un lienzo que ya no se usará. */
export function releaseLayer(layer, onRestored = null) {
  if (!layer) return;
  if (onRestored) layer.removeEventListener('contextrestored', onRestored);
  layer.width = 0;
  layer.height = 0;
}
