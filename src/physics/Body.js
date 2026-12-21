/**
 * Cuerpo rígido circular.
 *
 * Solo conoce su propio estado físico. No sabe nada del juego: la entidad que
 * lo usa (Essence, Stone) se referencia en `owner` para que los sistemas puedan
 * pasar de un cuerpo físico a su entidad tras una colisión.
 */

import { Vector2 } from './Vector2.js';
import { PHYSICS } from '../config/constants.js';

let nextId = 1;

export class Body {
  /**
   * @param {object} options
   * @param {number} options.x
   * @param {number} options.y
   * @param {number} options.radius
   * @param {number} [options.density]      Masa = densidad * área.
   * @param {number} [options.restitution]
   * @param {number} [options.friction]
   * @param {boolean} [options.isStatic]    Los estáticos no se mueven (masa infinita).
   * @param {*} [options.owner]             Entidad de juego asociada.
   */
  constructor({
    x,
    y,
    radius,
    density = PHYSICS.DENSITY,
    restitution = PHYSICS.RESTITUTION,
    friction = PHYSICS.FRICTION,
    isStatic = false,
    owner = null,
  }) {
    this.id = nextId++;
    this.owner = owner;

    this.position = new Vector2(x, y);
    this.previousPosition = new Vector2(x, y); // Para interpolar en el render
    this.velocity = new Vector2();
    this.force = new Vector2();

    this.angle = 0;
    this.previousAngle = 0;
    this.angularVelocity = 0;

    this.restitution = restitution;
    this.friction = friction;
    this.isStatic = isStatic;

    this.sleeping = false;
    this.sleepTimer = 0;

    /** Marcado para eliminar del mundo al final del paso. */
    this.removed = false;

    this.setRadius(radius, density);
  }

  /** Cambia el radio y recalcula masa e inercia. */
  setRadius(radius, density = this.density ?? PHYSICS.DENSITY) {
    this.radius = radius;
    this.density = density;

    if (this.isStatic) {
      this.mass = Infinity;
      this.invMass = 0;
      this.inertia = Infinity;
      this.invInertia = 0;
      return;
    }

    this.mass = density * Math.PI * radius * radius;
    this.invMass = 1 / this.mass;
    // Disco sólido: I = ½ m r²
    this.inertia = 0.5 * this.mass * radius * radius;
    this.invInertia = 1 / this.inertia;
  }

  /** Acumula una fuerza continua (se aplica en el siguiente `integrate`). */
  applyForce(fx, fy) {
    if (this.isStatic) return;
    this.force.x += fx;
    this.force.y += fy;
    this.wake();
  }

  /**
   * Aplica un impulso instantáneo (cambio de momento).
   * @param {number} ix
   * @param {number} iy
   * @param {number} [rx] Vector del centro al punto de aplicación (para generar giro).
   * @param {number} [ry]
   */
  applyImpulse(ix, iy, rx = 0, ry = 0) {
    if (this.isStatic) return;
    this.velocity.x += ix * this.invMass;
    this.velocity.y += iy * this.invMass;
    this.angularVelocity += (rx * iy - ry * ix) * this.invInertia;
    this.wake();
  }

  /**
   * Fase 1 de la integración (Euler semi-implícita): fuerzas → velocidad.
   * El mundo resuelve las colisiones entre esta fase y `integratePosition`.
   */
  integrateVelocity(dt, gravity) {
    this.previousPosition.copy(this.position);
    this.previousAngle = this.angle;

    if (this.isStatic || this.sleeping) {
      this.force.set(0, 0);
      return;
    }

    this.velocity.x += this.force.x * this.invMass * dt;
    this.velocity.y += (gravity + this.force.y * this.invMass) * dt;

    // Amortiguación independiente del dt
    this.velocity.scale(Math.exp(-PHYSICS.LINEAR_DAMPING * dt));
    this.angularVelocity *= Math.exp(-PHYSICS.ANGULAR_DAMPING * dt);

    this.force.set(0, 0);
  }

  /** Fase 2 de la integración: velocidad → posición. */
  integratePosition(dt) {
    if (this.isStatic || this.sleeping) return;
    this.velocity.limit(PHYSICS.MAX_VELOCITY);
    this.position.addScaled(this.velocity, dt);
    this.angle += this.angularVelocity * dt;
  }

  /** Integración completa en un solo paso (sin colisiones de por medio). */
  integrate(dt, gravity) {
    this.integrateVelocity(dt, gravity);
    this.integratePosition(dt);
  }

  /**
   * Actualiza el estado de reposo. Un cuerpo que lleva SLEEP_TIME casi quieto
   * se duerme: deja de integrarse, lo que elimina temblores en pilas.
   */
  updateSleep(dt) {
    if (this.isStatic) return;
    const threshold = PHYSICS.SLEEP_VELOCITY;
    const slow =
      this.velocity.lengthSq() < threshold * threshold &&
      Math.abs(this.angularVelocity * this.radius) < threshold;

    if (slow) {
      this.sleepTimer += dt;
      if (this.sleepTimer >= PHYSICS.SLEEP_TIME) this.sleep();
    } else {
      this.sleepTimer = 0;
    }
  }

  sleep() {
    this.sleeping = true;
    this.velocity.set(0, 0);
    this.angularVelocity = 0;
  }

  wake() {
    if (this.isStatic) return;
    this.sleeping = false;
    this.sleepTimer = 0;
  }

  /** Coloca el cuerpo en una posición sin interpolación (teletransporte). */
  teleport(x, y) {
    this.position.set(x, y);
    this.previousPosition.set(x, y);
    this.wake();
  }

  /** Posición interpolada entre el paso anterior y el actual (render suave). */
  interpolatedX(alpha) {
    return this.previousPosition.x + (this.position.x - this.previousPosition.x) * alpha;
  }

  interpolatedY(alpha) {
    return this.previousPosition.y + (this.position.y - this.previousPosition.y) * alpha;
  }

  interpolatedAngle(alpha) {
    return this.previousAngle + (this.angle - this.previousAngle) * alpha;
  }
}
