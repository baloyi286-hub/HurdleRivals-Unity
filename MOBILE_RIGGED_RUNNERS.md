# Mobile 3D runner test

The mobile test now uses the original John and Mary GLB assets in `web/public/models`. The existing simulation owns movement, collisions, controls, and jump height. Each cloned rig has its own animation mixer; missing assets fall back to the prior procedural character.

The clips cover idle, starting crouch, run/acceleration, jump/hurdle, land, both directions of push, stumble/pushed, fall, getup, victory, and defeat. Roll is included in the files but deliberately not bound to a new gameplay input (this update doesn't add mechanics).

On mobile web, post-processing is disabled and device pixel ratio capped at 1.25 to reduce GPU pressure. Desktop/TV code paths retain their previous settings. The test is not a release of the main/TV branch.

Generate updated assets with Blender 4.3: `blender -b -P generate_runners.py`. Blender sources are generated in `artwork/`; GLBs in `web/public/models/`.

Validation: TypeScript/Vite production build; GLTFLoader loaded and cloned both models, and all 13 clips were sampled with finite animated bounds. Physical device performance and full race animation polish still require testing.
