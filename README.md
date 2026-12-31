# Claude Games

La página principal (`index.html`) es una app con la lista de juegos: la abres, eliges uno y el botón «‹ Juegos» te devuelve a la lista. Una vez instalada, guarda todos los juegos y funcionan sin conexión. Cada juego es también una PWA independiente que se puede instalar por separado.

### Instalar en el iPhone

1. Abre `https://<usuario>.github.io/Claude-games/` en Safari.
2. Compartir → **Agregar a inicio**.
3. Abre la app una vez con conexión, hasta que diga que todos los juegos están guardados.

Cada app guarda su propio progreso: lo jugado en Safari, en un juego instalado aparte o en un artefacto no pasa a esta.

### Añadir un juego

1. Su carpeta, con `index.html`, `manifest.webmanifest`, `sw.js` e `icons/icon-192.png`. Todos los juegos guardan sus copias sin conexión en el mismo sitio: la suya (`CACHE`) empieza por el nombre del juego, solo borra las suyas e incluye `../juegos.js`.
2. Su tarjeta en `index.html`. La lista guarda sola el juego y su icono.
3. Una línea al final de su página, para poder volver a la lista. `data-on` es el selector CSS de su primera pantalla: el botón se ve ahí y nunca mientras se juega. Con `data-class` usa el estilo de botón del propio juego.

   ```html
   <script src="../juegos.js" data-on="#title:not([hidden])" defer></script>
   ```

| Archivo | Qué hace |
| --- | --- |
| `index.html` | La lista. Instalada como app, pide a cada juego que se guarde |
| `sw.js` | Abre la lista sin conexión; no toca los juegos |
| `juegos.js` | El botón «‹ Juegos», solo si el juego se abrió desde la lista |
| `manifest.webmanifest`, `icons/` | Nombre e icono de la app; los PNG salen de `icons/icon.svg` |

## Caps vuelve a casa (`caps/`)

Juego de saltos en 3D con un solo botón. Caps es un caracol original que lleva una tecla por caparazón: mientras mantienes pulsado se agacha y carga el muelle sin dejar de avanzar, y al soltar salta, más alto cuanto más has mantenido. Cruza una repisa, un escritorio y un teclado gigantes para volver a su sitio, y después un taller de electrónica para recuperar los signos.

- **Primeros pasos (F0)**: la primera vez, un recorrido corto enseña los cuatro movimientos de uno en uno: salto corto, salto alto, agacharse y caer antes. El juego espera a que te salga, se puede omitir y queda en *Niveles* para repasarlo.
- **16 niveles**, uno por tecla de función, en cuatro mundos: La repisa (F1–F4), El escritorio (F5–F8), El teclado (F9–F12) y El taller (F13–F16). Hay puntos de control: al caer se vuelve al último, sin vidas ni fin de partida.
- **48 teclas que rescatar**, tres por nivel. Se guardan en el teclado de *Niveles*, que se toca como un piano; con las 36 primeras vuelve la Ñ y con los 12 signos del taller el teclado se enciende.
- **Obstáculos**: huecos, techos bajos, sal, gomas que rebotan, teclas sueltas que se hunden, sellos, teclas que suben y bajan, flechas que lanzan, un gato que persigue y, en el taller, luces de sol y de luna: cada salto apaga unas y enciende las otras.
- **Controles**: tocar, hacer clic o cualquier tecla. Esc o P hacen pausa y R vuelve al punto de control. Con mando, los botones de acción y Start.
- **Sonido de teclado mecánico**: suena la tecla de Caps, las que pisa, los botones y el teclado de *Niveles*. En los ajustes se elige el interruptor: Clic, Suave o Grave.
- **Gráficos**: cada mundo tiene su luz, con sombras suaves, madera con veta, papel y plástico con grano, fondo y primer plano desenfocados, resplandor, rayos de sol, polvo, chispas y una cámara con peso. Todo sale del código, sin imágenes. Si el dispositivo no llega a 60 imágenes por segundo, la calidad baja un paso cada vez hasta que llega.
- **Ajustes**: música, efectos, sonido de las teclas, guía de salto y vibración. Si el sistema pide menos movimiento, el juego lo respeta.

Instalar: abre `https://<usuario>.github.io/Claude-games/caps/` en Safari → Compartir → **Agregar a inicio**. Funciona sin conexión.

### Código

Módulos sin paso de compilación, cargados desde `caps/js/main.js`:

