/**
 * Constantes globales de configuración del juego.
 * Todos los valores "mágicos" ajustables viven aquí; ningún otro módulo debe
 * tener números de diseño escritos a mano.
 *
 * Unidades: el mundo usa coordenadas lógicas fijas (WORLD.WIDTH x WORLD.HEIGHT).
 * El render escala ese espacio a cualquier pantalla. Tiempo en segundos.
 */

/** Modo depuración: muestra cuerpos, FPS y habilita atajos de prueba. */
export const DEBUG = false;

/** Espacio lógico del juego (independiente de la resolución real). */
export const WORLD = Object.freeze({
  WIDTH: 500,
  HEIGHT: 780,
});

/** Geometría del caldero (contenedor). Coordenadas lógicas, origen arriba-izquierda. */
export const BOWL = Object.freeze({
  LEFT: 50,
  RIGHT: 450,
  TOP: 190,           // Borde superior visual del caldero
  BOTTOM: 740,        // Fondo interior
  WALL_THICKNESS: 40, // Grosor de colisión de paredes y fondo
  CORNER_RADIUS: 70,  // Redondeo visual de las esquinas inferiores
});

/** Parámetros del motor de física. */
export const PHYSICS = Object.freeze({
  FIXED_DT: 1 / 120,        // Paso fijo de simulación
  MAX_FRAME_TIME: 0.25,     // Evita la "espiral de la muerte" tras pausas largas
  GRAVITY: 1800,            // Unidades/s²
  SOLVER_ITERATIONS: 10,    // Iteraciones de resolución de colisiones por paso
  POSITION_ITERATIONS: 3,   // Iteraciones de corrección de penetración por paso
  CONTACT_MARGIN: 2,        // Distancia a la que un contacto se anticipa (contacto especulativo)
  TOUCH_TOLERANCE: 1,       // Holgura para considerar que dos piezas "se tocan" (fusiones)
  RESTITUTION: 0.15,        // Rebote entre piezas (0 = nada, 1 = elástico)
  WALL_RESTITUTION: 0.2,
  FRICTION: 0.3,            // Fricción tangencial en contactos
  LINEAR_DAMPING: 0.02,     // Pérdida de velocidad por segundo (aire)
  ANGULAR_DAMPING: 0.6,
  POSITION_SLOP: 0.5,       // Penetración tolerada antes de corregir
  POSITION_CORRECTION: 0.8, // Fracción de corrección de penetración por paso
  SLEEP_VELOCITY: 8,        // Por debajo de esta velocidad un cuerpo puede dormir
  SLEEP_TIME: 0.5,          // Tiempo quieto necesario para dormir
  WAKE_VELOCITY: 20,        // Velocidad de impacto que despierta a un cuerpo dormido
  BOUNCE_THRESHOLD: 60,     // Por debajo de esta velocidad de impacto no hay rebote (evita temblores)
  MAX_VELOCITY: 3000,
  DENSITY: 1,               // Masa = densidad * área
});

/** Soltado de piezas. */
export const DROP = Object.freeze({
  Y: 135,             // Altura desde la que se suelta la pieza
  COOLDOWN: 0.45,     // Tiempo mínimo entre soltados
  BUFFER_TIME: 0.3,   // Un toque adelantado hasta este tiempo se recuerda y suelta al terminar la espera
  EDGE_PADDING: 2,    // Margen extra respecto a las paredes al apuntar
  INITIAL_VELOCITY_Y: 0,
});

/** Contenido inicial del caldero (se baraja, sin iguales contiguas). */
export const START = Object.freeze({
  LEVELS: Object.freeze([3, 3, 2, 2, 1, 1]),
  GAP: 3,   // Separación horizontal entre piezas
  LIFT: 20, // Altura sobre el fondo: caen y se asientan al empezar
});

/** Fusión de piezas. */
export const MERGE = Object.freeze({
  PUSH_RADIUS_FACTOR: 2.2, // Radio de la onda de empuje = radio de la pieza nueva * factor
  PUSH_IMPULSE: 450,       // Fuerza máxima de la onda de empuje
  POP_SCALE_TIME: 0.18,    // Duración de la animación de aparición
  COMBO_WINDOW: 1.0,       // Máx. segundos entre fusiones de una misma cadena (soltar/sacudir la corta)
});

