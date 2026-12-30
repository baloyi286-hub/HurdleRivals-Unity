# Hurdle Rivals mobile cinematic venue

This is an original procedural 3D venue shared by solo and online mobile races. The stable TV renderer and the game simulation are intentionally unchanged.

## Asset and rendering design

- Oval geometry follows the existing track sampler; collision coordinates, course distances and lanes remain identical. Rubber, turf, concrete and metal each have deterministic albedo, tangent-space normal and roughness textures.
- Instanced seats, people, floodlights, railings, pennants, canopy ribs and room windows; merged static architectural surfaces, LED-style boards, finish gantry, lane numbering and start blocks. Original graphics are painted into local canvas textures. No new external asset downloads.
- The half-float sky uses an HDR sun disk and procedural layered clouds. When supported, PMREM creates a filtered image-based reflection and illumination probe. An 8-bit sky and direct lighting are available on devices without float render targets.
- PCF soft shadows follow the local athlete. Texture-based contact occlusion keeps runners, hurdles and the stands grounded even on low settings.
- The single HDR post pass combines restrained peripheral radial motion blur, filmic color grading, a subtle vignette and approximate forward atmospheric light scattering. Skin uses a small warm transmission lobe (not a full subsurface-scattering solver).
- Metal and coated surfaces reflect the HDR environment, not a costly per-frame planar mirror. Dry running surfaces are intentionally rough, not reflective like water.
- Existing skinned athlete models, animation clips and outfits remain intact. Coin and ability pickups preserve the existing collector arc; spark particles mark collection. Footfall dust, boost trails, fire embers and animated flames are visual only.

## Graphics setting

The pause/race menu includes **Auto**, **Cinematic**, and **Performance**. Auto adjusts resolution and optional effects from measured frame cadence. Cinematic prioritizes image quality; Performance retains the physical assets, sky, texture maps and contact shadows while disabling the expensive fullscreen pass and dynamic shadows. The setting persists on the device separately from career progress.

## Verification

Run `npm run build`, `npm run build:server`, `npm run test:server`, and `for f in career/*.test.mjs; do node "$f"; done`. Test the single-player and online browser flows in both portrait and landscape. Actual FPS and thermal behavior must be verified on representative physical phones; software WebGL browser runs are functionality checks, not device performance benchmarks.

Rollback branch: `stable-mobile-pre-cinematic` at `2185c8213c3ce2ddbd3b5aa14771175005de6518`.