| Archivo | Rol |
|---|---|
| `caps/js/physics.js` | **Reglas.** Movimiento, saltos y choques en 2D, a 120 pasos por segundo fijos, sin DOM ni Three.js. |
| `caps/js/levels.js` | **Datos.** Los 16 niveles, escritos de izquierda a derecha (`run`, `gap`, `salt`, `lamp`…). |
| `caps/js/scene.js` | **Presentación.** Los lugares, lo que se mueve, la cámara y la luz. |
| `caps/js/shop.js` | El taller: su decorado y las luces de sol y de luna. |
| `caps/js/hero.js` | Caps: mueve las piezas reales de su modelo (cabeza, ojos, pupilas y la tecla). |
| `caps/js/caps-model.js` | `caps/models/caps.glb` como texto. Lo escribe `build-model.mjs`; no se edita a mano. |
| `caps/js/kit.js`, `fx.js`, `glyphs.js` | Piezas del decorado, efectos y el alfabeto dibujado para el juego. |
| `caps/js/look.js` | La luz y los colores de cada mundo. |
| `caps/js/surface.js` | Los materiales: veta, grano, bordes gastados, contraluz y sombras suaves. |
| `caps/js/post.js` | El revelado de la imagen: desenfoque, resplandor, rayos de sol y color, con cuatro calidades. |
| `caps/js/tutorial.js` | Las lecciones de *Primeros pasos*: cuándo sale cada una y cuándo espera el juego. |
| `caps/js/title.js` | Portada. |
| `caps/js/sound.js` | Música y efectos sintetizados, sin archivos. |
| `caps/js/keys.js` | El sonido de una tecla mecánica, calculado golpe a golpe: sin grabaciones, y cada tecla suena un poco distinta. |
| `caps/js/main.js` | Arranque, menús, controles, guardado y bucle. Con `#debug` en la URL expone `window.caps` para pruebas. |
| `caps/sw.js` | Copia para jugar sin conexión. Un archivo nuevo del juego se añade a su lista. |

### Herramientas

```sh
node caps/tools/check-levels.mjs                  # gana F0 y los 16 niveles con la física del juego y mide su margen de error
node caps/tools/build-model.mjs caps-built.json   # rehace el modelo desde la exportación de 3D Builds
node caps/tools/make-artifact.mjs <carpeta vacía> # prepara la versión que se abre como artefacto de Claude
```

Después de tocar la física o un nivel, pasa `check-levels.mjs`: si un nivel deja de poder ganarse, o le falta alguna de sus tres teclas, lo dice. Los niveles nuevos van siempre al final: el progreso de cada jugador se guarda por número de nivel. Three.js r170 (licencia MIT) está en `caps/vendor/`.

## Gremlins a Bordo (`gremlins/`)

Roguelite de supervivencia para iPhone (PWA offline, se adapta a cualquier pantalla: cerrada, abierta/tablet y horizontal). Vuelo 404: los gremlins se escaparon de la bodega y tú tienes que llegar a la cabina de mando.

- **5 zonas con jefe** (Clase Económica, Cocina, Bodega, Ala, Cabina), cada una con su peligro: turbulencia, carritos desbocados, oscuridad, viento y alarmas.
- **12 armas, 11 objetos pasivos y 12 evoluciones** (arma al máximo + su pasivo + cofre).
- **4 tripulantes** desbloqueables, **Hangar** con mejoras permanentes (Millas), **Turbulencia 0–10**, modo **Vuelo Sin Fin** y **Bitácora** de logros.
- Guardado automático al salir de la app, modo ahorro de batería (30 fps), música y efectos sintetizados, vibración.

**Instalar para el avión:** abre `https://<usuario>.github.io/Claude-games/gremlins/` en Safari *con internet*, Compartir → **Agregar a inicio**, y ábrelo una vez desde el ícono hasta ver “✅ Listo para jugar sin internet”. Después funciona en modo avión (la caché sirve primero, también con el wifi de pago del avión sin conectar). El juego trae su propia guía en el botón “📲 Instalar en tu iPhone”.

