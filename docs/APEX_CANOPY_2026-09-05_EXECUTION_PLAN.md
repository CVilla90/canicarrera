00.# APEX / CANOPY — Canicarrera visual and race-direction execution plan

- Date: 2026-09-05
- Plan ID: APEX-CANOPY-20260905
- Baseline: Rolling Rivals v0.2.0-beta.1 plus the existing uncommitted beta .3 work
- Status: stage 3 export/UI verification completed on 2026-09-20; substantial F0–F7 implementation,
  F8 desktop lifecycle evidence recovered on 2026-09-22; physical-device and visual
  acceptance remain open; see CURRENT_WORK.md for evidence and next steps

September 22 continuation: recovered the completed September 20 lifecycle report
(12 checks, repeated replacements/presets, two same-session exports, recovery and
natural-cadence playback) and associated decode evidence. Added a reproducible
whole-course CPU benchmark for contact placement and shadow geometry, covering
three Circuit seeds and five legacy grammars at 30/60 fps. Current typecheck,
173 tests and production build pass. Browser evidence is historical, not a fresh
run of today's tree. No full F checkbox is newly complete; see CURRENT_WORK.md
for measurement scope and remaining visual/device acceptance.

Stage 3 completion (2026-09-20): decoded the saved 2038-frame H.264/AAC export,
validated duration and packet timestamps, and compared six decoded frames to
encoder inputs (SSIM 0.965426–0.993474). Inspected sampled opening, corner, finish
and outro images. Fixed individual PNG retrieval, 30/60 fps capture arithmetic,
and recovery metadata in the browser harness. A fresh production run passed all
11 UI/HTTP checks and completed export plus benchmark finalization automatically.
Full-motion, physical-device and lifecycle/performance gates remain outstanding;
no full F checkbox is newly complete. Historical pause notes below are superseded.

Stage 3 pause (2026-09-10): user requested an immediate graceful stop. Production
HTTP/setup/replay/clipboard/fallback checks passed. A real APEXGP04 Circuit/g=4
1080p30 Standard MP4 downloaded (2038 frames reported, 73734147 bytes, Rock audio
requested); six encoder-input PNGs and recovery metadata are saved. Harness
post-download finalization stalled. Full stream decode, encoded-frame review,
and audio verification remain pending. See CURRENT_WORK.md for the exact saved
file and restart steps. Do not resume automatically or mark any full task complete.

Stage 2 note (2026-09-10): corrected GP marble and shadow placement against actual
asphalt triangles, preserving lateral spacing and simulation outcomes. 107230
contact samples and 24 pattern continuity/coverage checks pass. Captured a 27-case
Circuit seed/preset/aspect matrix plus 390px and legacy samples (200 frames total);
reviewed comparison sheets and selected full-size frames. 224 actual texture seam/
pole checks, typecheck, 161/161 tests and production build pass. Full-motion,
production UI/HTTP, MP4, lifecycle and physical-device acceptance remain. Pause
here; the next bounded stage is production UI/share verification and an actual
audio MP4 export/decode. No full-task checkbox is newly completed.

Stage 1 note (2026-09-10): resumed at the user's request for bounded stages.
Audited implementation, reviewed saved Circuit shadow frames, and added full
column/beam support-clearance validation with four regression checks. Fresh
legacy helix frames reviewed; typecheck, 154/154 tests and production build pass.
Legacy terrain/column visual refinement, full-motion, MP4 and lifecycle gates
remain. No full-task checkbox is newly complete. Pause at this checkpoint for
the user's next stage instruction; detailed evidence is in CURRENT_WORK.md.

Pause note (2026-09-06): Circuit generation/versioned links, grounded GP venue,
personnel, patterned marbles and chase framing are implemented locally. Latest
typecheck passes; the latest full suite passed 150/150 before the final static
shadow/support changes. Sampled Edge and portrait frames were reviewed, but the
newest shadow pass and revised legacy supports still need visual review. No new
production build, encoded video or complete lifecycle gate was performed. The
user explicitly requested stopping immediately when the usage window ran out.
Do not mark F0–F8 complete or proceed to C/J/B/R. The app server is left running
for the user's requested human inspection. See CURRENT_WORK.md before resuming.

Pause note (2026-09-05): at the user's usage-window stop request, one legacy GP
fixture and the first flat-road presentation slice were saved. Typecheck,
138/138 tests, and production build pass. No visual acceptance was performed.
All full-task checkboxes remain unchecked. Resume with the road review described
in CURRENT_WORK.md before enlarging implementation scope.

