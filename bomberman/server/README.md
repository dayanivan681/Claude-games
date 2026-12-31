# Salas de Bomblast

El punto de encuentro de las batallas en línea. Los teléfonos entran a una sala con su código y este servidor les pasa los mensajes. No guarda nada: la sala vive en memoria mientras haya alguien dentro. La batalla la lleva el teléfono del anfitrión (`../js/online.js`) y, cuando dos teléfonos logran una línea directa entre ellos (`../js/net.js`), por aquí solo pasa el saludo inicial. Si no la logran, todo el juego pasa por aquí.

| Archivo | Rol |
|---|---|
| `api/ws.js` | El servidor (Node + `ws`). El formato de los mensajes está al principio del archivo. Solo acepta conexiones desde la página del juego (`FROM`) y desde `localhost`. |
| `local.mjs` | El mismo servidor en tu computadora. |
| `vercel.json` | Cómo corre en Vercel: cada conexión dura 5 minutos como mucho; antes de eso el juego vuelve a llamar solo, sin cortar la batalla. |

Vercel puede tener varias copias del servidor encendidas a la vez, y no se conocen entre ellas: dos teléfonos de la misma sala pueden caer en copias distintas. Lo resuelve el juego, no el servidor: el anfitrión mantiene una llamada en cada copia que encuentra, y un invitado que cae donde no hay nadie espera ahí y prueba en otra. Por eso cada copia dice quién es (`en`) y cada llamada dice en cuáles ya está (`ya`).

## Probar en local

```sh
cd bomberman/server && npm install && npm start      # salas en ws://localhost:8787
npx http-server bomberman -p 8080                    # en otra terminal, desde la raíz del repo
```

Abre `http://localhost:8080/?relay=ws://localhost:8787` en dos ventanas (el parámetro `relay` solo vale en `localhost`). `LIFE=20 npm start` cuelga cada llamada a los 20 segundos, para probar la renovación.

## Publicar

Es el proyecto `bomblast-salas` de Vercel, con esta carpeta como contenido: `cd bomberman/server && npx vercel --prod`. No está conectado al repositorio: si cambias `api/ws.js`, hay que publicarlo a mano, y antes que el juego si el formato de los mensajes cambia. Su dirección va en `RELAY`, al principio de `../js/online.js`. Al abrirla en el navegador contesta cuántas salas y cuánta gente hay en ese momento.

El plan gratis alcanza para unas 180 horas al mes de una copia encendida, o sea entre 60 y 180 horas de juego según cuántas copias toquen (una sala sin batallas se cierra sola a la media hora); si se pasa, Vercel pausa el proyecto hasta el mes siguiente y solo dejan de funcionar las batallas en línea.
