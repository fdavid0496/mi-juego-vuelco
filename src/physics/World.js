/**
 * Mundo físico: contiene los cuerpos, las paredes del caldero y avanza la
 * simulación en pasos fijos.
 *
 * No conoce las reglas del juego. Expone:
 *  - `contacts`: contactos círculo-círculo del último paso (los lee MergeSystem).
 *  - consultas espaciales y empujes radiales (fusiones, sacudida, piedras).
 */

import { Body } from './Body.js';
import {
  createSegment,
  collideCircles,
  collideSegmentCircle,
  prepareContact,
  warmStart,
  contactKey,
  resolveVelocity,
  correctPosition,
} from './Collision.js';
import { BOWL, PHYSICS, WORLD } from '../config/constants.js';

/** Segmentos con los que se aproxima cada esquina redondeada del caldero. */
const CORNER_SEGMENTS = 5;
/** Margen extra al despertar vecinos de un cuerpo eliminado. */
const WAKE_MARGIN = 6;

export class World {
  constructor({ gravity = PHYSICS.GRAVITY } = {}) {
    this.gravity = gravity;
    /** @type {Body[]} */
    this.bodies = [];
    /** Paredes estáticas. */
    this.segments = [];
    /** Contactos círculo-círculo del último paso. */
    this.contacts = [];
    /** Límites interiores del caldero (los define buildBowl). */
    this.bounds = null;

    this._sorted = []; // Reutilizado por el broadphase
    /** Impulsos del paso anterior por par de contacto (warm starting). */
    this._impulseCache = new Map();
  }

  // ---------------------------------------------------------------------------
  // Construcción
  // ---------------------------------------------------------------------------

  /**
   * Crea las paredes del caldero: laterales altas (nada escapa por los lados
   * aunque salte en una sacudida), fondo y esquinas redondeadas.
   */
  buildBowl(bowl = BOWL) {
    const { LEFT: l, RIGHT: r, BOTTOM: b, CORNER_RADIUS: cr } = bowl;
    const top = -WORLD.HEIGHT; // Muy por encima de la pantalla
    this.segments = [];
    this.bounds = { left: l, right: r, bottom: b };

    // Paredes laterales
    this.segments.push(createSegment(l, top, l, b - cr));
    this.segments.push(createSegment(r, b - cr, r, top));
    // Fondo
    this.segments.push(createSegment(l + cr, b, r - cr, b));
    // Esquinas (arcos aproximados por segmentos)
    this._addArc(l + cr, b - cr, cr, Math.PI, Math.PI / 2);   // Inferior izquierda
    this._addArc(r - cr, b - cr, cr, Math.PI / 2, 0);         // Inferior derecha
    return this;
  }