| Archivo | Rol |
|---|---|
| `gremlins/js/data.js` | Números y reglas: zonas, enemigos, jefes, armas, pasivos, personajes, Hangar. |
| `gremlins/js/texts.js` | Todos los textos del juego (historia, nombres, descripciones, logros). |
| `gremlins/js/game.js` | Simulación: oleadas, armas, proyectiles, enemigos, jefes, peligros, recogidas. |
| `gremlins/js/render.js` | Dibujo en canvas: pisos por zona, entidades, efectos, portada y viñetas. |
| `gremlins/js/art.js` | Sprites generados por código al arrancar. |
| `gremlins/js/audio.js` | Efectos y música sintetizados (Web Audio). |
| `gremlins/js/ui.js` | Menús, HUD, guardado, logros, joystick y bucle principal. |
| `gremlins/tools/icon_gremlin.py` | Script de Blender que renderiza el gremlin 3D del ícono (`make_icons.py` arma los íconos). |

Pruebas automáticas: `?bot&speed=8` juega solo; `?zone=3&zt=160` empieza en la zona 4 cerca del jefe.

## Harbor Hop (`harbor-hop/`)

Juego de vuelo pixel art en un solo archivo HTML (PWA offline). Mantén presionado para subir y suelta para planear sobre el puerto de Boston; recoge estrellas y esquiva nubes de tormenta.

- **Campaña Storm Patrol:** 9 rutas con rescates, entregas, anillos y un jefe final; medallas, Hangar de mejoras y modo Gale.
- **Arcade sin fin:** combos por estrellas seguidas (hasta x5), bonos por pasar rozando una tormenta, tormentas que se mueven más a partir de la puerta 30 y música propia.
- `index.html` es la versión instalable; `Harbor-Hop.html` es la misma versión para descargar. Los cambios van en ambos archivos y se sube la versión de caché en `sw.js`. Solo `index.html` lleva el botón «‹ Juegos» (`../juegos.js`): sale en la portada, y el marcador BEST se corre a su derecha.

## Bomblast (`bomberman/`)

Juego estilo Bomberman para iPhone, hecho como PWA (se instala en la pantalla de inicio y funciona sin conexión).

- **Aventura:** niveles infinitos, 8 tipos de enemigos, portal de salida, power-ups, combos y vidas extra. El nivel 1 enseña a jugar paso a paso (sección «tutorial» de `index.html`); se repite desde Ajustes → «Ver el tutorial».
- **Batalla:** tú contra 3 bots (fácil / normal / difícil), muerte súbita (la arena se cierra hasta que solo queda uno) y rondas a elegir.
- **Batalla con amigos, en línea:** de 2 a 4 personas, cada una en su teléfono y desde donde estén; los lugares libres los puede llenar la CPU. En «Con amigos» creas tu sala e invitas con un enlace, un código de 4 letras o un QR; no hace falta cuenta ni instalar nada. Si alguien se queda sin señal o cambia de app, la CPU juega por esa persona hasta que vuelve.
- Personajes, enemigos y escenarios esculpidos en 3D, música y efectos sintetizados, vibración háptica, joystick táctil.
- **60 cuadros por segundo:** el tablero se pinta una sola vez a la resolución de la pantalla y lo que se mueve va en otra capa cuya nitidez se adapta sola a cada teléfono (`watchPerf`). Ajustes → «Mostrar FPS» enseña cuadros por segundo y nitidez en vivo.
- **Imagen de cine:** bruma con profundidad, nubes con volumen que dan sombra, rayos de sol, fuego, humo, chispas, polvo y nieve calculados en la tarjeta gráfica, desenfoque de movimiento y una corrección de color para cada mundo.

### Instalar en el iPhone

1. Publica el repo con GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).
2. Abre `https://<usuario>.github.io/Claude-games/bomberman/` en Safari.
3. Compartir → **Agregar a inicio**.

### Probar en local

```sh
npx http-server bomberman -p 8080
```

### Arquitectura de mundos y niveles

La lógica del juego y la presentación están separadas:

