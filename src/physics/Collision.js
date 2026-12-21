/**
 * Detección y resolución de colisiones.
 *
 * Formas soportadas:
 *  - Círculo (Body) vs círculo (Body)
 *  - Círculo (Body) vs segmento estático (paredes / fondo del caldero)
 *
 * Un "manifold" describe un contacto:
 *  { a, b, nx, ny, penetration, cx, cy, ... }
 *  - a: Body o segmento (puede ser estático), b: Body
 *  - (nx, ny): normal unitaria que apunta de A hacia B
 *  - penetration: > 0 se solapan, < 0 hay un hueco (contacto especulativo)
 *  - (cx, cy): punto de contacto aproximado
 *
 * Resolución por impulsos secuenciales con impulsos acumulados (clamp del
 * total, no de cada iteración) y contactos especulativos: converge mucho mejor
 * en pilas altas y evita temblores.
 *
 * Los cuerpos dormidos se tratan como estáticos en un contacto, salvo que el
 * impacto sea lo bastante fuerte como para despertarlos.
 */

import { PHYSICS } from '../config/constants.js';
import { clamp } from '../utils/math.js';

let segmentCount = 0;

/**
 * Crea un segmento estático (pared).
 * @returns {{x1:number,y1:number,x2:number,y2:number,restitution:number,friction:number,isSegment:true}}
 */
export function createSegment(x1, y1, x2, y2, {
  restitution = PHYSICS.WALL_RESTITUTION,
  friction = PHYSICS.FRICTION,
} = {}) {
  // Ids negativos para no chocar con los de Body (usados en la caché de contactos).
  return { id: -(++segmentCount), x1, y1, x2, y2, restitution, friction, isSegment: true };
}

/** Clave única y estable de un par de participantes (para warm starting). */
export function contactKey(m) {
  return (m.a.id + 100000) * 1000000 + m.b.id;
}

function makeManifold(a, b, nx, ny, penetration, cx, cy) {
  return { a, b, nx, ny, penetration, cx, cy, prepared: false, jn: 0, jt: 0, target: 0 };
}

// ---------------------------------------------------------------------------
// Detección
// ---------------------------------------------------------------------------

/**
 * Contacto círculo-círculo, o null si están más lejos que `margin`.
 * @param {number} [margin] Distancia de anticipación (contacto especulativo).
 */
export function collideCircles(a, b, margin = 0) {
  const dx = b.position.x - a.position.x;
  const dy = b.position.y - a.position.y;
  const radii = a.radius + b.radius;
  const reach = radii + margin;
  const distSq = dx * dx + dy * dy;
  if (distSq >= reach * reach) return null;

  const dist = Math.sqrt(distSq);
  // Centros coincidentes: normal arbitraria hacia arriba para separarlos.
  const nx = dist > 0 ? dx / dist : 0;
  const ny = dist > 0 ? dy / dist : -1;

  return makeManifold(
    a, b, nx, ny, radii - dist,
    a.position.x + nx * a.radius,
    a.position.y + ny * a.radius,
  );
}

/** Contacto segmento-círculo (A = segmento, B = círculo), o null. */
export function collideSegmentCircle(segment, body, margin = 0) {
  const { x1, y1, x2, y2 } = segment;
  const px = body.position.x;
  const py = body.position.y;

  const abx = x2 - x1;
  const aby = y2 - y1;
  const lenSq = abx * abx + aby * aby;
  const t = lenSq > 0 ? clamp(((px - x1) * abx + (py - y1) * aby) / lenSq, 0, 1) : 0;

  const qx = x1 + abx * t; // Punto más cercano del segmento
  const qy = y1 + aby * t;
  const dx = px - qx;
  const dy = py - qy;
  const distSq = dx * dx + dy * dy;
  const reach = body.radius + margin;
  if (distSq >= reach * reach) return null;

  const dist = Math.sqrt(distSq);
  let nx;
  let ny;
  if (dist > 0) {
    nx = dx / dist;
    ny = dy / dist;
  } else {
    // Centro justo sobre la línea: usar la normal del segmento.
    const len = Math.sqrt(lenSq) || 1;
    nx = -aby / len;
    ny = abx / len;
  }

  return makeManifold(segment, body, nx, ny, body.radius - dist, qx, qy);
}

// ---------------------------------------------------------------------------
// Resolución
// ---------------------------------------------------------------------------

function invMassOf(obj) {
  return obj.isSegment || obj.sleeping ? 0 : obj.invMass;
}

function invInertiaOf(obj) {
  return obj.isSegment || obj.sleeping ? 0 : obj.invInertia;
}

/** Velocidad relativa (B respecto de A) en el punto de contacto. */
function relativeVelocity(m) {
  const { a, b } = m;
  // v + ω × r  (en 2D: ω × r = (-ω·ry, ω·rx))
  let vax = 0;
  let vay = 0;
  if (!a.isSegment) {
    vax = a.velocity.x - a.angularVelocity * m.ray;
    vay = a.velocity.y + a.angularVelocity * m.rax;
  }
  const vbx = b.velocity.x - b.angularVelocity * m.rby;
  const vby = b.velocity.y + b.angularVelocity * m.rbx;
  return [vbx - vax, vby - vay];
}

function applyPair(m, ix, iy) {
  const { a, b } = m;
  const invMa = invMassOf(a);
  if (invMa > 0) {
    a.velocity.x -= ix * invMa;
    a.velocity.y -= iy * invMa;
    a.angularVelocity -= (m.rax * iy - m.ray * ix) * invInertiaOf(a);
  }
  const invMb = invMassOf(b);
  if (invMb > 0) {
    b.velocity.x += ix * invMb;
    b.velocity.y += iy * invMb;
    b.angularVelocity += (m.rbx * iy - m.rby * ix) * invInertiaOf(b);
  }
}