/** Sacudida del caldero. Valores de carga en fracción (0..1). */
export const SHAKE = Object.freeze({
  INITIAL_CHARGE: 1.0,
  CHARGE_PER_DROP: 0.02,  // Recarga por pieza soltada (la mayor parte viene de las cadenas)
  CHARGE_PER_MERGE: 0.03,
  CHARGE_PER_COMBO_MERGE: 0.12, // Extra por cada fusión encadenada (combo ≥ 2)
  BONUS_TIME: 2.0,              // Segundos tras sacudir en los que las fusiones valen más
  BONUS_MULTIPLIER: 2,          // Multiplicador de esas fusiones (se multiplica con el de combo)
  IMPULSE_UP: 900,              // Impulso vertical base
  IMPULSE_UP_VARIANCE: 250,
  IMPULSE_SIDE: 350,            // Impulso lateral aleatorio máximo
  MASS_INFLUENCE: 0.5,          // 0 = todas saltan igual, 1 = las pesadas saltan mucho menos
  CAMERA_SHAKE: 14,             // Intensidad del temblor visual
  CAMERA_SHAKE_TIME: 0.35,
});

/** Línea límite de peligro. */
export const DANGER = Object.freeze({
  LINE_Y: 230,             // Altura de la línea límite
  GRACE_TIME: 2.5,         // Segundos sobre la línea antes de perder
  NEW_PIECE_IMMUNITY: 1.2, // Una pieza recién soltada no cuenta durante este tiempo
  WARNING_START: 0.0,      // Fracción del GRACE_TIME en la que empieza el aviso visual
});

/** Piezas bloqueadas (piedras). */
export const STONE = Object.freeze({
  RADIUS: 46,              // Grandes a propósito: si ocupan poco, son un alivio y no una amenaza
  DENSITY_MULTIPLIER: 1.8, // Más pesadas que una esencia del mismo tamaño
  BREAK_DISTANCE: 4,       // Holgura (borde a borde) para considerar que la fusión la toca
  NORMAL_HITS: 1,
  REINFORCED_HITS: 2,
  BREAK_SCORE: 10,         // Puntos al destruir una piedra normal
  REINFORCED_BREAK_SCORE: 25,
});

/** Puntuación. */
export const SCORE = Object.freeze({
  COMBO_MULTIPLIER_STEP: 0.5, // x1, x1.5, x2, x2.5...
  COMBO_MULTIPLIER_MAX: 5,
  MAX_LEVEL_BONUS: 1000,      // Al fusionar dos piezas del nivel máximo
  HIGH_SCORE_KEY: 'highScore',
});

/** Render y pantalla. */
export const RENDER = Object.freeze({
  MAX_DPR: 2,          // Límite de devicePixelRatio (rendimiento en móviles)
  BACKGROUND: '#0b0a12',
  MAX_PARTICLES: 400,
});

/** Encaje en pantalla (píxeles CSS). */
export const LAYOUT = Object.freeze({
  CONTROLS_HEIGHT: 108, // Franja inferior para los botones cuando no caben a los lados
  CONTROLS_WIDTH: 124,  // Ancho libre a cada lado del caldero para que quepan ahí
  MIN_TEXT: 11,         // Tamaño mínimo de la letra dibujada en el canvas
});

/** Audio. */
export const AUDIO = Object.freeze({
  MASTER_VOLUME: 0.6,
  MUTED_KEY: 'muted',
});

/** Vibración (ms, o patrón vibrar/pausa/vibrar). */
export const HAPTICS = Object.freeze({
  MERGE_MIN_LEVEL: 6, // Solo las fusiones grandes
  MERGE: 25,
  MAX_MERGE: [60, 40, 120],
  STONE_BREAK: 35,
  SHAKE: [50, 30, 50],
  GAME_OVER: 200,
});