| Archivo | Rol |
|---|---|
| `bomberman/js/worlds.js` | **Datos.** Cada mundo define materiales (piso, pilares, muro, ladrillos, obstáculos), iluminación, escenario exterior y reglas de niveles. `CAMPAIGN` asigna niveles a mundos. |
| `bomberman/js/levels.js` | **Lógica.** `LevelGen` genera cada nivel con una semilla (siempre el mismo diseño por nivel): distribución (`classic`, `grove`, `clearings`, `plaza`), obstáculos extra con conectividad garantizada, densidad de bloques con claros y matorrales, y la lista de enemigos. |
| `bomberman/js/board.js` | **Presentación.** `Board` pinta el mundo: todo lo estático se hornea una vez por nivel en el fondo; por frame solo dibuja bloques destructibles y luces ambientales. |
| `bomberman/js/board3d.js` | **Presentación 3D.** Diorama WebGL (Three.js) del mismo mundo y nivel: solo se re-renderiza cuando cambia el tablero; en landscape la cámara sigue al héroe moviendo un lienzo sobredimensionado por CSS (sin re-render). Si no hay WebGL se usa `board.js`. |
| `bomberman/js/forest3d.js` | **Presentación 3D.** El Bosque (mundo 1) con objetos esculpidos: pilares tallados, pilas de leña, muralla con búhos guardianes, plaza de piedra y el escenario de alrededor (arroyo con puente, campamento, setas, árboles, faroles). Reemplaza el kit procedural de `board3d.js`; si los modelos no llegan, el bosque procedural sigue funcionando. |
| `bomberman/js/desert3d.js` | **Presentación 3D.** El Desierto (mundo 2) con objetos esculpidos: pilares con discos de cerámica, cajas de jarras y de especias, muralla con zorros guardianes, estanque de mosaico y el oasis de alrededor (palmeras, dromedario, tienda, braseros, ruinas y una cabeza colosal medio enterrada). |
| `bomberman/js/snow3d.js` | **Presentación 3D.** La Nieve (mundo 3) con objetos esculpidos: pilares de pizarra con signos de hielo, bloques sacados del lago con un pez o una rama de bayas dentro (que saltan al romperlos), muralla con morsas guardianas, una plaza con un copo de hielo y runas, y alrededor un barco atrapado en un lago helado, una cabaña con la chimenea encendida, piedras rúnicas, abetos, faroles y un mamut dentro del hielo. |
| `bomberman/js/volcano3d.js` | **Presentación 3D.** El Volcán (mundo 4) con objetos esculpidos: postes de piedra volcánica con signos tallados, bloques de costra rojiza con vetas de lava, oro o amatistas, muralla de columnas de basalto con dragones guardianes, una plaza con el ojo del dragón y alrededor un lago y un río de lava, una fragua con cuernos, un nido de huevos, huesos, un tesoro y braseros. Sus texturas llevan además brillo propio, aspereza y metal. |
| `bomberman/js/air3d.js` | **Presentación 3D.** El aire. `haze` pinta una vez por nivel la bruma que crece con la distancia y se tiñe hacia el sol; `clouds` recorre en cada cuadro, a baja resolución, un volumen de ruido y saca de él nubes que se mueven con el viento, su sombra en el suelo, niebla sobre el agua o la lava y rayos de sol. Nunca tapan la zona de juego. Con el ahorro de batería se apagan. |
| `bomberman/js/spray3d.js` | **Presentación 3D.** Partículas en la tarjeta gráfica: cada chispa, llama, bocanada de humo, mota o copo se escribe una sola vez al nacer y su recorrido completo lo calcula el shader (freno, empuje del calor, gravedad con un rebote, viento). Todo son dos llamadas de dibujo. Las rápidas se estiran a lo largo de su camino, como en una cámara. |
| `bomberman/js/grade3d.js` | **Presentación 3D.** Corrección de color: sombras hacia un color, luces hacia otro, contraste y saturación por mundo. Entra en el mapeo de tonos de Three.js, así que tablero y personajes salen siempre iguales. |
| `bomberman/js/kit3d.js` | **Presentación 3D.** El taller que comparten los mundos esculpidos y los personajes: descomprime los modelos, prepara sus texturas y fusiona las piezas del escenario. |
| `bomberman/js/chars3d.js` | **Presentación 3D.** Pone a los personajes en el tablero: dónde están, hacia dónde giran, cuándo parpadean, se congelan, se queman o estallan. Mientras un modelo no llega, una figura sencilla con dos ojos ocupa su lugar; lo que no se pudo descargar se vuelve a pedir al empezar otra partida. |
| `bomberman/js/bombers3d.js` | **Presentación 3D.** El héroe y sus tres rivales (punk, ninja y rey): exploradores con casco de bomba, bufanda, mochila y botas, con esqueleto y una cara de luz dentro del visor que cambia de expresión. |
| `bomberman/js/enemies3d.js` | **Presentación 3D.** Los 8 enemigos y los 4 jefes, dos criaturas y un jefe por mundo, hechos de lo que hay en él: Hojarasca, Musgo y Rey Bomba (bosque); Escarabajo, Espíritu de arena y Escorpión (desierto); Ventisca, Geoda y Yeti (nieve); Basalto, Meteoro y Dragón (volcán). Cada uno es una sola malla con esqueleto: camina, vuela, sigue al héroe con la mirada, ataca, se congela y se carboniza. Se descargan cuando el tablero ya está en pantalla. |
| `bomberman/js/rig3d.js` | **Presentación 3D.** Lo que comparten los dos anteriores: carga del elenco, material (brillo propio, metal, barniz, hielo) y esqueletos. |
| `bomberman/models/` | Modelos y texturas del bosque (≈1.4 MB), del desierto (≈1.5 MB), de la nieve (≈1.8 MB), del volcán (≈2.3 MB), de los personajes (≈0.6 MB comprimidos) y de los enemigos (≈1.5 MB comprimidos). Los generan `forest_kit.py`, `desert_kit.py`, `snow_kit.py`, `volcano_kit.py`, `bomber_kit.py` y `enemy_kit.py`, en `bomberman/tools/`, con Blender en modo headless (`clay.py` es el taller de escultura de los cuatro últimos); las instrucciones están al inicio de cada script. `flat.webp` son fotos de esos mismos personajes para los equipos sin WebGL: las saca del juego `tools/pictures.mjs`, igual que los retratos y los íconos. |
| `bomberman/js/fx3d.js` | **Presentación 3D.** Capa ligera y transparente con bombas, explosiones y power-ups en 3D, vistos con la cámara del tablero: sombras reales del sol para personajes, bombas y cartas, marcas de suelo (hielo, arena movediza, géiseres de lava, avisos de los jefes, quemaduras que se desvanecen), onda expansiva y destellos al recoger ítems o caer un jugador. Una bomba pateada o lanzada deja estela y polvo, y los escombros se estiran con la velocidad. Sin ella se dibujan en 2D. |
| `bomberman/js/online.js` | **En línea.** La sala y la batalla compartida: el teléfono del anfitrión lleva la partida con las reglas de `index.html`; los demás le mandan lo que hace su jugador y repiten lo que les cuenta. Cada quien ve a su personaje responder al instante y su propio teléfono decide si una explosión lo alcanzó. |
| `bomberman/js/net.js` | **En línea.** Cómo se encuentran los teléfonos: entran a la sala por un servidor pequeño y abren una línea directa entre ellos (WebRTC); donde la red no la permite, el servidor pasa los mensajes. |
| `bomberman/js/qr.js` | **En línea.** Dibuja el código QR de la invitación. |
| `bomberman/server/` | **En línea.** Ese servidor (Vercel). Sus instrucciones están en `bomberman/server/README.md`. |
| `bomberman/index.html` | Reglas del juego, personajes, HUD, audio y controles. |

