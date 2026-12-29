# Hurdle Rivals expanded athlete roster

Six original meshes using the John and Mary proportions, skeleton and thirteen in-place race animations. The GLBs and default portraits are committed under web/public/; the editable procedural source is here.

Use Blender 4.3+:
```sh
blender -b -P art/roster/generate_roster.py
blender -b -P art/roster/render_portraits.py
```
The first script generates Kai, Nova, Riley, Jules, Mika and Sam without overwriting John or Mary. Editable .blend files go into art/roster/blender-sources (not required in the game bundle). The second renders portraits of all eight athletes.

From web/, run `node career/roster.test.mjs` to check skins, clips, portraits, progression and distinct race opponents.
