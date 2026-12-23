# Art resource index

Every external art resource used or seriously considered for a project in this repo, per the
`blender-artist` skill (.claude/skills/blender-artist/SKILL.md). Status: candidate, downloaded, tested, discarded.

| Resource / role | URL · author | Licence · attribution | Checked | Project · local path | Changes | Status |
|---|---|---|---|---|---|---|
| three.js 0.187.0 (web 3D engine, GLTFLoader) | https://github.com/mrdoob/three.js · three.js authors | MIT (header kept in bundle) | 2026-12-22 | boda-rsvp · `v2/three.min.js` | Tree-shaken bundle (esbuild) | tested |
| Canon in D (composition, music source) | Johann Pachelbel, c. 1680 | Public domain; own synthesis, no recording used | 2026-12-22 | boda-rsvp · `tools/musica.py`, `v2/canon.mp3` | New arrangement | tested |
| Cormorant Garamond + Jost (fonts) | https://fonts.google.com · Catharsis Fonts / indestructible type* | SIL OFL 1.1 | 2026-12-22 | boda-rsvp · `v2/` (Google Fonts CSS), baked into `v2/og.jpg` | none | tested |

## In-house assets (no external source)
| Asset | Made with | Project · path | Notes |
|---|---|---|---|
| 3D clay gremlin head (app icon) | Blender 5.3 (bpy), Cycles CPU, `gremlins/tools/icon_gremlin.py` + `make_icons.py` | Gremlins a Bordo · `gremlins/icons/` | Built from primitives in code; no external assets. |
| All in-game sprites (heroes, 10 enemies, 5 bosses, items) | Canvas 2D, painted by code at start (`gremlins/js/art.js`, 3.2 px/unit) | Gremlins a Bordo | Kept 2D so the whole cast shares one style and 250+ enemies stay cheap to draw. Gremlins have spots, veined ears, slit pupils, claws, per-type props and a 2-frame walk (`id` / `id_1`). |
| Bomblast bombers (hero + 3 rivals): coloured helmet, dark visor with glowing eyes, ear pods, lit fuse, jumpsuit | three.js primitives + painted visor textures (`bomberman/js/chars3d.js` makeBomber/drawFace) and Canvas 2D fallback (`bomberman/index.html` drawBomber) | Bomblast · in code | Original design that replaces the earlier hero modelled after another game's character. App icons (`bomberman/icons/`) are renders of this model (headless WebGL) over a painted starburst. The earlier Blender hero (`bomberman/models/`, `tools/rig_bomber.py`) and the glTF loader it needed were removed. |
| Wax seal and corner bouquet (letter intro) | bpy 5.2.6, `tools/blender/carta.py` | boda-rsvp · `v2/sello.webp`, `v2/ramo.webp` | Built in code; seal lettering uses Cormorant Garamond (OFL). Tested in the page |
| Wedding islet: floral arch (roses, peony, anemone, baby's breath, eucalyptus), draped veil with bow, brass lanterns, candles, petal path, floating rocks, hearts | bpy 5.2.6 (headless, Cycles CPU), `tools/blender/islote.py` | boda-rsvp · `v2/islote.glb` (1.7 MB, quantized normals and colours), `v2/og.jpg`, `v2/islote.webp` | All geometry built in code, no external models or textures. Redone 2026-12-23; veil, lights and butterflies animated in `v2/scene.js`. Tested in headless Chromium, not on a real phone |

Kenney, Poly Haven, Quaternius, ambientCG and mixamo.com are blocked by the cloud sessions' network policy (checked 2026-10-24); GitHub raw, PyPI and npm are reachable.