/** Teclas de control en computador. */
export const KEYS = Object.freeze({
  SHAKE: ['Space'],
  PAUSE: ['Escape', 'KeyP'],
  MOVE_LEFT: ['ArrowLeft', 'KeyA'],
  MOVE_RIGHT: ['ArrowRight', 'KeyD'],
  DROP: ['ArrowDown', 'KeyS', 'Enter'],
  MUTE: ['KeyM'],
  RESTART: ['KeyR'],
});

/** Tutorial en vivo de la primera partida. */
export const TUTORIAL = Object.freeze({
  KEY: 'tutorial',
  DEMO_RANGE: 110,     // Vaivén de la pieza en la demostración (unidades lógicas)
  DEMO_SPEED: 1.8,     // Velocidad del vaivén (rad/s)
  MIN_PAIRS: 2,        // Parejas necesarias para presentar la Sacudida
  MIN_TURNS: 6,        // Antes de este turno no se presenta (primero, soltar y fusionar)
  MAX_TURNS: 20,       // Turno en el que se presenta aunque no haya parejas
});

/** Parejas iguales "casi juntas": las que una Sacudida puede fundir. */
export const PAIRS = Object.freeze({
  GAP: 45,             // Separación máxima entre bordes
  SETTLE_TIME: 0.8,    // Edad mínima de una pieza para tenerla en cuenta
  SETTLE_SPEED: 40,    // Velocidad máxima para considerarla quieta
  CHECK_INTERVAL: 0.3, // Segundos entre búsquedas
});

/**
 * Crear una Quimera despeja el caldero: devora piedras y esencias pequeñas, y
 * recarga la Sacudida. Sin este respiro, el Espíritu no llega a caber.
 */
export const DEVOUR = Object.freeze({
  LEVEL: 9,     // Esencia que devora al nacer
  MAX_LEVEL: 4, // Hasta qué nivel devora
});

/** Colección de esencias. */
export const COLLECTION = Object.freeze({
  KEY: 'collection',
  TOAST_MIN_LEVEL: 5, // Las primeras se descubren enseguida: avisar de todas sería ruido
});

/** Partida en curso guardada. */
export const MATCH_SAVE = Object.freeze({
  KEY: 'match',
  VERSION: 2, // Subirla si cambia el formato, el caldero o los niveles: descarta las partidas anteriores
});

/** Interfaz. */
export const UI = Object.freeze({
  NEAR_RECORD: 0.6,     // Fracción del récord desde la que se muestra cuánto faltó
  GAME_OVER_DELAY: 0.8, // Pausa dramática antes de mostrar la pantalla de fin
  MAX_FRAME_ERRORS: 30,     // Cuadros seguidos con error antes de rendirse y avisar (~0,5 s)
  AUTO_PAUSE_ON_HIDE: true, // Pausar al cambiar de pestaña/app
});

/** Entrada. */
export const INPUT = Object.freeze({
  KEY_AIM_SPEED: 520, // Unidades lógicas por segundo al apuntar con teclado
});

/** Nombres de eventos del EventBus (evita strings sueltos y errores de tipeo). */
export const EVENTS = Object.freeze({
  PIECE_DROPPED: 'piece:dropped',
  PIECE_MERGED: 'piece:merged',
  MAX_LEVEL_MERGED: 'piece:maxMerged',
  DEVOURED: 'piece:devoured',
  COMBO: 'combo',
  STONE_SPAWNED: 'stone:spawned',
  STONE_HIT: 'stone:hit',
  STONE_BROKEN: 'stone:broken',
  SHAKE_USED: 'shake:used',
  SHAKE_CHARGE_CHANGED: 'shake:charge',
  SCORE_CHANGED: 'score:changed',
  HIGH_SCORE: 'score:high',
  WAVE_CHANGED: 'wave:changed',
  TUTORIAL_STEP: 'tutorial:step',
  DAILY_COMPLETED: 'daily:completed',
  ESSENCE_DISCOVERED: 'essence:discovered',
  QUEUE_CHANGED: 'queue:changed',
  DANGER_START: 'danger:start',
  DANGER_END: 'danger:end',
  GAME_START: 'game:start',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',
  GAME_OVER: 'game:over',
});
