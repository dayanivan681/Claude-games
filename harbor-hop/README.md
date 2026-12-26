# Harbor Hop — Storm Patrol

The game runs with HTML, CSS and JavaScript. No packages or build step are required.

## Play and edit

Open Harbor-Hop.html in a desktop browser for the standalone game. It contains the styles, canvas art, audio synthesis and all gameplay. The game saves progress in local storage when available.

In Harbor-Hop.html, search for these names to jump to the corresponding code.

- `legs` defines the nine campaign routes, goals and connections.
- `routeMap` draws the campaign map.
- `hangar` manages upgrades.
- `launch` builds a flight.
- `patrolStep` handles campaign physics, star collection, objectives and collisions.
- `run` drives the animation loop.

## Installable iPhone version

Serve the files in this folder together over HTTPS. Open the site in Safari, use Share → Add to Home Screen, then launch the icon while online. Wait for OFFLINE READY and try reopening in Airplane Mode.

index.html contains the same game with service worker registration. sw.js handles offline caching. manifest.webmanifest and the three PNG files in icons/ define the installed app. The last script tag loads ../juegos.js, the "‹ Juegos" button back to the games list (shown on the home screen only when the game was opened from the list); the BEST bar moves aside for it. Harbor-Hop.html is also the standalone download.

To update gameplay in both versions, apply your changes to both HTML files. Increment the cache version in sw.js when publishing an update. If you change the game title, adjust the page check in sw.js too.

## Arcade scoring

- Stars collected in a row build a combo: every 10 adds x1 to star points, up to x5. Missing a star or taking a hit resets it.
- Brushing past a storm without touching it is a close call worth 20 points times the combo multiplier.
- Past gate 30 the storms start rolling up and down, a little more with every gate.
- The arcade has its own soundtrack. Its tempo follows the plane's speed, and the key rises while a shield is up.
- The results screen shows the best combo and the number of close calls.

## Controls

Hold the screen, mouse button or Space to climb. Release to glide. In Campaign, tap the lightning bolt or press B to clear storms. P pauses and M toggles sound.
