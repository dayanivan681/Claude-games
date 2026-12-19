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

Kenney, Poly Haven, Quaternius, ambientCG and mixamo.com are blocked by the cloud sessions' network policy (checked 2026-10-24); GitHub raw, PyPI and npm are reachable.
