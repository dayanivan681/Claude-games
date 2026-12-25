# Art resource index

Every external art resource used or seriously considered for a project in this repo, per the
`blender-artist` skill (.claude/skills/blender-artist/SKILL.md). Status: candidate, downloaded, tested, discarded.

| Resource / role | URL · author | Licence · attribution | Checked | Project · local path | Changes | Status |
|---|---|---|---|---|---|---|

## In-house assets (no external source)
| Asset | Made with | Project · path | Notes |
|---|---|---|---|
| Caps, the keycap snail: 10 meshes, 7,148 triangles, 7 named parts | Original character, modelled as printable solids in Claude's 3D Builds; exported with `caps/tools/build-model.mjs` | Caps · `caps/models/caps.glb` → `caps/js/caps-model.js` | Flat colours, no textures, no skeleton: `caps/js/hero.js` moves the real parts. Integrated and tested in Chromium and in Safari's engine on a Mac (2026-12-25); not yet on an iPhone |
| Bookshelf, desk, keyboard, cat, props and lettering | Code: bevelled solids with a colour per vertex, and a stroke alphabet drawn for the game | Caps · `caps/js/kit.js`, `scene.js`, `title.js`, `glyphs.js` | No external models, textures or fonts |
| Music and sound effects | Web Audio synthesis | Caps · `caps/js/sound.js` | No samples |
| App icons | Rendered from the game's own scene | Caps · `caps/icons/` | 180, 192, 512 and maskable |
| App icon: a game pad | Drawn by hand as SVG | List of games · `icons/icon.svg` → `icons/*.png` | 180, 192, 512 and maskable (drawing at 80 %) |
| 3D clay gremlin head (app icon) | Blender 5.3 (bpy), Cycles CPU, `gremlins/tools/icon_gremlin.py` + `make_icons.py` | Gremlins a Bordo · `gremlins/icons/` | Built from primitives in code; no external assets. |
| All in-game sprites (heroes, 10 enemies, 5 bosses, items) | Canvas 2D, painted by code at start (`gremlins/js/art.js`, 3.2 px/unit) | Gremlins a Bordo | Kept 2D so the whole cast shares one style and 250+ enemies stay cheap to draw. Gremlins have spots, veined ears, slit pupils, claws, per-type props and a 2-frame walk (`id` / `id_1`). |
| Bomblast bombers (hero + 3 rivals): coloured helmet, dark visor with glowing eyes, ear pods, lit fuse, jumpsuit | three.js primitives + painted visor textures (`bomberman/js/chars3d.js` makeBomber/drawFace) and Canvas 2D fallback (`bomberman/index.html` drawBomber) | Bomblast · in code | Original design that replaces the earlier hero modelled after another game's character. App icons (`bomberman/icons/`) are renders of this model (headless WebGL) over a painted starburst. The earlier Blender hero (`bomberman/models/`, `tools/rig_bomber.py`) and the glTF loader it needed were removed. |

Kenney, Poly Haven, Quaternius, ambientCG and mixamo.com are blocked by the cloud sessions' network policy (checked 2026-10-24); GitHub raw, PyPI and npm are reachable.
