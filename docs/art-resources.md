# Art resource index

Every external art resource used or seriously considered for a project in this repo, per the
`blender-artist` skill (.claude/skills/blender-artist/SKILL.md). Status: candidate, downloaded, tested, discarded.

| Resource / role | URL · author | Licence · attribution | Checked | Project · local path | Changes | Status |
|---|---|---|---|---|---|---|

## In-house assets (no external source)
| Asset | Made with | Project · path | Notes |
|---|---|---|---|
| 3D clay gremlin head (app icon) | Blender 5.3 (bpy), Cycles CPU, `gremlins/tools/icon_gremlin.py` + `make_icons.py` | Gremlins a Bordo · `gremlins/icons/` | Built from primitives in code; no external assets. |
| All in-game sprites (heroes, 10 enemies, 5 bosses, items) | Canvas 2D, painted by code at start (`gremlins/js/art.js`, 3.2 px/unit) | Gremlins a Bordo | Kept 2D so the whole cast shares one style and 250+ enemies stay cheap to draw. Gremlins have spots, veined ears, slit pupils, claws, per-type props and a 2-frame walk (`id` / `id_1`). |
| Bomblast bombers (hero + 3 rivals): coloured helmet, dark visor with glowing eyes, ear pods, lit fuse, jumpsuit | three.js primitives + painted visor textures (`bomberman/js/chars3d.js` makeBomber/drawFace) and Canvas 2D fallback (`bomberman/index.html` drawBomber) | Bomblast · in code | Original design that replaces the earlier hero modelled after another game's character. App icons (`bomberman/icons/`) are renders of this model (headless WebGL) over a painted starburst. The earlier Blender hero (`bomberman/models/`, `tools/rig_bomber.py`) and the glTF loader it needed were removed. |
| Bomblast forest kit (world 1): 17 props — carved stone pillars, log stacks and their broken pieces, border walls, owl guardians, mushrooms, boulders | Signed-distance sculpts in numpy, decimated, unwrapped and baked (colour + AO, normals) in Blender 5.3 (bpy) by `bomberman/tools/forest_kit.py` | Bomblast · `bomberman/models/` (geometry in `forest-kit.js`, four WebP textures; ≈1.4 MB) | No external assets. Trees, ferns, flowers, flagstones, stream, bridge and camp are built in code in `bomberman/js/forest3d.js`. Integrated and tested in the game (Chromium with software GL, phone/tablet/foldable sizes); not yet measured on a real phone. |
| Bomblast enemies: 8 creatures (balloon, slime, bat, spark, wraith, eye, imp, sugar skull) and 4 bosses (Rey Bomba, Escorpión, Yeti, Dragón) | Signed-distance sculpts in numpy, decimated and baked (colour + AO, normals, glow/roughness/metal) in Blender 5.3 (bpy), unwrapped with xatlas, by `bomberman/tools/enemy_kit.py`; rigged by the same script and animated in code (`bomberman/js/enemies3d.js`) | Bomblast · `bomberman/models/` (geometry and bones in `enemy-kit.js`, three WebP atlases; ≈1.2 MB compressed) | No external assets, original designs. 2.2–3.5 k triangles per enemy, 6.2–7 k per boss, 6–22 bones, one draw call each. The bat's eyes, the wraith's grin, the marigolds and the furnace glow through the finish map. Tested in the game's own engine in headless Chromium (software rendering); frame rate on a real iPhone not measured. |

Kenney, Poly Haven, Quaternius, ambientCG and mixamo.com are blocked by the cloud sessions' network policy (checked 2026-10-24); GitHub raw, PyPI and npm are reachable.