Navigation: [Grand Prix tasks](#5-grand-prix-implementation-tasks) ·
[Camera](#6-cinematic-camera-and-reproducible-presentation) ·
[Jungle](#7-jungle-environment-and-connected-water) ·
[Bifurcation](#8-one-genuine-short-bifurcation) ·
[Verification](#10-verification-budgets-and-evidence) ·
[Next-session brief](#121-ready-to-use-next-session-brief)

## 0. Start here

This is the detailed implementation contract for Carlos's graphics, Grand Prix,
cinematic-camera, jungle, and short-bifurcation requests. It is intended to let a
subsequent coding assistant execute bounded tasks without reconstructing the
design conversation or making broad artistic guesses.

The current session authorizes writing this plan. It does not start implementation.
The user's intended next session is **Grand Prix first**. When asked to implement
that stage, execute F0–F8 below, including the shared marble baseline used by it,
and report its actual visual and technical results. Do not automatically continue
into every later milestone merely because this document contains instructions.
When the user authorizes the remaining work, continue with C, J, B, and R in order.
Do not require a particular model or parallel agents to execute this plan.

Read the repository's AGENTS.md and its prescribed documents first. Use this plan
for this session's product direction; older statements naming deployment as the
next task do not supersede the user's request to improve the F1-inspired track.
Code and current worktree inspection determine what is actually implemented.

### 0.1 Outcome and scope

The final experience should resemble a polished, stylized marble-racing broadcast:

1. Grand Prix reads immediately as a small purpose-built motorsport venue.
2. Marbles have attractive materials and recognizable markings at race distance.
3. The existing chase view remains the principal view, with purposeful short
   cinematic inserts and readable coverage of overtakes.
4. Jungle contains broadleaf vegetation, layered canopy, connected water features,
   and a memorable waterfall/bridge sequence.
5. One short, genuine route split is understandable in both simulation and camera
   coverage; competitors can take different routes and emerge in a different order.
6. Standalone exported video communicates the race without depending on HTML UI.
7. Replays, curation, sound, mobile budgets, and resource cleanup remain dependable.

Out of scope: real team licensing, recreating a named real circuit exactly,
operational pit stops, car physics, mandatory laps, commentary, accounts, upload
services, server rendering, deployment, editor tools, and new worlds beyond these
improvements. Decorative water does not silently become a physics surface.

### 0.2 Default design decisions

These are implementation defaults, not claims that Carlos answered the optional
art-direction question:

| Question | Default for implementation |
| --- | --- |
| Meaning of “more poly” | More resolved shapes and detail; softly faceted scenery with smooth marbles |
| Marble appearance | Opaque polished glass/enamel impression with embedded-looking patterns at Standard; optional true transmission later |
| F1 realism | Stylized venue, credible spatial relationships, fictional team colors |
| Road | Flat cross-section; gentle actual descent; no hidden vertical compression |
| Full level loop | Deferred; gravity-only simulation does not support sustained laps |
| Pit lane | A visible, unoccupied service lane; no race branch and no pit-stop mechanic |
| Camera | Chase for 75–85% of active racing; 2–3 cinematic inserts on a normal-length race |
| Jungle water | Cosmetic river, waterfall, pool, and visible bridge support |
| First bifurcation | One fork, two nearby routes, one merge; no nested branches |
| Multiplayer/user steering | None |
| Graphics quality | Standard must look complete; Light reduces detail, not identity |

User corrections override these defaults. Routine tuning within the ranges below
does not require repeated permission. A materially different simulation or product
direction should be described clearly before expanding the authorized milestone.

## 1. Baseline evidence and limitations

### 1.1 Verified during analysis

- Typecheck passed: npm.cmd run check.
- Regression suite passed: npm.cmd test, 133/133 checks.
- git diff --check passed.
- Inspected real canvas frames in isolated headless Edge at Standard quality.
- Used seed ANALYSISF1, archetype serpiente, separately with grandprix and jungla.
- Sampled at simulation times 3, 18, and 34 seconds, including countdown.
- Inspected a High-preset marble close-up and 390×844 portrait canvas.
- Sample course: total arc length 334.17511837158605 m; control-point elevation
  range 67.50825595007692 m. This is one sample, not a generator-wide statistic.
- Camera positions at t=18 differed by approximately 0.0729 m between evaluation
  at 30 Hz and 60 Hz. Marble orientation also differed. Race state was unaffected.
- No source change, build, real-device QA, full human viewing pass, or new MP4
  validation was performed during that analysis.

Temporary reference captures were saved under:

- C:/Users/carlo/AppData/Local/Temp/canicarrera-analysis-8Ww3hi/
  — grandprix-3.png, grandprix-18.png, grandprix-34.png, and matching jungla files.
- C:/Users/carlo/AppData/Local/Temp/canicarrera-analysis-WjlGR4/
  — marble-high.png and grandprix-portrait.png.

Temporary files are optional evidence and may disappear. Regenerate the baseline
using the exact seed/options above; do not treat their continued existence as a
prerequisite. Capture the original expanded spec before changing generation.

### 1.2 Confirmed causes

| Finding | Source and implication |
| --- | --- |
| Grand Prix shares the U-channel | World.ts buildChannelGeometry uses CHANNEL_ARC=1.95, and RaceScene selects it for all channel palettes |
| “Flat” currently means no decorative relief | grandprix.groundRelief=0; TerrainLayout still follows the descending spine and nominally offsets ground by 11 m |
| Existing flat-circuit test is shallow | tools/run-tests.ts checks palette fields, not surface geometry or actual grade |
| All five grammars are downhill runs | shared/generator.ts; no dedicated circuit archetype |
| Lateral motion affects collisions | RaceSim.theta and collide; do not randomly widen marble lanes as a visual flourish |
| Marbles are mostly unpatterned | RaceScene sphere geometry 24×16, single color, a separate small white pole sphere |
| High is not transparent glass | MeshPhysicalMaterial uses clearcoat; no transmission/interior |
| Jungle trees are cones | World.ts propGeometry: ConeGeometry(1, 3.4, 7) |
| F1 cast is hovering robots on plinths | Palette selects robot; Characters uses elevated trackside platforms |
| Camera smoothing depends on render cadence | updateCamera and incremental marble rotations consume presentation dt |
| UI is absent from exported pixels | Export encodes the Three.js canvas; TimingTower and StartLights are React |
| Ordinary layout protects a chase corridor | A new side/aerial camera needs additional occupancy and sightline validation |

An additional code/document discrepancy to inspect during surface QA: the current
WorldLayout shard Shape uses max(scaleX, scaleZ) for its radius, while the full-height
tilt explanation appears in the dunes branch. Documentation says tilted shard
clearance was fixed. Check the actual transformed octahedron bound rather than
assuming either the comment or historical test summary proves it. Do not silently
rewrite unrelated scenery while implementing the initial road.

### 1.3 Worktree preservation

The baseline contains intentional uncommitted edits in PLAN.md, README.md,
client/App.tsx, audio, branding, i18n, Attribution, RaceScene, World, WorldLayout,
setup/mixer UI, current/development docs, shared score/palette/spec, the browser
benchmark, and tests. client/billboard.ts is untracked baseline work.

Run git status --short and focused diffs before each milestone. Those changes are
the starting product, not debris. Do not reset, stash indiscriminately, recreate
files from HEAD, commit, push, or deploy without the relevant user instruction.

## 2. Architecture and non-negotiable contracts

### 2.1 Preserve these boundaries

- shared/ contains deterministic specification, generation, curves, simulation,
  metrics, and score. No Three.js, browser, React, or GPU state belongs there.
- Pure client layout modules may use shared vector/track data and be tested in
  Node. Three.js builders consume those layouts.
- Visual placement uses independent named cosmetic streams. Additive stream
  labels are allowed; renaming or advancing a simulation stream is not cosmetic.
- A visual preset cannot alter the spec, route choice, race time, or standings.
- All animation reads simulation/presentation time. No wall-clock flag flutter,
  incremental per-render wind, or Math.random in scene generation.
- Replacing a race disposes owned GPU resources. Shared resources are disposed
  exactly once by their owner; a traversal must not double-own them.
- Keep new Spanish/English strings together in client/i18n.ts.
- Keep custom billboards off by default, preserve their chosen text/colors/URLs,
  retain automatic outro attribution, and preserve all seven music profiles.

### 2.2 Change categories and versions

| Change | Required treatment |
| --- | --- |
| Mesh/material, prop, camera, flat display cross-section | Cosmetic; SIM_VERSION remains 1; existing expanded specs retain outcomes |
| New circuito archetype built from existing segment builders | Generator change; add versioned generation and retain old-seed routing |
| Changing an existing segment builder, slope lookup, constants, collision equations, or stepping order | Simulation change; preserve v1 dispatch and introduce a new version |
| Branch graph and branch collision/merge semantics | Versioned simulation and generator change; dedicated B milestone |
| New export overlay or presentation preference | Client presentation data, not a physics spec field |

“Same expanded spec still simulates” does not prove “old seed link reconstructs.”
Current URLs normally contain c, world, track, and music, but no generator version.
The circuit milestone must address that before altering generation selection.
Do not promise archival recovery of every historical unversioned URL: some inputs
already lost version information before this plan.

### 2.3 Proposed module boundaries

Names below are proposed new files, not existing APIs to import blindly.

| Proposed file | Owns |
| --- | --- |
| shared/circuitGenerator.ts | circuito grammar/templates using existing segment types |
| shared/raceLink.ts | Pure validated race-link/version fields; keep billboard parsing separate |
| client/scene/TrackPresentation.ts | Pure surface profile, road frame, lateral/vertical marble mapping |
| client/scene/GrandPrixLayout.ts | Pure road sections, pads, pit complex, stands, posts, visibility bounds |
| client/scene/GrandPrixWorld.ts | Three.js road/terrain/furniture builders consuming GP layout |
| client/scene/Marbles.ts | Geometry, patterns, materials, contact-shadow lifecycle |
| client/scene/PresentationTimeline.ts | Fixed-step visual poses, race observations, cached sampling |
| client/scene/CameraDirector.ts | Pure shot selection, intervals, subject policy and camera poses |
| client/scene/VisibilityLayout.ts | Reusable conservative camera/subject visibility checks |
| client/scene/JungleLayout.ts | Pure forest clusters, river/bridge/waterfall layout and bounds |
| client/scene/JungleWorld.ts | Jungle assets, instancing, deterministic water/foliage animation |
| client/scene/BroadcastOverlay.ts | Canvas-exportable leaderboard and race messages |

Keep RaceScene responsible for orchestration, not another thousand lines of props.
Do not build a general game engine or abstract every primitive. Extract only the
boundaries needed by a milestone. Preserve existing World and set-piece consumers.

### 2.4 Placement and visibility precedence

For the new GP venue:

1. Physical course and rendered road cross-section.
2. Essential grid/finish structures and pit/service footprint.
3. Terrain shoulders, embankments, and building pads.
4. Protected chase corridor and reserved optional camera sites.
5. Optional user billboards, fitting around the preceding reservations.
6. Stands, marshal posts, and ordinary venue dressing.
7. Cosmetic particles.

For jungle: existing ruin plus the new water/bridge set piece precede ordinary
foliage and billboards. Billboard layout must actually accept the new reservations;
declaring a priority in a comment does not enforce it.

If optional scenery cannot fit, relocate or omit it deterministically. Essential
GP grid, pits, and finish must fit every new circuito layout; regenerate that layout
or use a validated circuito fallback. Do not silently omit the venue's identity.
Existing exotic Grand Prix specs may use a reduced safe dressing layout.

## 3. Execution map

| Milestone | Purpose | Depends on | Completion artifact |
| --- | --- | --- | --- |
| F0–F8 | Grand Prix venue + shared marble baseline | Existing beta work | Reviewed full race and actual encoded GP video |
| C0–C5 | Reproducible cinematic direction | F surface/profile interfaces | Shot timeline and preview/export shot-parity evidence |
| J0–J5 | Layered jungle and connected water | Layout/visibility contracts; C for reveal shot | Forest/bridge/waterfall race and encoded traversal |
| B0–B6 | One genuine short route split | Stable director and replay compatibility | Versioned branch race, merge evidence, camera coverage |
| R0–R3 | Export broadcast readability and final regression | Prior stages; R0 may be advanced if authorized | Standalone readable MP4 and honest device matrix |

Each task below ends in a verifiable checkpoint. Finish its validation before
building additional dependent systems. After a material checkpoint, update
docs/CURRENT_WORK.md with task IDs, actual files, evidence, remaining risks, and the
next task. A failed visual gate is unfinished work even when tests pass.

## 4. Grand Prix: visual specification

### 4.1 Composition and materials

Target: a sunny miniature motorsport venue with a dark matte road, clean painted
markings, low red/white kerbs, green verges, purposeful service areas, and polished
marbles. Keep surfaces broad enough to read at 390 px. Use small bevels on building
edges and a few structural details; avoid a uniformly sharp cube kit.

Initial material colors, adjustable together after capture:

| Material | Initial color | Treatment |
| --- | --- | --- |
| Asphalt | #34383D | Roughness 0.85–0.95, metalness 0; subtle low-contrast grain |
| White paint | #E9E7DE | Slightly warm; no emissive glow |
| Kerb red | #D6333C | Saturated but not neon |
| Grass | #63784A | 2–3 related patches, restrained contrast |
| Runoff/gravel | #B6AD91 | Matte, subtle grain, bounded outside relevant turns |
| Concrete | #A7AAA5 | Distinct from asphalt and white paint |
| Barrier/steel | #606B73 | Controlled highlights; no mirror surfaces |
| Marshal clothing | #E87525 | Readable orange with small pale helmet/vest details |

Tune lighting as a system: key direction, hemisphere fill, environment gain,
exposure, then material values. Do not compensate for overly strong fill by making
every material almost black. Preserve marble hue separation in sunlight and shade.
Do not add full-scene SSAO or many dynamic shadow-casting lights in the first slice.

### 4.2 Initial scale sheet

One world unit remains one simulation metre. Marble radius stays 0.34.
These are starting art dimensions, not physical F1 circuit measurements.

| Element | Initial dimensions |
| --- | --- |
| Road width | 2.6 m, half-width 1.3 m |
| Road slab thickness | 0.10–0.16 m |
| White edge line | 0.035–0.055 m wide |
| Kerb | 0.22–0.30 m wide, 0.025–0.05 m above asphalt |
| Grass/shoulder band | 0.45–0.90 m beyond kerb, enlarged at pads |
| Barrier | 0.30–0.55 m high, outside shoulders/runoff |
| Stylized person | 1.1–1.4 m high, feet on a visible pad |
| Pit lane | 1.4–1.8 m wide, separated by a 0.12–0.20 m pit wall |
| Garage bay | 2.4–3.0 m long along course, 2.0–2.8 m deep, 1.6–2.0 m high |
| Pit complex | 4–6 bays, 14–22 m along course |
| Grandstand | 6–12 m long, 2.5–4.0 m deep, 3–5 tiers; total height 2–3.5 m |
| Start gantry underside | At least actual countdown/chase camera clearance + 0.5 m |

The road may look wider than the race's two-lane occupied band. Do not increase
theta, marbleRadius, tubeRadius, or lateral scale to fill it. Those fields affect
collisions. Tune the road width and camera instead.

### 4.3 Readable venue beats

Opening: grid paint, five red lights, garage doors, pit wall, crew, roofed stand.
Middle: contrasting corner geometry, low kerbs, runoff on corner outsides, marshal
post, a few service details. Finish: stripe, gantry, flag official, small spectator
area, then existing attribution outro.

The current race is an open run, so starting and finishing facilities need not
occupy the same physical location. Do not claim laps or force an unsafe connection
between endpoints. Avoid endless evenly spaced rings and rows of identical boxes.
Ambient confetti should be removed from GP racing; reserve confetti for the finish.

## 5. Grand Prix implementation tasks

### F0 — Freeze evidence and legacy behavior

Read: generator.ts, spec.ts, sim.ts, track.ts, RaceScene.ts, World.ts,
TerrainLayout.ts, WorldLayout.ts, Characters.ts, setup/link paths, current tests.

Actions:

1. Inspect focused baseline diffs before any edits.
2. Save expanded v3 specs and expected finish order/times for ANALYSISF1 in
   grandprix/serpiente, plus representative orbit, jungle, glacier, and desert
   cases. Add fixtures under tools/fixtures/ through ordinary file edits.
3. Record same-seed generation with no constraints, palette-only, archetype-only,
   and both constraints. Optional meta draws currently depend on supplied options;
   capture these combinations instead of assuming all resolve equivalently.
4. Capture baseline landscape and portrait frames, full-race duration, and renderer
   cost on the actual loaded scene. Keep a short evidence manifest with seed,
   expanded spec, preset, aspect, times, renderer/GPU and capture method.
5. Run the standard verification once if the baseline has changed since analysis.
   Existing passing results may be cited with their date; do not claim fresh runs.

Done: reproducible visual and outcome references exist; no product behavior changed.

### F1 — Add a genuine circuit grammar with bounded grades

Files: shared/circuitGenerator.ts (new), shared/generator.ts, shared/spec.ts,
generator/version fixtures and tests. Keep existing segment builders unchanged.

Use the new archetype ID circuito, ES “Circuito”, EN “Circuit”.
It is independent from world/palette and can be rendered in any existing world.
Define a LegacyArchetypeName union for the five old values when needed. Update
exhaustive label/grammar maps and test matrices deliberately; do not blindly run
the new ID through a legacy grammar table or weaken existing assertions to compile.

Build a small library of three validated open layouts from ramp, sweep, chicane,
hairpin, and runout. The first must be hand-tuned to look good; seeded variations
follow after that silhouette is accepted. New circuito layouts exclude spiral,
plunge, roller, closed loops, and geometric branch crossings.

Suggested order for the first layout:

1. 22–30 m opening straight, including grid/pit-complex reservation.
2. 60–100 degree sweep, radius 10–16 m.
3. 14–22 m straight.
4. One readable chicane, 24–34 m long, swing initially 1.8–2.6 m.
5. 100–180 degree turn, radius 9–14 m.
6. 16–24 m straight and an opposite-direction sweep.
7. 24–34 m finish/runout with sufficient braking space after finishS.

These dimensions are a starting search region. Compute actual arc lengths from
buildTrack; do not estimate speed or slope from horizontal length alone.
Target course length 160–240 m and typical grade 0.055–0.10 drop/path.
Allow the launch section initially 0.10–0.14; target sampled maximum
abs(tangent.y) <= 0.16, including spline transitions. Target total drop <=24 m.
The existing sample's 67.5 m drop must visibly decrease in the new default layout.

Validate and tune with the existing simulator:

- Begin with unchanged marble trait distributions and all PHYSICS constants.
- Test at least 100 fixed candidate seeds across the three layout templates.
- Every accepted candidate must finish all eight marbles.
- Target at least 90% of raw candidates in the existing 38–82 s window and curated
  winners predominantly inside 46–72 s. Report actual rates.
- Preserve useful lead changes; compare curated scores and runaway frequency to
  the baseline. The current scorer does not hard-reject every out-of-band race.
- Adjust course length first, then bounded actual grades, then template geometry.
  Do not secretly increase wander, add thrust, suppress timeouts, lower drag, or
  change the global scorer to make this milestone pass.
- If the target cannot be met inside those ranges, record measured alternatives.
  A modest documented adjustment to template length/grade is preferable to a hidden
  physics change; do not claim a level circuit if its grade returns to chute values.

Clearance must include the new wider road and verges. Existing selfIntersects
protects a roughly 1 m-radius tube and is not proof that wider road strips fit.
Validate nonadjacent road/shoulder footprints at dense samples, outer turn edges,
smooth joins, and reserved venue pads. Reject overlapping circuit candidates.
Keep local neighbors out of nonlocal intersection tests by declared segment/arc
adjacency, without exempting distant portions of the same hairpin.

The deterministic fallback must be a validated circuito template. Do not fall back
to descenso while leaving the spec and UI labelled circuito.

Done: three valid templates, bounded generation, honest curation measurements, and
unchanged outcomes for every legacy fixture under the unchanged v1 simulator.

### F2 — Version generation and integrate selection/share links

Files: shared/spec.ts, generator.ts, shared/raceLink.ts (new), shared/api.ts,
server/routes.ts, client/lib/api.ts, App.tsx, RaceSetupPanel.tsx, i18n.ts.

Use GeneratorVersion = 3 | 4 for the versions this milestone can reconstruct.
Use the property generator on GenerateOptions and CreateRaceRequest, matching the
existing RaceSpec.generator field; map that property to URL query g. Keep the
simulation version in RaceSpec.version. Reject invalid provided values at runtime;
a TypeScript union alone does not validate JSON or URL input.

Default policy:

1. Preserve the current v3 generation path, including ordered world/archetype
   arrays, meta draw behavior, retries, and marble RNG consumption.
2. Introduce GENERATOR_VERSION 4 for the new generation dispatcher. Add an optional
   validated generator version to generation/API requests.
3. Keep the five legacy archetypes in their existing order for legacy selection;
   do not let appending circuito alter v3 Object.keys/meta.pick behavior.
4. New unseeded races use v4. Explicit seeded requests without a version use the
   current pre-plan v3 behavior. New copied URLs always include g=4 (or the actual
   spec.generator). Legacy explicit specs bypass generation as before.
5. Parse only supported versions; explicitly unsupported provided versions should
   produce an actionable error, not a silently different race. Server and local
   fallback must agree. Refactor broad API fallback if necessary so invalid
   version requests do not silently become random local races.
6. For URLs with c and no g, retain v3 reconstruction. This preserves the current
   baseline, not unknowable pre-v3 provenance. Document that limitation.
7. Validate v3+circuito as incompatible. A new circuito choice produces a v4 URL.
8. Add circuito to the selectable track list. Selecting Grand Prix in manual setup
   while the track remains unset preselects Circuit visibly. Respect an explicitly
   chosen legacy archetype. Keep Random available as an explicit choice.
9. Resolve the paired GP/Circuit choice in setup/request configuration, not by
   allowing a palette to alter hidden physics inputs inside the simulator.
10. Fully random races can initially keep the existing world/archetype distribution;
    the new venue is directly accessible from setup. If later adding curated
    world/track pairing, make it an explicit v4 request-selection rule with tests.

F1/F2 form one integration checkpoint: F1 may develop new templates privately,
but do not change the public default generator before F2's version dispatcher and
link handling exist. Add a dispatcher skeleton alongside the archetype if required
to keep intermediate code type-safe. Legacy fixtures remain executable throughout.

Do not introduce a version selector in the product UI. Versions belong in wire
contracts and links, not in the race setup flow.

Test seeded and unseeded server requests, local API-unavailable fallback, copied
links, page reload, r-based replay, music/billboard retention, and invalid fields.
Run at least one server/local comparison of identical explicit options.

Done: Grand Prix with Circuit is easy to select; existing explicit choices remain
honest; links reproduce the intended generation; old expanded specs still replay.

### F3 — Introduce a flat road presentation profile

Files: TrackPresentation.ts (new), GrandPrixWorld.ts (new), RaceScene.ts,
shared/palette.ts; pure geometry/contact tests.

Add a road style distinct from channel/tube, selected for Grand Prix. Do not replace
the channel builder globally. Existing Grand Prix specs also receive the flat
cross-section, while preserving their original longitudinal curve and outcomes.

Define a pure frame derived from track.table.frameAt(s):

```text
up = -frame.d
roadCentre = frame.p + frame.d * track.tubeRadius
lateralRadius = track.tubeRadius - PHYSICS.marbleRadius - 0.05
lateral = lateralRadius * sim.theta(marbleId)
marbleCentre = roadCentre + up * (marbleRadius + contactGap)
                            + frame.side * lateral
contactGap = 0.005 initially
```

Use linear theta-to-lateral mapping for the flat profile because the existing
collision approximation uses abs(thetaA-thetaB)*lateralRadius. Do not substitute
sin(theta) here, widen the occupied band, or modify theta itself. Preserve the
existing trigonometric mapping exactly for channel/tube worlds.

Expose a surface-frame/position API used by marble rendering, contact shadows,
camera targets, grid/finish placement, and venue geometry. Do not duplicate offsets
in five modules. RaceSim.position still describes the v1 simulation representation;
document that the new method is a presentation mapping. Do not change shared
position semantics without auditing every consumer.

Road construction:

- Sample by arc length at <=0.5 m initially, with tighter subdivision if turn error
  exceeds 0.015 m. This is renderer sampling; never modify ARC_SAMPLES.
- Sweep a flat ribbon with shared vertices and consistent normals/UVs; verify
  winding from above and below. Add visible slab edges only where needed.
- Compute UVs in world/arc metres, not one stretched texture per full course.
- Place low kerbs beside asphalt, matching local frame orientation.
- Paint edge lines on the road with a tiny deliberate depth bias; no z-fighting.
- First use simple continuous kerbs if needed; final circuit kerbs emphasize
  corners and have quiet straights. No tall red/white wall around the racing band.
- Replace GP torus section rings with subtle corner markers/boards.
- Align finish stripe to track.finishS, not to a visually convenient nearby point.

Assertions: every marble rests one radius above its sampled road; all theta extremes
fit within the asphalt margin; profiles produce finite orthonormal frames; new road
has no accidental backface holes, twisted quads, or sharp width collapse at bends.

Done: a plain GP road with correctly seated marbles looks flat from side, chase,
and overhead views. No pits or decorative details are needed to pass this gate.

### F4 — Ground the road and reserve the venue

Files: GrandPrixLayout.ts / GrandPrixWorld.ts, VisibilityLayout.ts where needed,
World.ts orchestration, attribution integration. Preserve old TerrainLayout
behavior for other worlds.

Do not lower the old terrain-clearance constant globally: the existing 5.5 m
contract protects other biomes and folded tracks. GP needs a different terrain
representation near the road.

Preferred construction:

1. Generate asphalt, kerb edge, shoulder, and near-ground bands from the same dense
   road frames. Shared boundary vertices eliminate a hovering-road gap.
2. Beyond the shoulder, grade into broad land patches. Use a coarse distant
   heightfield only after the near-road connection is continuous.
3. Place the pit and stand pads on declared locally graded surfaces with explicit
   top heights and full footprints. Validate all footprint corners, not just
   the building's centre against an analytical height function.
4. Exclude coarse ground triangles beneath the near-road corridor or conservatively
   clamp them below the local lowest road surface. Prove actual triangle clearance,
   not merely heightAt at the centreline.
5. Blend/cover patch seams with matching boundary positions and restrained material
   transitions. No dark cracks, steep spikes, or overlapping coplanar planes.

For existing steep/folded GP specs, terrace local shoulders and use embankments or
short supported crossings where required. Check against the lowest nearby road.
Do not raise a global ground plane into a lower branch. Such legacy layouts remain
steep by design; the new Circuit option delivers the gentler venue.

Layout data must serialize: surface samples, road bounds, candidate landmark
intervals, building/stand pads, object bounds, camera reservations, and exclusions.
Own every prop's full transformed geometry bound, including roof overhangs,
arms/flags through their animated extrema, poles, and lights.

Reserve the opening 22–30 m for grid/pit identity. Evaluate its actual local tangent
and grade; garage rows may follow stepped pads rather than floating over a sloped
rectangle. Large terrain adjustments must not occlude another course section.

Done: road meets terrain; pads support their full buildings; a full course traversal
has no buried track or unexplained suspension; scenery layout is deterministic.

### F5 — Build the recognizable venue kit

Files: GrandPrixWorld.ts plus a focused GrandPrixCharacters.ts if useful;
GrandPrixLayout.ts owns placement and all bounds.

Build in this order, inspecting a frame after each group:

1. Grid and start lights: visible boxes matching actual starting marble positions,
   five lamp groups linked to COUNTDOWN, lights extinguish at the go event.
2. Pit complex: contiguous 4–6 garage bays with door recesses, roof fascia, pit wall,
   service lane, 2–3 equipment shapes per occupied bay, and crew. Use fictional
   colors. Keep marble racing out of that lane.
3. Main grandstand opposite or diagonally facing pits: stepped rows, roof,
   support posts, aisle breaks, simple crowd clusters. Orient toward the race.
4. Corner dressing: runoff on the outside of meaningful turns, appropriately
   scaled barriers beyond it, marshal posts at two or three readable locations.
5. Finish: painted stripe, compact gantry, a flag official, finish spectator pocket.
6. Secondary details: a control-room window band, short fence stretches, light poles,
   and two or three readable corner/distance boards. Avoid repeated microtext.

GP humans should have a clear head/body/limb silhouette, helmet/cap, and color-coded
role. Reuse procedural workshop geometry where useful, but do not merely recolor
hovering robots and call them marshals. Feet meet pads; no tall circular plinths.

Motion: deterministic idle/cheer, restrained flag flutter, no crowd hopping into
the camera. Chequered flag begins as the winner approaches/crosses finishS and
continues during the finish sequence. Marshal warning flags remain stowed unless
a supported race state gives them meaning. Decorative pennants are separate.

Remove Grand Prix's ongoing confetti motes. Finish celebration remains driven by
race time. Do not scatter pit equipment or grandstands uniformly along the track.

Done: opening, mid-corner, and finish screenshots read as a motorsport venue
without captions, and all animated extrema clear road and camera reservations.

### F6 — Shared marble baseline and contact lighting

Files: Marbles.ts, RaceScene.ts, render/presets.ts, render/environment.ts only
where measured tuning warrants it. Keep marble appearance independent of physics.

1. Extract mesh/material lifecycle without changing outcomes.
2. Replace the white bump with color-integrated markings.
3. Build at least three pattern families: a sweeping ribbon/swirl, two curved
   bands, and a cat's-eye-like central motif. Assign deterministic variants using
   seed + marble ID + a new cosmetic label. Retain the spec's dominant hue.
4. Default technique: small procedural CanvasTexture maps generated once per
   race/material, or a measured equivalent procedural shader. No network texture
   fetch, remote font, or live cube camera per marble.
5. Make pattern seams and poles intentional: use direction-based patterns or
   periodic longitude functions, and fade/continue features cleanly at poles.
   A straight seam rotating across the hero shot fails.
6. Initial geometry levels: Light 24×16; Standard 40×24; High/Ultra 64×40.
   Share geometry by tier; do not allocate a separate sphere per racer.
7. Start with 256×128 pattern textures for Light, 512×256 for Standard/High.
   Increase only if close-up evidence justifies it; set color space correctly.
8. Standard material: nonmetallic/near-nonmetallic base, roughness 0.16–0.24,
   controlled clearcoat if measured affordable, low emissive contribution.
   Higher presets may lower roughness to 0.08–0.14 and refine highlights.
9. Keep true refraction/transmission optional and deferred until the opaque
   patterned version passes readability and performance. Do not describe an
   opaque clearcoat shader as physically transparent glass.
10. Add one shared soft contact-shadow texture/material, instanced across marbles.
    GP shadows project to the flat road frame; channel shadows must conform to the
    actual local curved contact surface or remain disabled until correct.
    No floating black squares, shadows bleeding across gaps, or depth fighting.

The same ID should keep its dominant color and pattern when presets change.
Light may simplify reflections; it must not remove every identifying marking.

For F6 the legacy incremental spin can remain temporarily, with its known cadence
limitation explicitly recorded. C0 must fix orientation before close cinematic
shots are considered export-parity complete. Never alter simulated spin to fake it.

Done: race-distance and close-up views show smooth, distinct, patterned marbles;
rotation is visible; contact feels grounded; all original worlds still render.

### F7 — Integrate camera framing and lifecycle for GP

Keep the current chase as the sole active-race director in this milestone.
Use the new presentation surface to target actual marble centres rather than the
old empty tube axis. Tune height/trail slightly if needed; preserve track-local up.
Do not build the whole cinematic director during the F1 venue work.

Check countdown, launch, closest front-two battle, tightest corner, first finish,
last finish, and outro. Portrait framing must keep the main contenders visible;
avoid filling the upper half with empty sky while racers fall below the bottom.

Extend load/restart/context-restore/dispose to all new resources and presentation
options. The same spec/preset must rebuild the same venue, materials, and markings.
Preset switches must not lose billboards, reset the race, or change camera target.
If resource detail changes by preset, rebuild only owned visual resources.

Done: normal app setup/replay/export integration works, not only a debug scene.

### F8 — Grand Prix completion gate

Required automated checks:

- npm.cmd run check; npm.cmd test; npm.cmd run build; git diff --check.
- All saved v1 outcomes unchanged; v3 generation/link fixtures remain reproducible.
- New circuito seed matrix, geometry clearance, road contact and layout bounds pass.
- Test server/local link reconstruction and existing billboard/music options.
- Replace the misleading palette-only “flat circuit” claim with tests named for
  what they prove plus real road-profile and grade assertions.

Required visual/encoded checks:

- One complete foreground Grand Prix/Circuit race at Standard.
- At least three new Circuit seeds with opening, corner, and finish frames.
- Existing ANALYSISF1/serpiente/GP plus one helice and one acantilado GP replay:
  no terrain burial and unchanged race outcomes, though the old course stays steep.
- 390×844 and 320 px portrait, landscape, and a normal desktop aspect.
- Real UI-generated MP4 at 1080p30 Standard with audio; decode complete video/audio
  when a decoder is available; extract start, pit, corner, and finish frames.
- Light/Standard/High captures of the same new race; Light still has pits,
  marshals, road paint, and marble patterns.
- Repeated load/restart/preset-switch checks with stable resource counts.

Do not mark Grand Prix complete if any of these remain: deep U-road, upright kerbs,
main road hovering over empty grass, random scattered stand blocks, floating rings,
robot-plinth staff, unreadable near-black road, unpatterned hero marbles, or scenery
covering the leading battle. Document genuine device/tool limitations separately;
do not substitute a headless screenshot for a human full-race viewing claim.

The next session should stop with F0–F8 reviewed and a concrete handoff. The C/J/B/R
tasks below are the subsequent execution contract, not automatic next-session scope.

## 6. Cinematic camera and reproducible presentation

### C0 — Establish a canonical visual timeline

Files: PresentationTimeline.ts, RaceScene.ts, App.tsx, exportRace.ts,
pure timeline tests. Read current audio pre-simulation and export subframe behavior.

Current problem: camera lerps, incremental marble quaternion rotation, motes, and
confetti integrate per rendered frame. Exponential smoothing only composes exactly
under subdivision when the target is constant; race targets move. The analysis
measured the discrepancy, so do not retain the old claim of exact equivalence.

Implementation approach:

1. Generate one presentation trace for the selected expanded spec, using the
   existing simulator at PHYSICS.dt=1/120. Do not collect/render all 20 curation
   candidates. Keep this client-side unless a pure shared event summary suffices.
2. At each canonical tick, record or derive the marble positions, spin/orientation,
   standings, relevant event markers, and potential camera targets. Use total
   ordering and stable IDs. Reuse the existing audio/duration simulation where
   possible; avoid retaining multiple complete copies of the same trace.
3. Integrate visual rolling orientation at this canonical tick, including changes
   of track direction. This integration affects a presentation quaternion only.
   Do not change RaceSim spin, momentum, RNG, or collision state.
4. Construct camera poses at the same canonical ticks from the selected shot plan.
   Damping belongs here, never inside the render-frame callback.
5. samplePresentation(time, aspect) reads/interpolates bounded arrays; linear
   interpolation for positions, shortest-path normalized quaternion interpolation
   for orientations. No interpolation across a camera cut.
6. Evaluate wind/water/flags directly from time. Confetti particle position should
   be initialPosition + initialVelocity*age + 0.5*gravity*age², using exact event
   birth time. Motes use deterministic initial position plus drift*time and modular
   wrapping; do not advance them once for every rendered subframe.
7. Clamp before countdown and after outro; seeking backward samples the existing
   trace instead of advancing a forward-only sim backward.
8. Restart and context restoration reuse/rebuild the same timeline; expose a small
   debug sample method for verification without depending on private members.

Target incremental CPU trace memory <=8 MiB for the current eight-marble maximum
duration, including camera/pose arrays. Calculate typed-array bytes explicitly.
Use bounded allocation from COUNTDOWN + PHYSICS.maxRaceSeconds + OUTRO with a
one-tick margin. Event lists retain their existing bounds.
If the first layout exceeds this, store canonical quaternions and compact state,
derive redundant world positions, or lower stored observation frequency with
tested interpolation. Do not store thousands of independent JS object graphs.

Tests: identical samples at identical times after regular/ragged playback,
30/60/120 fps export, arbitrary forward/backward sample queries, restart, and
subframe accumulation. Compare both camera and marble poses with a small numerical
tolerance (initially position 1e-5 m, quaternion angular error 1e-5 rad on one engine).
Cross-engine pixels need not be byte-identical; race determinism remains required.

Done: presentation pose no longer depends on how many frames were rendered.

### C1 — Define shot vocabulary and pure plan data

Files: CameraDirector.ts, TrackPresentation.ts, VisibilityLayout.ts.

Suggested serializable contract:

```ts
type ShotKind = 'chase' | 'side' | 'aerial' | 'trackside';
interface Shot {
  id: string;
  kind: ShotKind;
  startTime: number; // includes COUNTDOWN
  endTime: number;   // exclusive, except final timeline endpoint
  subjectIds: number[];
  anchorS?: number;
  side?: -1 | 1;
  cameraPathId?: string;
  reason: 'default' | 'battle' | 'landmark' | 'split' | 'merge';
}
```

Keep three distinct concepts: standings leader, current shot subjects, and camera
pose. A standings change does not automatically replace every shot's target.

Initial framing ranges are in marble-world metres:

| Shot | Camera placement | Framing intention |
| --- | --- | --- |
| Chase | Behind principal subject 7–10 m; 3.0–4.4 m local-up | Familiar racing view, tighten moderately for close battles |
| Side | 3–5 m sideways, 1.0–1.8 m above road, moving with battle centre | Two leading marbles and a readable stretch of track |
| Aerial | 8–14 m local-up, slightly trailing | One corner sequence or both short branches |
| Trackside | Fixed safe point 3–6 m outside road, 1.2–2.5 m above its pad | Pan as pack enters/passes; never inside barriers |

Initial vertical FOV: chase 50–60 degrees; side 38–48; aerial 45–55;
trackside 32–45. These ranges are tuning defaults, not mandatory zoom animation.
Keep a stable horizon and avoid repeated full orbits.

The camera may change which side is safe between shots. Preserve screen direction
within a shot. Use aerial/chase to reestablish geography if switching the visible
side would make an overtake confusing.

### C2 — Select shots around race events

Use the pre-simulation's actual observations. The existing overtake event is based
on sampled leadership metrics and is not a complete trace of every position swap;
inspect its semantics. Derive a dedicated battle observation from the canonical
trace rather than treating every event as a full positional overtake.

Selection policy:

1. Countdown keeps the existing opening arc, adjusted for GP's actual grid.
2. Protect the first 5 s after lights-out from cinematic cuts.
3. Protect the final 5 s before the first finish through the decisive finish.
4. Search for useful battle windows, landmark approaches, and safe camera sites.
5. Schedule 2–3 inserts on a normal 46–72 s race, each initially 3–4 s.
6. Total non-chase time targets 15–25% of active racing. Short races use fewer
   inserts; no unsafe shot is forced to fill a quota.
7. Require at least 6 s of chase between ordinary inserts, minimum 2.5 s per insert,
   and maximum 5 s unless a branch overview must cover the whole split.
8. Schedule a battle shot about 0.7–1.0 s before a known pass and retain it at least
   0.7 s afterward. Include both participants throughout.
9. Prefer one side shot, one elevated reveal, and at most one trackside shot.
   Do not alternate angle types mechanically on a fixed timer.
10. Score candidate composition/visibility, then use a stable cosmetic tie-breaker.
    Same spec and presentation version selects the same intervals and subjects.

Do not drive camera cuts from musical genre: changing music should not unexpectedly
re-edit the race. Sound may accent existing race moments independently.

### C3 — Validate cameras, sightlines, and aspect ratios

Camera occupancy and subject visibility are separate tests. A camera can clear a
tree while the tree hides the leader.

For every candidate shot:

- Check the full swept camera path against terrain and expanded prop/set-piece
  bounds. Include near-plane corners, not only the optical centre.
- Sample at least 20 Hz and conservatively expand for motion between samples.
- Check rays/cones to each principal marble and projected marble bounds.
- In a leading battle, both contenders fit inside a central safe frame, initially
  NDC x/y within +/-0.85. Permit other pack members outside it.
- Ensure the road beneath the subjects remains visible; an unobstructed colored
  dot against the sky is not sufficient context.
- Use a deterministic adjustment order: modestly increase distance, increase
  elevation within bounds, choose the opposite safe side, then reject the shot.
- Recheck terrain/sightlines after each adjustment.
- Reject side/aerial views inside mines, caves, or ruins when the authored envelope
  cannot support them. Existing chase-compatible passages remain protected.

Design candidates for 16:9, approximately 4:3, and portrait 9:16. Camera distance
may adapt to aspect using the same shot identity and time interval. Prefer candidates
safe in all supported aspect classes; if an aspect needs chase fallback, determine
that before playback and record it. At the same aspect, preview/export must agree.
Different aspects may frame the same subjects differently.

### C4 — Integrate cuts and shutter behavior

Switch between distant positions using a deliberate cut. Smooth movement within
a shot; do not lerp the camera through buildings to reach another site.

Half-open intervals define exactly which shot owns a boundary. When an export
shutter interval crosses a cut, evaluate one shot for that encoded frame and
clamp/resample its shutter samples within that shot. Renormalize weights. Never
average a trackside and aerial frame into a ghosted blend.

Preserve frame count, timestamp ordering, and the existing encoder backpressure.
Do not mutate RaceSim backward when sampling a cut or shutter. Choose the policy
once, document it, and test it at cuts lying both on and between 30/60 fps boundaries.

Expose the active shot ID and subjects in development diagnostics. Avoid displaying
debug camera terminology in the product's normal flow.

### C5 — Camera completion gate

- Pose-parity tests, deterministic shot plan, protected start/finish windows.
- Watch at least six races: GP/circuit, GP/legacy, jungle, glacier cave, desert mine,
  and an orbit helix. Include close and widely spread fields.
- Inspect every cut in one 30 fps and one 60 fps MP4.
- Inspect High/Ultra motion blur at a cut; zero cross-shot ghosting.
- All alternate shots keep their intended contenders and avoid terrain/prop overlap.
- Portrait remains readable; no rapid cut oscillation when first and second swap.
- Replays, context rebuilds, capability probes and exports reset/sample correctly.

## 7. Jungle environment and connected water

### J0 — Establish jungle silhouette and placement contracts

Files: JungleLayout.ts, JungleWorld.ts, World.ts integration, WorldLayout.ts
where shared bounds genuinely apply. Retain existing jungle ruin selection.

Visual target: lush stylized tropical forest in daylight, with light on broad leaf
clusters, darker receding canopy, visible trunks, damp earth, stone, and turquoise
or olive water appropriate to the lighting. No black field of conifer cones.

Initial vegetation kit:

| Layer | Geometry | Placement |
| --- | --- | --- |
| Canopy trees | 2–3 irregular crown clusters, visible forked trunk, broad silhouette | Forest masses and selected near-track specimens |
| Palms | Curved/slanted trunk with 5–7 broad fronds | Water edges and openings; secondary species |
| Broadleaf midstory | 3–5 large shaped leaves, varied heights | Cluster beneath canopy and around clearings |
| Ferns | Low radial leaf fans | Selected near-road/river patches |
| Ground detail | Roots, rounded rocks, fallen logs, restrained flowers | Focal pockets; avoid evenly covering every square metre |

Create at least three reusable canopy silhouettes and two trunk variants. Variation
uses seed-derived rotation, scale, crown offset, and a limited related color set.
Do not create new geometry/material per tree. Use explicit crown/leaf/lean bounds.

Ordinary close foliage should frame the racing view, with leaves outside the
validated sightline volume. Do not simply reduce the existing 7.5 m exclusion
globally to create density. Use a separate low-plant placement category with full
3D height bounds and camera tests if safe closer planting is needed.

### J1 — Populate layered forest without whole-world overdraw

Partition vegetation into spatial chunks, initially 24–40 m across. Each species/
material per chunk may be instanced separately so off-screen forest can be culled.
Set instance bounding volumes correctly after matrices are populated.

Use a density field with forest masses, clearings, river banks, and ruin approaches.
Draw populations from canonical seeded candidate sets. Lower presets retain a stable
subset, so a tree does not become a different tree when quality changes.

Initial whole-course count targets, to tune against visibility/performance:

| Component | Light | Standard | High/Ultra |
| --- | --- | --- | --- |
| Canopy trees | 90–130 | 150–220 | Same principal trees; richer crowns |
| Palms/midstory clusters | 30–50 | 60–100 | 90–140 |
| Near-detail patches | 25–40 | 60–100 | 100–150 |

These are upper design ranges, not a promise all instances are visible simultaneously.
Select safe placements before increasing density. The geometry/material budgets in
section 10 take precedence over counts.

Prefer opaque low-poly leaves for the initial kit. If alpha-cutout cards are needed,
bound overdraw, avoid huge overlapping transparent planes, and verify sorting from
all director angles. Do not introduce expensive per-leaf physics.

Done: a still frame reads as tropical forest before water or fog effects are added.

### J2 — Author a coherent river/waterfall/bridge layout

Add one WaterFeatureLayout with serializable:

- Source/river polyline and width/depth samples.
- Bank surfaces and foliage exclusion.
- Waterfall lip, falling sheet, pool, outflow, cliff bounds.
- Optional track crossing interval, bridge deck/support bounds.
- Camera approach/reveal intervals, sightline reservations, mist bounds.
- Asset/terrain bounds and deterministic seed label.

Start with a candidate interval on a safe straight or broad sweep away from grid,
finish, and the existing ruin. Feature dimensions start at:

- River width 3–6 m.
- Waterfall height 8–14 m, width 3–5 m.
- Pool 5–9 m across.
- Bridge crossing 5–9 m, with enough approach to reveal the river before crossing.

The existing surface track often floats above terrain. At the river, draw believable
bridge beams/piers connecting the underside of the existing channel to the banks/
ground. Do not replace the running surface, move the physical course, or claim
splashes from marbles that never touch water.

All water components connect spatially: water reaches the waterfall lip, lands in
the pool, and leaves through the river. The river follows a plausible descending
path and does not visibly climb a hill. Use a local carved valley/terrain patch
with matched edges; a blue plane through untouched hills fails.

Return null if no safe feature interval exists on an exotic legacy layout. Across
the fixed jungle seed matrix, aim for >=90% successful placements. Provide a
validated showcase seed for the full river+waterfall+bridge. Do not force a waterfall
through a ruin or bury the course to meet that rate.

Placement priority must be enforced before foliage and billboards. Existing ruin
geometry remains valid; avoid making the new river a replacement for the ruins.

### J3 — Water, wind, and atmosphere

- Render the river as a ribbon with world-scale flowing UVs or a simple shader.
- Start with opaque/slightly translucent water, foam at banks and impact points,
  and gentle surface variation. No real-time planar reflection required.
- Waterfall uses a shaped sheet plus a bounded foam/mist group. Avoid a completely
  opaque white rectangle or dense mist covering the pack.
- Animation phase is a pure function of simulation time and seed; freeze/time
  sampling behaves identically in preview/export.
- Wind deforms foliage subtly; include maximum motion in foliage bounds.
- Keep distant canopy lower contrast, with enough variation to separate crowns.
- Keep the road and marbles distinct from shaded leaves. Do not use green fog to
  compensate for missing forest depth.
- Animal placement moves from tall plinths to visible rocks, branches, or ruin
  ledges when safe. Use the same deterministic exclusion logic and full bounds.

Sound additions are optional polish after visual acceptance. If authorized, water
ambience should be finite/position-aware and use the existing live/offline scheduler.
Do not recreate the old continuous broadband-noise fatigue problem.

### J4 — Integrate the jungle reveal shot

Register waterfall/bridge as a landmark candidate for C's aerial view. Plan the shot
on approach so the waterfall has context before racers pass it. Preserve the
protected start/finish windows and active battle priorities.

Tall canopy can obscure a camera site that looked safe before foliage. Finalize
shot validation after final vegetation bounds. Let the director fall back to chase
when a particular seed lacks a clear reveal; do not move trees based on frame order.

### J5 — Jungle completion gate

- Pure layout determinism and all geometry/foliage/water bounds.
- At least 12 fixed seeds for each supported jungle archetype, including Circuit
  if available. Report set-piece placement rate and any legitimate omissions.
- Full playback of a showcase seed through forest, ruin, bridge, and waterfall.
- Frames from canopy opening, river approach, bridge crossing, waterfall reveal,
  and exit; Standard and Light, portrait and landscape.
- A real encoded traversal with foam/mist/wind at matching simulation times.
- No floating unconnected water, uphill flow, conifer field, opaque fog wall,
  animal in the track, or whole-screen dark canopy.
- Original desert/glacier/orbit regressions remain clear.

## 8. One genuine short bifurcation

### B0 — Audit the single-curve assumptions before implementation

This is the largest engineering milestone. It introduces new racing behavior and
must not be folded into a cosmetic patch.

Find every consumer of marble.s, track.total, track.finishS, frameAt, position,
theta, standings, leader, landmarks, slopeAt, and gap values. Record the replacement
contract for:

1. Integration and collision neighborhood selection.
2. Ranking, first/second gap, progress, finish, straggler timeout.
3. Generator validity and deterministic retries.
4. Curation lead changes, route interest, duration, runaway scoring.
5. Camera position/target/split coverage.
6. Audio event location and anticipation.
7. HUD/export leaderboard and track-section naming.
8. Scenery/set-piece/billboard placement and nonlocal geometry checks.
9. Seed/version/API/legacy-spec reconstruction.

Keep the current v1 simulator intact behind version dispatch. Introduce v2 only
after old fixtures execute through v1 byte-for-byte. Merely incrementing a constant
while running old specs through new equations is not compatibility.

### B1 — Define the minimum graph and progress model

First supported topology:

```text
shared approach -> split node -> route A -> merge node -> shared exit -> finish
                            \-> route B -/
```

Exactly one split, two alternative edges/chains, and one merge. No cycles,
nested forks, dead ends, optional finish lines, or dynamically changing topology.
Pit/service geometry is not part of this graph.

Suggested v2 data:

```ts
interface RouteEdge {
  id: string;
  fromNode: string;
  toNode: string;
  geometry: TrackSpec; // or explicit existing segment data with placement frame
  progressStart: number;
  progressEnd: number;
}
interface GraphMarbleState {
  edgeId: string;
  localS: number;          // actual arc distance on this edge
  v: number;
  chosenRouteId: string | null;
  // existing identity, rolling, finish, RNG and event fields as appropriate
}
```

Choose a concrete placed-edge coordinate contract before implementation: local
segment geometry must transform through an explicit entry position/orientation.
The existing TrackSpec always builds from the origin, so putting TrackSpec in an
edge does not itself locate/connect that edge.

For standings within the split, use canonical progress:

```text
progress = sharedSplitProgress
           + clamp(localS / routeLength, 0, 1) * sharedProgressSpan
```

Both routes share the same start/end progress interval. Actual velocity, slope,
travel distance, and collisions use edge-local metres. Never pass canonical progress
into a physical collision-distance function or label normalized gaps as real metres.

Before merge, ordering is provisional race progress; after merge, compare actual
progress on the common exit. Do not use future winner knowledge to rank competitors.
If showing gaps across branches, use “split”/an interval indicator or a properly
defined timing gap; do not display misleading metre values.

Total ordering: finished racers by actual place, then canonical progress, then
stable ID for exact ties. Camera hysteresis does not modify official standings.

### B2 — Generate physically valid short routes

Initial split design targets:

- Both route lengths 12–24 m.
- Duration through the split approximately 2–4 s at expected race speed.
- Plan-view separation 3–6 m where the routes are visibly distinct.
- Smooth tangent-continuous entry/exit, with no abrupt sideways snap.
- Route length difference initially <=10%.
- Same entry and exit positions/elevations; no impossible separate merge heights.
- Shared approach and exit each at least 10 m.
- Place fork between 25% and 65% of race progress, clear of grid, finish and
  authored passages. Finish at least 25 m beyond the merge.

Use grade distribution and curvature/length to create bounded alternatives.
Existing v1 speed does not slow simply because a curve is sharp, so do not claim
an outside route has a cornering-risk penalty unless v2 actually models one.
Avoid new hazards, boosts, friction surfaces, or strategic user choice in this slice.

A marble selects its route once at the entry node. Use a stable per-marble,
per-split simulation stream; do not draw once per frame or from cosmetic RNG.
The route-choice formula and stored choice are part of v2. Tests should demonstrate
either route is used across many seeds and both routes can contribute a winner;
do not require an artificial 50/50 split in every individual race.

### B3 — Implement transitions and collision/merge behavior

Fixed-step requirements:

1. Integrate using the active edge's actual sampled slope.
2. When movement crosses a node within dt, compute the crossing fraction and
   carry remaining time/distance consistently into the next edge. No lost distance.
3. Process simultaneous transition candidates in crossing-time order, then ID.
   Array order must not decide who enters a merge first.
4. Collision neighborhoods operate within the same route and across connected
   entry/exit neighborhoods near a node. Different separated branches cannot
   collide merely because canonical progress is similar.
5. The shared exit includes a short explicit merge approach with converging lateral
   positions and deterministic contact resolution. Declare merge behavior before
   drawing its road. No teleport from two tracks onto one occupied centre point.
6. Resolve contacts using physical positions/declared v2 lateral coordinates at the
   junction. Extend broadphase only enough for this small graph; no general rigid-
   body engine is required.
7. Bound overlap resolution, preserve finite nonnegative speeds, and ensure contact
   cannot push a marble backward across an already committed route transition.
8. Store route choice and emit route-enter/route-exit/merge-related events only once.
9. At the finish, use the documented v2 crossing-time ordering consistently;
   old v1 finish tie behavior remains in its own engine.

Required focused fixtures: both racers same branch; opposite branches at equal
canonical progress; faster longer-route entrant; nearly simultaneous merge;
three-racer convergence; last-place tail after camera departure; repeated restart.
Compare regular stepping and ragged advanceTo schedules exactly.

### B4 — Cover the split without leader-driven camera jumps

Default camera protocol:

1. Determine leading battle subjects on the common approach.
2. At least 0.75 s before entry, cut to a validated elevated three-quarter overview.
3. Fit both route corridors, the relevant competitors, and the merge in the shot.
4. Lock this shot's subjects/geography through the split. Standings may update
   without moving the camera abruptly to the other route.
5. Show the actual merge and retain overview for at least 0.75 s afterward.
6. Return to chase behind the post-merge leader once it has a stable common-route
   lead, initially for 0.35 s. Use the canonical timeline for that threshold.

The 0.35 s threshold controls camera handoff only. The leaderboard remains current.
Do not hold for the entire last-place tail if it would abandon the leading battle.
Do not target the midpoint of branches when terrain blocks the racers on both sides.

Validate portrait as well as landscape. The first branch layouts must fit a single
overview with legible marbles. If they cannot, shorten/reposition the split.
Two-view split-screen is deferred. For an unusual valid legacy/future layout,
a preplanned shot retaining one subject followed by a safe merge-camera cut is
acceptable only if it communicates the other contender and does not hide the
decisive pass; record why the normal overview failed.

Camera knows future outcomes for scheduling, but must not spoil them: no early
winner highlight, anticipatory standings, or arbitrary switch to the eventual winner.

### B5 — Extend curation, audio, links, and UI

- Preserve v1 summary/scoring behavior. Introduce route-aware metrics for v2:
  use of both routes, change of order across split/merge, excessive route advantage,
  time separated from visible competitors, and stalled/invalid merges.
- Reject invalid graph races before ranking spectacle; bounded simulation remains
  mandatory. Do not reward pathological oscillating provisional lead changes.
- Count meaningful lead changes with deterministic observation/hysteresis rules.
  Reconcile pre-merge provisional progress with actual post-merge order.
- Route-enter sound may be a subtle one-shot cue; retain existing audio timing
  and finite crowd rules. No collision sound between separated routes.
- Renderer, overlay and audio read the same branch-aware race observation.
- Serialize new spec/generator versions and validate unsupported combinations.
  Keep saved legacy v1 fixtures and g=3/g=4 links functioning.
- Add bilingual section labels for split/merge only where viewers benefit.

If F2's latest generator is still 4, allocate generator 5 for the branch-producing
path and simulation version 2 for its graph specs. Keep generator 4 producing v1
single-curve races. If another authorized change already consumed version 5, choose
the next unused generator version and record the exact mapping in the checkpoint;
never reuse an existing version number with different semantics.

### B6 — Bifurcation completion gate

- At least 200 fixed v2 seeds across supported route variants: no invalid topology,
  missing finisher, infinite transition loop, repeated route draw or NaN.
- Exact deterministic outcomes across 30/60/120 fps and ragged stepping.
- Actual route selections unchanged across world, quality, camera preference, or music.
- Record route win rates and merge-order changes; neither route is a guaranteed win.
- Full-race view and encoded video of a leadership change during the separation.
- Same scenario in portrait; both decisive contenders and merge remain readable.
- Explicit near-simultaneous merge fixture with correct ordering and no visual snap.
- v1 regressions pass without altered expected outcomes.

## 9. Export broadcast readability and finishing work

### R0 — Define a compact broadcast layer

Files: BroadcastOverlay.ts, RaceScene.ts, App.tsx, i18n.ts, export integration.

Render essential information into the actual encoded pixels:

- During racing: top three with consistent color/pattern markers and concise names.
- During countdown: visible start signal; GP uses its world gantry, other worlds
  receive a compact in-scene broadcast countdown/light representation.
- At first finish: accurate winner identification from the finish event.
- Outro: preserve existing creator/name/URL attribution and avoid overlay conflicts.

Use a camera-attached orthographic/screen-plane pass or equivalent deterministic
composition that is included in both draw() and offline export. Text can use a
small CanvasTexture atlas updated at fixed simulation-time intervals (e.g. 10 Hz).
No screenshotting arbitrary HTML, external font fetches, or per-frame new textures.

In regular preview, avoid duplicate racing leaderboards: keep the richer interactive
HTML timing tower and suppress the compact scene tower there when appropriate.
In clean/immersive preview and export, show the compact scene tower. Document this
intentional UI difference; same broadcast mode/aspect/time must produce the same
canvas information. App controls never become part of MP4 pixels.

Keep overlays outside the main battle safe area, initially within 5% outer margins
and <=24% of portrait height. At 320 px width, shorten secondary copy before shrinking
essential racer names below readability. Color alone is insufficient identification.

### R1 — Finish atmosphere and scale consistency

- Review relative sizes of marbles, staff, animals, trees, barriers and buildings.
- Make GP crew and jungle animals react locally to the arriving race.
- Keep bloom limited to genuinely bright highlights; paint, asphalt and foliage
  should not glow.
- Check contact shadows and pattern contrast after typical H.264 compression.
- Reserve confetti and enthusiastic crowd peaks for meaningful race moments.
- Fix only observed remaining visual defects; do not add unrelated feature scope.

### R2 — Final compatibility and performance matrix

Execute section 10 across all completed milestones. Include manual setup,
Auto Next on/off, copied links, reload, replay, preset switches, sound switches,
billboards off/on/custom colors, export cancellation, context rebuild, and outro.

Preserve existing reduced-capability paths. Missing WebCodecs must still have the
existing honest fallback behavior; this plan does not add a WASM encoder.

### R3 — Durable handoff

Update CURRENT_WORK with behavior and evidence. Update DEVELOPMENT only for
durable conventions introduced by the work. Summarize implementation in HANDOFF
without presenting earlier estimates as fresh measurements.

Record what is complete, what lacks human/device verification, and any intentionally
deferred optional polish. “Finish the project” in this roadmap means these scoped
milestones, not every historical item in PLAN.md.

## 10. Verification, budgets, and evidence

### 10.1 Normal commands and Windows execution

Run project scripts from C:/Users/carlo/code/Brainstorm/Canicarrera only:

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
git diff --check
```

For development use npm.cmd run dev, or dev:web with the documented local-generation
fallback when API behavior is not being tested. For production verification, build
then npm.cmd start. The usual ports are Vite 5173 and production/API 5000.

Vite has previously hit sandbox EPERM writing node_modules/.vite-temp. That is an
environment execution issue, not evidence that the implementation is broken.
Use the product's normal execution-permission mechanism when needed; do not
rewrite application configuration or install a second toolchain merely to bypass
that condition. Report any genuine automatic-approval rejection with its reason.

For long-running commands, keep the process session and poll while communicating
progress. Do not start duplicate servers because the first call yielded a session.
On Windows, launch diagnostic helper windows hidden and keep browser testing in
an isolated profile. Do not manipulate the user's normal browser session.

Do not add a second test framework. Extend tools/run-tests.ts or import focused
test modules from that entry point if its size becomes unwieldy. Keep package.json
scripts authoritative. Add tests for behavior/geometry/determinism risks, not for
every decorative material constant.

### 10.2 Fixed seed matrix

These names are deterministic test inputs, not claims they are already attractive:

| Purpose | Seeds / constraints |
| --- | --- |
| Frozen pre-plan comparison | ANALYSISF1 + grandprix/serpiente and jungla/serpiente, g=3 |
| New GP showcase candidates | APEXGP01 through APEXGP12 + grandprix/circuito, g=4 |
| Legacy GP stress | ANALYSISF1 + each of the five legacy archetypes, g=3 |
| Jungle candidates | CANOPY01 through CANOPY12 + each supported archetype |
| Known older set-piece regressions | MINEVIEW16/desierto, ICEVIEW5/glaciar, RUINQA105/jungla; preserve expanded specs or resolve and record actual archetype/version |
| Orbit regression | APEXORBIT01 through APEXORBIT06, one per orbit world |
| Branch regression | FORK01 through FORK200 + explicit v2 route configuration |

Always record the full selected spec. A seed by itself is insufficient when options,
generator version, or curation selection differ. Showcase seed selection must not
replace the broader matrix. Record exact rejected seeds and reasons.

### 10.3 Frame and motion review protocol

For each selected race, preserve a small manifest:

```text
task/checkpoint:
seed, generator, sim version, world, archetype:
spec file or stable hash:
viewport, output resolution, visual preset:
browser + GPU:
time convention: simulation seconds including countdown
captured times / landmark positions:
preview, direct offline frame, or decoded MP4:
human full-motion viewing performed: yes/no
observations and remaining defects:
```

Capture:

1. Countdown at 1.5 s and lights-out at COUNTDOWN.
2. Pit/venue approach and departure.
3. Maximum-curvature corner and closest leading battle.
4. Every cinematic cut immediately before/after its boundary.
5. Jungle bridge/waterfall entry, middle, and exit.
6. Branch entry, lead change during separation, merge, camera handoff.
7. First finish, last finish, and attribution fully faded in.

Before C0 exists, obtain a frame at time T by restarting and advancing through a
fixed presentation cadence from zero. Calling renderFrameAt(T, 1/60) once does not
reconstruct the accumulated camera history and is not a valid normal-camera capture.
After C0, use the explicit deterministic presentation sampling path.

For canvas readback, draw and read pixels/toDataURL in the same browser evaluation.
Avoid stale preserveDrawingBuffer captures. If shader correctness is uncertain,
use an explicit diagnostic clear and verify a freshly drawn frame; inspect shader
errors rather than accepting the last good image still on the canvas.

Review small frames too. If the road only looks good at 4K or the pattern only
reads in a macro shot, the race-distance task is unfinished.

### 10.4 Actual exported-video gate

Use the real export UI at least once per material/rendering milestone. The existing
dependency-free browser harness can help after a production build:

```powershell
npm.cmd run benchmark:browser -- --quality=1080p30 --seed=APEXGP01 '--url=http://127.0.0.1:5000/?world=grandprix&track=circuito&g=4'
```

This command applies only after F1/F2 introduce Circuit and g parsing. Inspect the
harness before relying on it: verify it retains world/track/g from --url and reports
the actually loaded spec, selected preset, and completed download. Extend the
existing harness with documented options if needed; do not invent unsupported flags.
Use --genre=<implemented-id> when validating audio selection.

When FFmpeg/ffprobe is available:

- Probe codec, dimensions, frame rate/count, audio stream, and duration.
- Decode both complete streams and check the exit status.
- Extract actual encoded frames at the manifest times.
- Compare composition and shot identity, allowing lossy compression differences.
- Check timestamps remain monotonic, duration matches summary/frame arithmetic, and
  no late frame samples leak past the intended outro or across a cut.

If no decoder is available, validate the browser download and playback, report the
missing decode check, and do not claim full encoded-stream validation.
Screenshotting the UI export panel is not evidence that the MP4 contains a feature.

### 10.5 Performance measurement

Measure before/after on the same actual GPU, preset, resolution, seed/spec, browser
visibility state, and audio setting. Record a changed spec when comparing a new
circuit to a legacy course; also compare unchanged-spec render cost separately.

Initial implementation budgets:

| Budget | Light | Standard | High/Ultra |
| --- | --- | --- | --- |
| Main scene draw calls visible at once | Target <=100 | Target <=180 | Target <=240 |
| Main scene triangles visible at once | Target <=180k | Target <=350k | Target <=600k |
| New per-race geometry allocation | Share/instance; target <=12 MiB total incremental across tiers |
| New textures including mip overhead | Target <=12 MiB total incremental; no per-frame replacement |
| Canonical CPU presentation trace | <=8 MiB at maximum duration |
| New dynamic shadow lights | 0 initially; one bounded local key shadow only if measured necessary |

These are initial engineering targets, not prior measurements or guaranteed device
capacity. Inspect the baseline before treating a target as a regression failure.
If evidence requires adjusting a target, record the measured reason and retain
the phone constraints; do not silently raise all limits.

PostFX may reset renderer.info during multiple passes. Collect main-scene statistics
around the scene pass and full-frame statistics deliberately. Reading calls after
the final composite alone can report only a fullscreen triangle.

Performance acceptance:

- On this RTX laptop, aim for smooth 60 fps Standard preview at 1280×720.
- On actual weaker devices, target stable 30 fps Light/Standard at the selected
  device-appropriate resolution. A resized desktop viewport is not such a device.
- Investigate >50% increase in unchanged-spec full-pipeline frame cost versus
  baseline. This triggers profiling and a documented quality tradeoff, not an
  automatic excuse to remove the requested art.
- Retain existing postFX memory limits, supersampling caps, encode queue backpressure,
  device pixel-ratio limits, and context-loss handling.
- Re-measure capability/export ETA when geometry/material cost changes materially.
  The existing capability cache should be versioned or invalidated appropriately.
- Do not cache a heavy/cheap world's performance forever as if every later biome
  had identical cost; inspect cache/probe behavior and use a bounded re-probe or
  validated scene-cost adjustment when switching materially different workloads.

### 10.6 Resource and lifecycle gate

Exercise at least 20 alternating race replacements involving GP, jungle, and an
orbit world, plus preset switches and two exports. Record geometry/texture counts
after returning to the same race and after a garbage-collection opportunity.

Expected: counts return to a stable plateau after warm-up; no monotonic increase
in per-race geometry, textures, listeners, animation callbacks, or camera children.
Some engine caches persist legitimately. Identify ownership before calling every
cached allocation a leak.

Test export cancel and error cleanup, restart, Auto Next, and WebGL context rebuild.
Every new resource should have a clear lifecycle owner and disposal path.
Do not dispose shared sphere/pattern resources while another instance still uses them.

### 10.7 Visual grading rubric

Score each applicable dimension 0–2: 0 fails, 1 usable but clearly unfinished,
2 meets the brief. This is a review aid, not an automated aesthetic oracle.

| Dimension | Score 2 means |
| --- | --- |
| GP identity | Opening/turn/finish read as a coherent motorsport venue |
| Road and terrain | Flat cross-section, modest new-course grade, continuous grounded edges |
| Marble identity | Smooth, patterned, distinct, visibly rolling, convincingly contacting road |
| Composition | Leading contest is clear in portrait and landscape |
| Direction | Inserts have a reason, hold long enough, and preserve race geography |
| Jungle identity | Broadleaf layered forest, connected water, readable light/shade |
| Branch storytelling | Both routes and the decisive merge are understandable |
| Export communication | Standalone video shows start, contenders, winner, attribution |
| Temporal stability | No popping, cut ghosting, frame-dependent pose or random animation |
| Technical stability | Determinism, bounded resources, clean exports and expected device behavior |

For F completion, GP identity, road/terrain, marble identity, composition, and
technical stability must each score 2. Later dimensions are evaluated when their
milestone is implemented. An average score cannot hide one critical failure.

## 11. Common failure modes and prescribed response

| Symptom | Likely cause / response |
| --- | --- |
| Flat road but marbles climb invisible walls | Old cos(theta) vertical mapping still used; route every GP pose through TrackPresentation |
| Wider road changes who wins | tubeRadius/theta/physics fields were changed; restore legacy simulation and tune display width instead |
| Gentle circuit stalls or exceeds duration | Too much length for available gravity; measure actual grades/curation and retune new templates |
| Old seed opens a different track | Version routing/meta-array changes; test absent-g legacy and explicit-g reconstruction |
| Buildings partly buried | Pad/mesh triangle heights differ or only centre was sampled; validate full foundation and flatten its pad |
| Terrain covers lower folded track | Upper branch dominated grading; use lowest nearby surface and legacy terrace fallback |
| Sky/terrain is pale and washed out | Check exposure/environment and PostFX explicit clear color before adding darker material hacks |
| Jungle is still a cone forest | Silhouettes never changed; broad crowns/trunks/midstory must precede fog tuning |
| Forest is dense but racers disappear | Sightline bounds were omitted; relocate deterministic foliage or reject alternate shot |
| Patterns slide rather than roll | UVs/world coordinates or orientation timeline are wrong; verify local pattern and canonical quaternion |
| Material looks plastic despite extra polygons | Reflection structure, pattern depth, roughness, contact and lighting need work |
| Camera crosses the venue during an angle change | Interpolation across cuts; cut between disjoint camera sites |
| Leader swaps cause camera ping-pong | Shot subjects are incorrectly coupled to instantaneous standings |
| Branch leader ranking feels arbitrary | Raw route distances are compared; use canonical progress and actual common-exit ordering |
| Marbles collide through separated routes | Collision neighbors use global progress without edge/topology filtering |
| Merge teleports/overlaps racers | Missing junction time carry and converging-lane/contact contract |
| High export ghosts two scenes together | Motion-blur samples cross a cut; apply C4's single-shot shutter policy |
| App preview works but MP4 is missing features | They exist only in DOM or were omitted from offline draw/lifecycle |
| Everything passes but looks unfinished | Tests assert flags/counts, not relevant geometry; use actual full-motion/encoded visual gate |

## 12. Checkpoint templates and execution ledger

Use this short template in CURRENT_WORK after each completed task group:

```text
Plan: APEX-CANOPY-20260905
Completed tasks:
Behavior now visible:
Intentional files changed:
Versions/compatibility:
Automated checks and exact outcomes:
Visual evidence (spec, preset, aspect, time, capture type):
Real-device / human motion / encoded checks actually performed:
Measured performance/resource changes:
Remaining defects and explicit limitations:
Next task ID and first concrete action:
```

Do not rewrite this plan to imply unfinished tasks are complete. Mark the ledger
only after the corresponding acceptance gate passes.

- [ ] F0 — Frozen baseline specs, outcomes, and frames.
- [ ] F1 — Validated gentle Circuit grammar.
- [ ] F2 — Generator compatibility, selection, and links.
- [ ] F3 — Flat road and correctly seated marbles.
- [ ] F4 — Graded ground, pads, and venue reservations.
- [ ] F5 — Pits, stands, marshals, grid, and finish kit.
- [ ] F6 — Shared patterned-marble baseline and contact lighting.
- [ ] F7 — GP framing, app integration, and lifecycle.
- [ ] F8 — Full Grand Prix visual/encoded acceptance.
- [ ] C0 — Canonical presentation timeline.
- [ ] C1 — Camera vocabulary and shot contracts.
- [ ] C2 — Event-aware shot selection.
- [ ] C3 — Camera occupancy, sightlines, and aspect safety.
- [ ] C4 — Cut and shutter integration.
- [ ] C5 — Cinematic-camera acceptance.
- [ ] J0 — Jungle vegetation silhouettes and contracts.
- [ ] J1 — Layered clustered forest.
- [ ] J2 — Connected river/waterfall/bridge layout.
- [ ] J3 — Deterministic water, foliage, and atmosphere.
- [x] J4 — Jungle reveal integration.
- [ ] J5 — Jungle acceptance.
- [x] B0 — Single-curve audit and legacy dispatch.
- [x] B1 — Graph topology and canonical progress (internal foundation).
- [ ] B2 — Valid routes and deterministic choice.
- [ ] B3 — Transitions, branch collisions, and merge semantics.
- [ ] B4 — Stable camera coverage through separation and merge.
- [ ] B5 — Curation, audio, links, and UI integration.
- [ ] B6 — Bifurcation acceptance.
- [ ] R0 — Compact exported broadcast information.
- [ ] R1 — Final visual consistency.
- [ ] R2 — Compatibility and performance matrix.
- [ ] R3 — Durable implementation handoff.

### 12.1 Ready-to-use next-session brief

> Implement the Grand Prix milestone in
> docs/APEX_CANOPY_2026-09-05_EXECUTION_PLAN.md, tasks F0–F8.
> Preserve the existing uncommitted beta .3 work. Start by capturing baseline
> expanded specs/outcomes, then build the gentle Circuit grammar and flat grounded
> venue. Prioritize the visible quality of the road, pits, stands, marshals, and
> marbles. Follow the plan's legacy-generation and physics boundaries. Validate
> real preview and encoded frames before declaring completion. Do not begin the
> cinematic-camera, jungle, or graph milestones in this session unless requested.
> Leave an evidence-backed checkpoint with the next task and any unperformed QA.

## 13. Primary visual references

These support motorsport visual vocabulary, not a requirement to copy a real track,
team livery, current sporting regulation, or licensed branding.

- [Formula 1: marshals and their role](https://www.formula1.com/en/latest/article/f1-explains-how-marshals-act-as-the-first-line-of-safety-for-f1-drivers.6acUVn42nBRv1OdQZnZwUU)
  — orange-clad trackside staff and their purpose.
- [Formula 1: flag meanings](https://www.formula1.com/en/latest/article/the-beginners-guide-to-formula-1-flags.T5DqOqbWI6S4Va8Y5yMld)
  — chequered finish and avoiding arbitrary warning signals.
- [Circuit of The Americas: grandstand viewing locations](https://help.thecircuit.com/hc/en-us/articles/40009157954324-Grandstand-Seating)
  — relationship of stands to grid, pit lane, garages, and important corners.

The user brief, baseline observations, and explicit art dimensions in this plan
remain the design authority. Consult reference images when refining silhouettes;
do not let an unrelated photo change race mechanics or scope.