/**
 * Prepara un contacto antes de iterar: brazos de palanca, despertar por
 * impacto y velocidad objetivo (rebote o hueco especulativo).
 */
export function prepareContact(m, dt = PHYSICS.FIXED_DT) {
  const { a, b } = m;
  m.rax = a.isSegment ? 0 : m.cx - a.position.x;
  m.ray = a.isSegment ? 0 : m.cy - a.position.y;
  m.rbx = m.cx - b.position.x;
  m.rby = m.cy - b.position.y;

  const [rvx, rvy] = relativeVelocity(m);
  const vn = rvx * m.nx + rvy * m.ny;

  // Un impacto fuerte de un cuerpo despierto despierta al dormido.
  if (-vn >= PHYSICS.WAKE_VELOCITY) {
    const aAwake = !a.isSegment && !a.sleeping;
    if (b.sleeping && aAwake) b.wake();
    if (!a.isSegment && a.sleeping && !b.sleeping) a.wake();
  }

  // Un impacto (no un apoyo) genera un impulso puntual enorme que no debe
  // reaplicarse en el paso siguiente.
  m.impact = -vn >= PHYSICS.BOUNCE_THRESHOLD;

  if (m.penetration < 0) {
    // Aún no se tocan: se permite acercarse justo hasta cerrar el hueco.
    m.target = m.penetration / dt; // negativo
  } else {
    const e = -vn < PHYSICS.BOUNCE_THRESHOLD ? 0 : Math.min(a.restitution, b.restitution);
    m.target = -e * vn; // velocidad de separación deseada tras el choque
  }

  m.jn = 0;
  m.jt = 0;
  m.prepared = true;
}

/**
 * Warm starting: reaplica los impulsos del mismo contacto en el paso anterior.
 * Debe llamarse DESPUÉS de preparar todos los contactos del paso (si no, el
 * empujón de uno falsearía la velocidad de impacto medida en los demás).
 * @param {{jn:number, jt:number}|undefined} warm
 */
export function warmStart(m, warm) {
  if (!warm || m.impact) return;
  m.jn = warm.jn * WARM_START_FACTOR;
  m.jt = warm.jt * WARM_START_FACTOR;
  // Tangente = (-ny, nx)
  applyPair(m, m.nx * m.jn - m.ny * m.jt, m.ny * m.jn + m.nx * m.jt);
}

/**
 * Fracción del impulso del paso anterior que se reaplica (algo < 1 por
 * estabilidad). El warm starting hace que las pilas converjan en pocas
 * iteraciones aunque haya grandes diferencias de masa entre piezas.
 */
const WARM_START_FACTOR = 0.9;

/**
 * Una iteración de resolución de velocidades: impulso normal (sin
 * penetrar / rebote) y tangencial (fricción de Coulomb, que hace rodar).
 */
export function resolveVelocity(m, dt) {
  if (!m.prepared) prepareContact(m, dt);
  const { a, b, nx, ny } = m;

  const invMassSum = invMassOf(a) + invMassOf(b);
  if (invMassSum === 0) return;

  // --- Normal ---
  let [rvx, rvy] = relativeVelocity(m);
  const vn = rvx * nx + rvy * ny;
  // Para círculos r ∥ n: el término angular del denominador es 0.
  let dJn = (m.target - vn) / invMassSum;
  const newJn = Math.max(m.jn + dJn, 0);
  dJn = newJn - m.jn;
  m.jn = newJn;
  if (dJn !== 0) applyPair(m, nx * dJn, ny * dJn);

  // --- Tangencial (fricción) ---
  [rvx, rvy] = relativeVelocity(m);
  const tx = -ny; // Tangente fija perpendicular a la normal
  const ty = nx;
  const vt = rvx * tx + rvy * ty;

  const raCrossT = m.rax * ty - m.ray * tx;
  const rbCrossT = m.rbx * ty - m.rby * tx;
  const denom =
    invMassSum + raCrossT * raCrossT * invInertiaOf(a) + rbCrossT * rbCrossT * invInertiaOf(b);
  if (denom === 0) return;

  const mu = Math.sqrt(a.friction * b.friction);
  const maxJt = mu * m.jn;
  const newJt = clamp(m.jt - vt / denom, -maxJt, maxJt);
  const dJt = newJt - m.jt;
  m.jt = newJt;
  if (dJt !== 0) applyPair(m, tx * dJt, ty * dJt);
}

/**
 * Corrige la penetración moviendo los cuerpos a lo largo de la normal,
 * repartida según su masa inversa (estabiliza las pilas).
 */
export function correctPosition(m) {
  const { a, b, nx, ny } = m;
  const invMa = invMassOf(a);
  const invMb = invMassOf(b);
  const invMassSum = invMa + invMb;
  if (invMassSum === 0) return;

  const depth = Math.max(m.penetration - PHYSICS.POSITION_SLOP, 0);
  if (depth === 0) return;

  const correction = (depth / invMassSum) * PHYSICS.POSITION_CORRECTION;
  if (invMa > 0) {
    a.position.x -= nx * correction * invMa;
    a.position.y -= ny * correction * invMa;
  }
  if (invMb > 0) {
    b.position.x += nx * correction * invMb;
    b.position.y += ny * correction * invMb;
  }
}