  /** Añade un arco como segmentos, recorriendo de `from` a `to` (radianes). */
  _addArc(cx, cy, radius, from, to) {
    for (let i = 0; i < CORNER_SEGMENTS; i++) {
      const a1 = from + ((to - from) * i) / CORNER_SEGMENTS;
      const a2 = from + ((to - from) * (i + 1)) / CORNER_SEGMENTS;
      this.segments.push(
        createSegment(
          cx + Math.cos(a1) * radius,
          cy + Math.sin(a1) * radius,
          cx + Math.cos(a2) * radius,
          cy + Math.sin(a2) * radius,
        ),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Gestión de cuerpos
  // ---------------------------------------------------------------------------

  /** Crea y añade un cuerpo. Acepta las mismas opciones que `Body`. */
  createBody(options) {
    return this.addBody(new Body(options));
  }

  addBody(body) {
    body.removed = false;
    this.bodies.push(body);
    return body;
  }

  /**
   * Marca un cuerpo para eliminarlo al final del paso y despierta a sus
   * vecinos (si no, piezas apoyadas sobre él quedarían flotando dormidas).
   */
  removeBody(body) {
    if (body.removed) return;
    body.removed = true;
    this.wakeInRadius(body.position.x, body.position.y, body.radius + WAKE_MARGIN, body);
  }

  clear() {
    this.bodies.length = 0;
    this.contacts.length = 0;
    this._impulseCache.clear();
  }

  _purgeRemoved() {
    let write = 0;
    for (let i = 0; i < this.bodies.length; i++) {
      const body = this.bodies[i];
      if (!body.removed) this.bodies[write++] = body;
    }
    this.bodies.length = write;
  }

  // ---------------------------------------------------------------------------
  // Simulación
  // ---------------------------------------------------------------------------

  /**
   * Avanza la simulación un paso fijo `dt`:
   * fuerzas → detectar → resolver velocidades → mover → corregir penetración.
   */
  step(dt = PHYSICS.FIXED_DT) {
    this._purgeRemoved();
    const bodies = this.bodies;

    for (let i = 0; i < bodies.length; i++) bodies[i].integrateVelocity(dt, this.gravity);

    const manifolds = this._detect();
    const cache = this._impulseCache;
    for (let i = 0; i < manifolds.length; i++) prepareContact(manifolds[i], dt);
    for (let i = 0; i < manifolds.length; i++) {
      const m = manifolds[i];
      warmStart(m, cache.get(contactKey(m)));
    }

    for (let iter = 0; iter < PHYSICS.SOLVER_ITERATIONS; iter++) {
      for (let i = 0; i < manifolds.length; i++) resolveVelocity(manifolds[i], dt);
    }

    // Guarda los impulsos acumulados para el warm starting del siguiente paso.
    cache.clear();
    for (let i = 0; i < manifolds.length; i++) {
      const m = manifolds[i];
      if (!m.impact) cache.set(contactKey(m), { jn: m.jn, jt: m.jt });
    }

    for (let i = 0; i < bodies.length; i++) bodies[i].integratePosition(dt);

    // Corrección de penetración: se recalcula cada contacto con las posiciones nuevas
    for (let iter = 0; iter < PHYSICS.POSITION_ITERATIONS; iter++) {
      for (let i = 0; i < manifolds.length; i++) {
        const fresh = this._refresh(manifolds[i]);
        if (fresh) correctPosition(fresh);
      }
    }

    this._enforceBounds();

    for (let i = 0; i < bodies.length; i++) bodies[i].updateSleep(dt);
  }

  /**
   * Red de seguridad: si una pila muy pesada empuja una pieza dentro de una
   * pared, se recoloca dentro del caldero y se anula la velocidad hacia fuera.
   * Garantiza que ninguna pieza escape del recipiente.
   */
  _enforceBounds() {
    const bounds = this.bounds;
    if (!bounds) return;
    for (const body of this.bodies) {
      if (body.isStatic) continue;
      const { position: p, velocity: v, radius: r } = body;
      if (p.x < bounds.left + r) {
        p.x = bounds.left + r;
        if (v.x < 0) v.x = 0;
      } else if (p.x > bounds.right - r) {
        p.x = bounds.right - r;
        if (v.x > 0) v.x = 0;
      }
      if (p.y > bounds.bottom - r) {
        p.y = bounds.bottom - r;
        if (v.y > 0) v.y = 0;
      }
    }
  }

  /** Recalcula un contacto con las posiciones actuales. */
  _refresh(m) {
    return m.a.isSegment ? collideSegmentCircle(m.a, m.b) : collideCircles(m.a, m.b);
  }

  /**
   * Detecta todos los contactos. Broadphase "sort and sweep" sobre el eje X:
   * solo se comparan pares cuyos intervalos horizontales se solapan.
   */
  _detect() {
    const manifolds = [];
    const margin = PHYSICS.CONTACT_MARGIN;
    const touch = -PHYSICS.TOUCH_TOLERANCE;
    this.contacts.length = 0;

    const sorted = this._sorted;
    sorted.length = 0;
    for (const body of this.bodies) if (!body.removed) sorted.push(body);

    // Círculo vs paredes (primero: son la base sobre la que se apoya la pila).
    // Incluye dormidos: si despiertan a mitad del paso ya tienen su apoyo.
    for (const body of sorted) {
      for (const segment of this.segments) {
        const m = collideSegmentCircle(segment, body, margin);
        if (m) manifolds.push(m);
      }
    }

    // Círculo vs círculo
    sorted.sort((p, q) => p.position.x - p.radius - (q.position.x - q.radius));
    const pairs = [];
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const maxX = a.position.x + a.radius + margin;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        if (b.position.x - b.radius > maxX) break;
        const m = collideCircles(a, b, margin);
        if (!m) continue;
        if (m.penetration >= touch) this.contacts.push(m);
        // Dos dormidos no necesitan resolverse (solo se reporta el contacto).
        if (!(a.sleeping && b.sleeping)) pairs.push(m);
      }
    }

    // De abajo arriba: los impulsos se propagan desde el fondo y la pila converge antes.
    pairs.sort((p, q) => q.cy - p.cy);
    for (const m of pairs) manifolds.push(m);

    return manifolds;
  }

  // ---------------------------------------------------------------------------
  // Consultas y efectos
  // ---------------------------------------------------------------------------

  /**
   * Cuerpos cuyo borde está a menos de `radius` del punto (x, y).
   * @param {Body} [exclude] Cuerpo a ignorar.
   */
  queryRadius(x, y, radius, exclude = null) {
    const result = [];
    for (const body of this.bodies) {
      if (body.removed || body === exclude) continue;
      const dx = body.position.x - x;
      const dy = body.position.y - y;
      const reach = radius + body.radius;
      if (dx * dx + dy * dy <= reach * reach) result.push(body);
    }
    return result;
  }

  /** Despierta todos los cuerpos dentro de un radio. */
  wakeInRadius(x, y, radius, exclude = null) {
    for (const body of this.queryRadius(x, y, radius, exclude)) body.wake();
  }

  /**
   * Empuje radial (onda expansiva): impulso hacia fuera que decae con la
   * distancia. Se usa en las fusiones.
   * @param {number} strength Cambio de velocidad máximo (independiente de la masa).
   * @param {Body[]|Body} [exclude]
   */
  applyRadialImpulse(x, y, radius, strength, exclude = null) {
    const excluded = Array.isArray(exclude) ? exclude : exclude ? [exclude] : [];
    for (const body of this.queryRadius(x, y, radius)) {
      if (excluded.includes(body) || body.isStatic) continue;
      const dx = body.position.x - x;
      const dy = body.position.y - y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const falloff = 1 - Math.min(dist / (radius + body.radius), 1);
      const dv = strength * falloff;
      body.applyImpulse((dx / dist) * dv * body.mass, (dy / dist) * dv * body.mass);
    }
  }

  /** Despierta todos los cuerpos (p. ej. antes de una sacudida). */
  wakeAll() {
    for (const body of this.bodies) body.wake();
  }
}