**Mundos:** Bosque (niveles 1–5), Desierto (6–10), Nieve (11–15) y Volcán (16–20); cada quinto nivel es un jefe y después del 20 el recorrido vuelve a empezar, más difícil. En Batalla se puede elegir el mundo (o al azar).

**Agregar un mundo nuevo:** copia una entrada de `WORLDS`, cambia colores, luz y reglas, y añade `{ from: <nivel>, world: '<id>' }` a `CAMPAIGN`. En 3D, `scene3d.theme` elige el kit de `board3d.js` (`forest`, `desert`, `snow`, `volcano`: texturas del piso, pilares y bloques, escenario, obstáculos, lámparas y partículas); un tema nuevo se agrega en `themeKit()`. Un mundo con modelos propios es un módulo que exporta `load(taller)` (ver `desert3d.js`): se añade a `MODULES` en `board3d.js`, ajusta su luz en `scene3d.sculpted` y su aire en `scene3d` (`air`, `clouds`, `flakes`, `dust`, `smoke`, `grade`), y sus archivos van en la lista `ASSETS` de `sw.js`. Se descarga antes de que haga falta; si no llega, queda el mundo procedural.

## Papel (`papel/`)

No es un juego, así que no sale en la lista: es la versión web de Papel, un lector para iPhone con aspecto de papel. Trae tres capítulos de *Don Quijote* y no pide ninguna cuenta.

Instalar: abre `https://<usuario>.github.io/Claude-games/papel/` en Safari → Compartir → **Agregar a inicio**. Se abre a pantalla completa y sin conexión. Los ajustes, los subrayados y las notas se guardan solo en ese teléfono.

La carpeta es una copia: se edita en el proyecto Papel, en `web/`, y se trae aquí entera.
