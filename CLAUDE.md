# Vuelco · Caldero de esencias

Puzle de físicas para navegador (móvil y computador), en español. El jugador suelta esencias redondas en un caldero; dos iguales que se tocan se funden en una del nivel siguiente. Se pierde cuando el caldero se desborda.

La idea central es la **Sacudida**: sirve de rescate a los principiantes y de herramienta ofensiva a los expertos (preparar parejas y provocar cadenas), con el riesgo de que una pieza cruce la línea límite. La dificultad debe crecer de forma orgánica, nunca acelerando el juego artificialmente.

## Ejecutar y probar

JavaScript puro (módulos ES), Canvas 2D y CSS. Sin dependencias, sin compilación y sin `package.json`. Necesita un servidor local (por ejemplo Live Server); no funciona abriendo el archivo directamente.

- `index.html`: el juego.
- `dev/tests.html`: pruebas automáticas; se ejecutan en el navegador al abrir la página. El código está en `dev/tests.js`.
- `dev/play.html`: juego completo con atajos de consola: `dev.score(n)`, `dev.stone(true|false)`, `dev.fill(n)`, `dev.charge()`, `dev.game`.
- `dev/pieces.html`: galería visual de piezas. `dev/physics.html`: física aislada.

`DEBUG` en `src/config/constants.js` activa la capa de depuración y expone `window.game`.

## Arquitectura

`src/core/Game.js` es el orquestador: crea y conecta todos los módulos, y es el único que cambia la fase (menú, jugando, pausa, fin).

- `src/config/`: todos los valores de diseño (`constants.js`, `pieces.js`, `waves.js`, `daily.js`).
- `src/core/`: `GameState` (única fuente de verdad de la partida), `EventBus`, `GameLoop` (paso fijo de 1/120 s).
- `src/physics/`: motor propio de círculos; no conoce las reglas del juego.
- `src/entities/`: `Essence` y `Stone`, cada una enlazada a su cuerpo físico como `owner`.
- `src/systems/`: las reglas (Spawner, MergeSystem, ScoreSystem, ShakeSystem, WaveSystem, DangerLine) `Tutorial` (guía de la primera partida), `PairHint` (parejas que la Sacudida puede juntar), `DailyChallenge` (reto del día) y `Collection` (esencias descubiertas), `MatchSave` (partida en curso).
- `src/render/`: dibujo en canvas. `src/ui/`: HUD, pantallas en DOM y vibración. `src/input/`: ratón, táctil y teclado.
- `src/audio/`: sonidos sintetizados con Web Audio, sin archivos.
- `src/utils/storage.js`: `localStorage` con prefijo `vuelco:` (récord, silencio, tutorial, reto, colección y partida en curso).

## Convenciones del código

- Los números de diseño van en `src/config/`, no escritos a mano en otros módulos.
- Los sistemas se comunican por el `EventBus`, con los nombres de `EVENTS`.
- El mundo usa coordenadas lógicas fijas de 500×780 (la cámara las escala) y tiempo en segundos.
- Comentarios, textos y nombres de pruebas en español; identificadores en inglés.
- Quien se suscribe a eventos cancela sus suscripciones en `destroy()`.

## Reglas que no se deducen de un solo archivo

Los valores exactos están en `src/config/`.

- **Combo:** es una reacción en cadena provocada por una misma acción. Soltar una pieza o sacudir corta la cadena, para que soltar deprisa no infle los puntos.
- **Sacudida:** empieza cargada y solo se usa con la carga completa. Se recarga sobre todo con cadenas. Durante 2 s después de sacudir, las fusiones valen el doble. Las piezas grandes saltan menos.
- **Aparición de esencias:** se empieza solo con niveles 1 y 2. El 3 se habilita al crear un nivel 5 y el 4 al crear un nivel 6, primero con poca frecuencia. Al crear niveles 8 y 9 salen piezas mayores. Depende de lo que crea el jugador, no del tiempo ni de los puntos.
- **Inicio y ritmo:** el caldero empieza con algunas esencias dentro. El objetivo de diseño es que la partida típica dure 3–4 minutos y el primer susto llegue antes de los 2. Ajustar con el tamaño del caldero y las piedras, no con la velocidad.
- **Piedras:** no se fusionan; se rompen con fusiones que las tocan (normal 1, reforzada 2). Son grandes a propósito: como ocupan el turno de una esencia, si fueran pequeñas o frágiles aliviarían al jugador en vez de amenazarlo. Siempre se anuncian en la vista previa y nunca salen dos seguidas.
- **Oleadas:** dependen de la puntuación y nunca retroceden.
- **Quimera (nivel 9):** al nacer devora las piedras y las esencias de nivel 4 o menos, y recarga la Sacudida (`DEVOUR`). Junto con los radios de los niveles 7–10 y las últimas `SPAWN_STAGES`, es lo que hace alcanzable el Espíritu (simulado: ~1 de cada 16 partidas de un experto; antes, ninguna).
- **Encaje en pantalla:** el caldero nunca queda bajo los botones. `Camera.resize` reserva una franja inferior (`LAYOUT.CONTROLS_HEIGHT`) si no caben a los lados; si cambia el tamaño de los botones en el CSS, ajustar `LAYOUT`. Ninguna letra del canvas baja de `LAYOUT.MIN_TEXT` píxeles CSS.
- **Nivel máximo:** dos Espíritus (nivel 10) desaparecen y dan una bonificación grande.
- **Soltar:** hay una espera corta entre piezas. Un toque algo adelantado se recuerda (`requestDrop`) y cae donde se tocó.
- **Línea límite:** las piezas recién soltadas son inmunes un momento. El contador vuelve a 0 en cuanto ninguna pieza la rebasa.
- **Partida en curso:** se guarda tras cada pieza y al pausar u ocultar la página, y se borra al terminar, reiniciar o ir al menú. Al añadir un dato a `GameState` que importe entre pasos, añadirlo también a `MatchSave`; si cambian el formato, el caldero o los niveles, subir `MATCH_SAVE.VERSION`.
- **Dibujos guardados:** el celular puede vaciar en cualquier momento los lienzos pre-dibujados (fondo y esencias). Todo lienzo guardado se crea con `createLayer` (`render/layer.js`) y debe poder rehacerse desde `Renderer.invalidate()`; nunca suponer que conserva su contenido.
- **Errores:** un fallo en un cuadro no detiene el juego; si se repite `UI.MAX_FRAME_ERRORS` cuadros seguidos, se detiene y ofrece recargar.
- **Récord:** se guarda en disco en cuanto se supera.
- **Arranque y tutorial:** el juego abre directamente en una partida. Excepciones: si hay una partida guardada, la retoma en pausa; y quien ya terminó el tutorial y tiene pendiente el reto del día ve antes el menú, que lo ofrece. La primera vez se enseña jugando, y el botón de Sacudida está oculto hasta que haya parejas que juntar. Para volver a verlo, borrar `vuelco:tutorial` del almacenamiento del navegador.
- **Reto del día:** la fecha local fija la meta y la semilla del azar (caldero, piezas y Sacudida). Cada pieza generada gasta exactamente un número aleatorio, sea esencia o piedra: así la suerte de cada turno es la misma para todos. Mantenerlo al tocar `Spawner._generate`. Sus puntos también cuentan para el récord.
- **Colección:** una esencia se descubre al crearla con una fusión; el nivel 1 se conoce desde el principio.
- **Fin de partida:** muestra una sola meta alcanzable (lo que faltó para el récord si estuvo cerca; si no, la siguiente esencia), con el botón de repetir antes que las estadísticas.
