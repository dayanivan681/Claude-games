# Claude Games

La página principal (`index.html`) enlaza a los juegos. Cada juego es una PWA independiente: se instala en la pantalla de inicio y funciona sin conexión.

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

## Bomblast (`bomberman/`)

Juego estilo Bomberman para iPhone, hecho como PWA (se instala en la pantalla de inicio y funciona sin conexión).

- **Aventura:** niveles infinitos, 8 tipos de enemigos, portal de salida, power-ups, combos y vidas extra.
- **Batalla:** tú contra 3 bots (fácil / normal / difícil), muerte súbita y rondas a elegir.
- Gráficos generados en canvas, música y efectos sintetizados, vibración háptica, joystick táctil.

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
| `bomberman/js/enemies3d.js` | **Presentación 3D.** Los 8 enemigos y los 4 jefes como modelos esculpidos con esqueleto: caminan, vuelan, parpadean, siguen al héroe con la mirada, atacan, se congelan y se carbonizan. Cada uno es una sola malla. Se descargan cuando el tablero ya está en pantalla; si no llegan, quedan los enemigos procedurales de `chars3d.js`. |
| `bomberman/models/` | Modelos y texturas del bosque (≈1.4 MB) y de los enemigos (≈1.2 MB comprimidos). Los generan `bomberman/tools/forest_kit.py` y `bomberman/tools/enemy_kit.py` con Blender en modo headless; las instrucciones están al inicio de cada script. |
| `bomberman/js/fx3d.js` | **Presentación 3D.** Capa ligera y transparente con bombas, explosiones y power-ups en 3D, vistos con la cámara del tablero: sombras reales del sol para personajes, bombas y cartas, marcas de suelo (hielo, arena movediza, géiseres de lava, avisos de los jefes, quemaduras que se desvanecen), onda expansiva y destellos al recoger ítems o caer un jugador. Sin ella se dibujan en 2D. |
| `bomberman/js/chars3d.js` | **Presentación 3D.** Personajes animados y procedurales: el héroe de Bomblast (casco de color con visor oscuro y ojos luminosos, auriculares, mecha encendida) y los rivales con la misma figura y sus accesorios. Coloca a los enemigos de `enemies3d.js` en el tablero (giro, golpes, hielo, muerte) y tiene versiones procedurales de reserva. |
| `bomberman/index.html` | Reglas del juego, personajes, HUD, audio y controles. |

**Mundos:** Bosque (niveles 1–5), Desierto (6–10), Nieve (11–15) y Volcán (16–20); cada quinto nivel es un jefe y después del 20 el recorrido vuelve a empezar, más difícil. En Batalla se puede elegir el mundo (o al azar).

**Agregar un mundo nuevo:** copia una entrada de `WORLDS`, cambia colores, luz y reglas, y añade `{ from: <nivel>, world: '<id>' }` a `CAMPAIGN`. En 3D, `scene3d.theme` elige el kit de `board3d.js` (`forest`, `desert`, `snow`, `volcano`: texturas del piso, pilares y bloques, escenario, obstáculos, lámparas y partículas); un tema nuevo se agrega en `themeKit()`. Un mundo con modelos propios se registra con `Board3D.addPack('<id>', paquete)` (ver `forest3d.js`) y ajusta su luz en `scene3d.sculpted`.
