# Hurdle Rivals Android TV cinematic venue — 2.3.0

The mobile cinematic stadium, surface materials, original lighting, character shading, animated flags, hazard models and particle effects are now used in TV career and local phone-controller multiplayer.

The TV-specific renderer uses one WebGL context, one simulation, 1–8 scissored camera views and at most one reusable HDR post-processing target. Motion blur, grading and approximate atmospheric scattering are isolated to each pane. Soft contact shadows appear in every view; a dynamic local sun shadow map is enabled in solo only to avoid multiplying shadow-map work by eight. Reflection lighting uses a procedural HDR environment when supported, not a planar mirror. Auto mode scales resolution and optional effects from measured frame cadence; Cinematic uses the same safety floor and Performance skips the HDR post pass. The core stadium and player assets are unchanged between modes, though dense split-screen races simplify small pickups, obstacle bevels and spectator density. Particle effects cover nearby hazards/collectibles around every participant.

The pause-menu Graphics button cycles Auto, Cinematic and Performance; it works with the remote D-pad/OK and persists separately from career saves. The phone controller mapping, local connection server, per-player simulation, start/rematch flows and layouts are not replaced.

Rollback: stable-tv-pre-cinematic at 815d3178551bcf5074cdbeec48717a77002ba529 (TV 2.2.3).
