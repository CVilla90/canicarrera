# Canicarrera development guide

This is the durable, tool-neutral guide for developing Canicarrera. It explains
how the system is divided, which behaviors are contractual, and how to leave a
restartable checkpoint for another person or coding assistant.

## Source map

| Area | Responsibility |
|---|---|
| `shared/` | Deterministic race specification, generator, track, simulator, curation, and audio score. No browser dependencies. |
| `client/scene/` | Three.js world, track, marbles, camera, characters, and cosmetic animation. |
| `client/render/` | Device budgets, visual presets, environments, and post-processing. |
| `client/audio/` | Live and offline consumers of the shared score. |
| `client/export/` | Capability measurement, offline frame loop, WebCodecs, and MP4 output. |
| `client/ui/` | React broadcast HUD and panels. |
| `server/` | Express API, race curation/registry, static build hosting, and telemetry. |
| `tests/run-tests.ts` | Framework-free deterministic and arithmetic regression suite. Suites are listed in `tests/test-suites.ts`; `npx tsx tests/run-test-part.ts <names>` runs some of them, so parts can run side by side. |

The central dependency direction is `shared -> consumers`. Scene or UI code may
read a race; it must not feed cosmetic state back into the simulator.

## Race lifecycle

`App.tsx` obtains a `RaceResult`, pre-simulates it once for video duration and
audio events, loads it into `RaceScene`, and starts the scene and live audio at
the same simulation time. `RaceScene` owns the current `RaceSim` and publishes a
lightweight HUD snapshot about ten times per second.

Replacing a race is expected to be safe and frequent. `RaceScene.load()` first
disposes the previous world's GPU resources, rebuilds from the new immutable
specification, restarts at time zero, and leaves race outcomes unchanged.

### Before and after the race

- `shared/ceremony.ts` holds every time of the introduction and the podium. Picture,
  music, camera and export read it; never repeat one of its numbers elsewhere.
- Race time 0 is the start of the countdown. The introduction is at **negative** times:
  `timeline.lead` is 5 or 0, `scene.clock` may be negative, and frame `n` of an export is
  `n * dt - lead`. Score time is race time plus `lead`.
- Wind, water, animals and anything else that loops gets `time + lead`, never a negative number.
- `Ceremony.ts` and `Podium.ts` give poses as pure functions of time. `timeline.podium` must be set
  before `buildCameraPlan`, so the podium becomes the last shot of the plan.
- `choosePodiumSite` tests real sight lines against the scenery. A new world needs no podium
  work, but look at a few.
- `hasPodium(version)` keeps the short ending for versions 1 and 2: an old link keeps
  its race, its music and its length.
- `snapshot.settled`, not `phase === 'finished'`, says the page may cover the picture.
- Spectators take the point to look at (`pack`) and how much to celebrate (`party`) from
  `RaceScene`. Rhythms have a fixed speed and only their size changes: a speed that depends on
  distance makes them shake late in a race.

### Simulation versions

- v1 `RaceSim` and v2 `GraphRaceSim` are frozen. v3 `PackSim` and v4 `GraphPackSim` have overtaking.
- Since release, v3 and v4 are frozen too: change a race only by adding a version.
  `test-overtaking.ts` holds digests of nine links.

## Quick-win UI contracts

### Timing tower

- Phone-sized viewports start collapsed to the leader; desktop starts expanded.
- Expanded content is height-bounded and scrollable, so it cannot consume most
  of a portrait viewport.
- Do not show numeric completion percentages. The two-pixel bar communicates
  progress with less clutter; exact finish time appears after a racer finishes.
- A viewer can always expand or collapse the tower manually.

### Layouts and panels

- Two layouts, `compact:` and `roomy:` in `styles.css`. Compact is a phone either way
  up: narrow **or** short. Do not use `sm:` for this: a phone on its side is 844 px wide.
- `Panel.tsx` is the shell of every menu: title, scrolling body, and a footer that never
  scrolls. The main action of a menu belongs in the footer.
- `setup` and `export` are modal: the page behind is `inert`. Results are not.
- On a phone an open panel hides the rest of the interface, and graphics, language and
  sound share one sheet.
- Nothing may start a race, replay or change the view while `exportInFlight` is set.
- Custom classes stay inside `@layer`. Outside one they beat every Tailwind utility.
- Press areas are at least 44 px on touch screens, and text at least 11 px.
- The world pictures in `client/public/worlds/` are 320x180 frames of the real maps on High.
  A new world needs one, plus its entry in `WORLDS`.

### Immersive and fullscreen view

- The control always enables an in-app immersive view by hiding nonessential
  HUD chrome and panels.
- When `document.fullscreenEnabled` is available, the same user gesture also
  requests native fullscreen on the document element.
- If native fullscreen is denied or unsupported, immersive mode remains active.
- `fullscreenchange` restores the HUD if the browser or user exits native
  fullscreen externally.
- Keep an explicit exit control visible in immersive mode; never depend only on
  Escape or a platform gesture. After three still seconds it shrinks to a faint icon.

### Auto-next race

- Default: enabled. Persistence key: `canicarrera.autoNext`.
- While enabled, a manual New Race press also remains immediate and fully
  random. While disabled, the same action opens the manual race setup panel.
- **Choose map** opens that panel in either state. The map must never depend on
  finding the auto-next switch first.
- Manual setup constrains world and track type independently; leaving either
  on Random still lets the server curate the strongest candidate inside that
  partial constraint. Music may also be Random; resolve it from the selected
  race seed on a named cosmetic stream, then store the concrete genre in the
  link. Music must never affect curation, simulation RNG, or race outcome.
- A configured race link records the resolved `world`, `track`, and `music`
  alongside its seed. Boot must validate those query values before sending
  them to generation. The offline fallback must honor the same constraints as
  the server.
- Coming-soon worlds or music styles belong outside active selectors in a
  clearly labelled Coming Soon section. Every selectable item must work today;
  never map a future label onto an unrelated implemented world or soundtrack.
- Delay: six seconds of **visible-tab time** after the finished phase.
- The next curated race is prefetched during the podium window for a seamless
  transition.
- Replay, export, or manual race creation suppresses the pending transition for
  the current finished race without changing the saved global preference.
- Turning auto-next off cancels the countdown. Turning it back on at the podium
  explicitly restarts the countdown for that race.
- A rejected prefetch must be handled immediately; never leave a promise
  unobserved until the timer expires.
- Timer/listener cleanup must make a prefetched result stale when another user
  action wins.

## Deterministic visual work

Rival identity is client presentation: `RivalRoster.ts` maps seed and marble ID
to the reference cast on a named cosmetic stream. Keep renderer, HUD and encoded
broadcast names/colors/emblems aligned without rewriting generated marble traits
or their simulation names. Surface detail and lake animation also use only
absolute simulation time. Magma's contained lake and scattered ponds must clip to
actual terrain triangles and reserve their full basins against the course,
volcanoes and ordinary props. Cap the main lake below the actual finish anchor,
including surface lift and tiny animation displacement. Local ponds follow
their surrounding terrain and may be above the finish. Main-lake banks may rise
inside their reserved footprint; keep the outer landscape and course clear.
Magma mascot footprints must bound complete animated poses at maximum scale;
omit unsafe stands and ground the supports on the actual terrain triangles.

Desert uses the flat-road contact contract with railway dressing. Steel stays
outside the full marble envelope; sleepers/ballast stay below the running bed.
Trestles use complete pier/beam clearance and reserve authored mine passages.
Manual Desert selection suggests Circuit while preserving explicit track choices.

Waterfall inserts must frame actual lip/pool and race subjects, validate the
complete shot against all supported aspects, and return to chase before unsafe
geometry. Low vegetation may fill banks using its smaller exclusion; canopy and
palms still reserve the entire camera corridor.

Export camera cuts request keyframes before and at the first new-shot frame.
`--encoded-references --cut-references` captures actual encoder inputs without
the GP-specific UI gate. Video verification compares explicit BT.709 limited-
range YUV420P SSIM (>0.95), retains RGB diagnostics, and checks real cut keyframes.
Near-black RGB-channel quantization must not be mistaken for a mismatched shot;
compare in a declared domain and keep the original scores visible.

Public simulation consumers use `createSimulation` as the variant boundary.
V1's original `createRaceSim` remains frozen and rejects graph/unsupported specs
before any stepping. Public branch/g6 replay snapshots are stored alongside the
eleven legacy fixtures; never overwrite these when tuning a generator.

All v2 consumers must use physical `edgeId/localS/routeId`, not cast a graph
to v1 Track or call single-curve consumers with normalized ranking progress.
Gap observations are discriminated: actual metres on a common edge, separate
routes before merge, or actual finish-time differences. Audio and broadcast
accept the structural fields they need. A split overview locks approach-selected
contenders through their merge; it does not follow provisional leader changes
or wait for the whole tail. Portrait composition must reserve the encoded HUD
and validate both geometric visibility and useful racer pixel size. An internal
fixture MP4 is not acceptance of the public UI/world/lifecycle path.

### Grand Prix road contact

The analytic GP frame is a display baseline, not the exact normal of each rendered
asphalt triangle. Use `TrackPresentation.roadContactPosition()` for GP sphere
placement. Its local Float32 triangle correction moves only along
track-local up, preserving lateral/longitudinal spacing and shared simulation.
Validate contact between mesh samples using an independent closest-triangle test;
checking only the ideal frame or ribbon vertices misses penetration on legacy
bends. Cached CPU surface data must follow weak Track ownership. Include road
sampling and pose-correction CPU cost in the milestone's preview/export
performance gate. Contact shadows project a shared soft texture onto copies of
the actual local asphalt triangles, with material depth bias. A tangent plane
is insufficient: its centre can clear the road while its footprint intersects
a sharp legacy bend. Reuse fixed-size position/UV buffers every frame and test
the complete shadow triangles against the source mesh, not just their centres.

### Resource ownership and export cleanup

Dispose each `InstancedMesh` as well as its geometry/material: instance matrix
and color buffers have a separate lifetime. Three.js geometry/texture counters
alone cannot detect those leaks. The browser lifecycle gate also tracks native
WebGL allocations, encoder closure, message ports, RAF callbacks and DOM listeners.

Close video/audio codecs after successful muxing, failures and partial setup.
Dispose each export/audio `MessageChannel` yield helper in `finally`. Protect scene
setup inside the export cleanup boundary, and abort exports on context loss.
Stop live playback before replacing a race and probing its changed workload;
the asynchronous probe must exclusively own the scene until playback restarts.

### Surface terrain and track visibility

- Desert, glacier, and jungle terrain must clear the complete track/chase-camera
  corridor after the final heightfield and large terrain masses are known.
- "No physics collision" is not clearance. If terrain hides the chute or pack,
  the visual layout is invalid even though the one-dimensional sim continues.
- Resolve accidental overlap cosmetically by carving/lowering terrain or
  rejecting and regenerating visual placement; never alter simulation state or
  consume a simulation RNG stream to fix scenery.
- Any overlap kept deliberately must be an authored tunnel-like set piece with
  portals, validated interior/camera clearance, approach reservations, lighting,
  and an unobstructed exit. Darkness or enclosure must not hide the marbles.
- Test terrain height against dense track samples with a conservative margin,
  then inspect real preview and exported frames across every surface world.
- `client/scene/TerrainLayout.ts` owns the final terrain height function. Its
  clamp must use the lowest nearby branch and include a complete mesh-cell
  diagonal plus spline-sampling error; checking only the analytical height at
  the centreline does not prove the rendered triangles are clear.

Cosmetic placement should use a stream in `shared/rng.ts`, keyed by seed and a
stable label. Animation must use `sim.time`. Adding a prop, character, particle,
or sound may alter the pixels or score but must not consume any simulation RNG
or alter a `RaceSpec` physics field.

Ordinary scenery uses the deterministic layout/clearance pass in
`client/scene/WorldLayout.ts`:

1. It samples the complete track spline, not only its midpoint or endpoints.
2. It projects a conservative collision-free envelope for both chute and chase
   camera into plan view.
3. Every prop kind declares a footprint; candidates are rejected and relocated
   when footprint + corridor + sampling margin would intersect.
4. Candidates are anchored along the complete run and use the race seed with
   `COSMETIC.props`. Do not substitute a literal seed or simulation stream.
5. `tests/run-tests.ts` checks determinism, budget fulfilment, and minimum
   clearance across all surface biomes.

When adding an ordinary prop kind, update its geometry footprint in
`WorldLayout.ts` in the same change. A renderer-only mesh with no layout bound
has no clearance guarantee.

Intentional crossings are different. `client/scene/SetPieceLayout.ts` is the
renderer-free contract. The desert mine is the reference selector, the glacier
ice cave proves it can carry a different shell, and the open jungle ruin proves
the conservative exterior may reserve geometry without rendering a solid wall:

1. Search only declared straight segments, then validate actual sampled tangent,
   slope, grid/finish distance, and non-local track clearance.
2. Define entrance, exit, axis, interior/outer radii, camera envelope, supports
   or ridges, lighting, and prop exclusion as serialisable data before drawing
   anything.
3. Pass the exclusion into `buildPropLayout()` before ordinary props are placed.
4. Keep every support, lamp, icicle, beam, vine, and other interior object
   outside the camera envelope too. Wall clearance alone does not prove an
   unobstructed shot. Store the measured margin in the pure contract when an
   object reaches inward from the shell.
5. Reserve the shell and its approaches from spectators as well as ordinary
   scenery. Relocate a character deterministically without consuming new RNG;
   skip it when neither adjacent safe arc fits.
6. Build preview and export from the same static group and animate any future
   moving part from `sim.time`.

The jungle ruin's arches are deliberately open to daylight. `outerRadius` is a
non-local-track and scenery reservation, not a promise that every set piece has
a continuous outer mesh. Fixed renderer geometry still needs a pure asserted
inner bound; changing an arch's torus thickness without its margin test is a
contract violation even when the track itself remains clear.

Mine and ice-cave shells must have environmental justification. `TunnelMountainLayout.ts`
lofts a grounded ridge with two actual open portal faces, sloping foot shoulders
and a reserved X/Z footprint. Build the terrain before selecting the tunnel;
pass its actual triangle-interpolated `meshHeightAt` into candidate selection
and foundation layout, not the analytical height alone. Protect the track and
chase camera through the continuing portal bore, then reject non-local course
envelopes against the larger mountain. Render neither tunnel nor mountain if
they cannot fit together. Keep open jungle ruins as architecture rather than
burying every set piece. Test the actual mountain triangles for open portals,
opaque roof and unobstructed camera travel, plus grounded foundations and
rejection of a second course section. Preserve race specs and physics.

The selector must return `null` rather than force a mine onto an unsafe future
track grammar. Never make an ordinary prop intersect and call the overlap a
tunnel after the fact. A new cave, ruin, mountain, or planet should reuse this
contract and extend its pure tests before it adds renderer dressing.

### In-scene video attribution

Attribution belongs to the pixels, not the page around them. The shared link and
the HTML HUD are useful while watching, but neither exists after someone uploads
the MP4 elsewhere.

- Keep the rendered brand, creator credit, and destination together in
  `client/branding.ts`. A credit or deployment-URL change must not require edits
  to canvas drawing or scene lifecycle code.
- `client/scene/AttributionLayout.ts` owns sign selection and every visible
  bound. Place only at eligible segment landmarks, use `COSMETIC.billboards`,
  and return fewer signs rather than forcing one across the camera or another
  track section.
- Placement priority is set piece → attribution → ordinary props and
  spectators. A new sign shape must reserve its complete geometry from both
  consumers before the renderer grows it.
- `client/scene/Attribution.ts` is only a Three.js consumer. Use local canvas
  textures rather than fetched fonts or images, and keep trackside text on a
  texture with the same aspect ratio as its plane.
- The outro is a camera child but still a scene object. Drive its fade from
  `sim.time - sim.endTime`; a CSS overlay or wall-clock timeout will disappear
  from export or drift from the final frames.
- Dispose the sign geometry/materials, both canvas textures, the outro scrim,
  and the camera child whenever a race is replaced.

### Audio profiles and fatigue budget

- Genre is cosmetic state. `shared/audio/score.ts` may derive notes only from
  the race summary, the explicit genre, and `COSMETIC.music`; it must never
  consume simulation RNG or change `SIM_VERSION`.
- Keep one score and one `BaseAudioContext` scheduler for both live playback and
  offline export. A voice or profile implemented only in one path is incomplete.
- A genre owns its tempo/grid, harmony, rhythm, arrangement, and voice recipes.
  Shared code still owns exact video duration, event SFX, tension planning, and
  lights-out alignment. Every note/effect must begin and finish inside the file.
- Broadband ambience must be finite. Crowd sound is represented as bounded
  swells with stopped sources and audible rests, not a low-gain loop that spans
  the race. Do not “fix” fatigue by merely lowering a continuous noise floor.
- Persist only a validated genre ID. Switching profiles during playback rebuilds
  the cosmetic score and rejoins at simulation time; export must use the same
  selected ID even when preview sound is muted.
- Keep automated determinism/grid/duration/level coverage, but record subjective
  listening honestly. Peak/RMS checks cannot establish that a mix is pleasant on
  phone speakers or non-fatiguing over several consecutive races.

## Verification

From the project directory:

```bash
npm run check
npm test
npm run build
```

On Windows PowerShell where `npm.ps1` is blocked:

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
```

Also run `git diff --check` before handoff. The build currently emits expected
warnings about Tailwind sourcemaps and the large Three.js chunk; a warning is not
the same as a failed build.

For repeatable B1 browser measurements, build and start the production server,
then run `npm run benchmark:browser -- --quality=1080p30`. The dependency-free
harness also accepts `1080p60`, `--cpu-throttle=4`, `--hardware-concurrency=4`,
`--mode=low-power`, `--mode=swiftshader --probe-only`, and any implemented
genre via `--genre=<id>`. Never label a
throttled or low-power run as a different physical laptop; record the actual
GPU string returned by the harness.

For Grand Prix export evidence, add `--apex-ui-checks --seed=APEXGP04
--world=grandprix --track=circuito --generator=4 --genre=rock` to the browser
benchmark. It saves six encoder-input PNGs individually and writes recovery
metadata immediately after download. Run `npm run verify:apex-video -- <run-dir>`
to decode the complete H.264/AAC streams, check frame counts/durations/timestamps,
and compare decoded samples against those inputs (SSIM > 0.95). Recovered older
runs lacking quality metadata require an explicit trailing `1080p30` or `1080p60`.
The verifier preserves the distinction between recovery and completed benchmark
evidence. Inspect decoded images separately; numerical similarity does not prove
good composition, full-motion quality, or subjective audio quality.

### Manual UI matrix

For isolated road-contact CPU measurements, run
`npm run measure:apex -- --contact`. It uses full-course simulated poses for
three Circuit seeds and all five legacy grammars at 30/60 fps, with the same
frame-count rounding as export. Contact correction and shadow buffer writes
are timed separately after warm-up. Percentiles describe 30-frame batch means,
not individual-frame tails. Record the reported CPU and Node version; this
excludes simulation, cold surface creation, GPU uploads/rendering and browser
scheduling and must never be presented as browser FPS or phone evidence.

The same-session browser gate is available through `benchmark:browser` with
`--apex-lifecycle --apex-ui-checks --seed=APEXGP04 --world=grandprix
--track=circuito --generator=4 --genre=rock --quality=1080p30`. Build/start the
production server first and specify `--url` if it is not on port 5000. Preserve
`lifecycle.json` alongside both exported files; recovered historical reports
must be distinguished from fresh validation of the current working tree.

- 320–390px portrait phone viewport.
- Phone landscape.
- Desktop at ordinary and narrow window widths.
- Expand/collapse the timing tower during a race and after finishes begin.
- Enter and exit native fullscreen where supported.
- Exercise the immersive fallback where native fullscreen is unavailable.
- Let auto-next complete, toggle it off/on, hide and restore the tab, replay,
  open Export, and start a manual new race near the end of the countdown.
- Run several consecutive races and watch for growing GPU memory or lost WebGL
  contexts.
- Confirm preview audio and exported audio remain aligned after a transition.
- Audition DnB, Kids, Rock, Arcade, Electronic, Epic Orchestral, and Latin on
  phone speakers and headphones; switch genre during a race, reload to confirm
  persistence, and inspect/decode one exported AAC track for each newly changed
  profile.
- Confirm trackside attribution is legible without obstructing the pack and the
  outro card remains title-safe in portrait and landscape.
- Extract at least one sign frame and one outro frame from an actual MP4; HTML
  inspection alone cannot prove video attribution exists.

## Checkpoint protocol

### Public branch and world contracts

`trackGraph.ts` uses absolute cubic Bezier coordinates; every split/merge edge
shares declared positions and tangents. Its endpoint arc-table frames are exact
for v2 only; the v1 Catmull table and outcomes remain frozen. Canonical progress
is a ranking coordinate, never metres for contacts or velocity. Cross-edge gaps
return undefined until the product supplies a meaningful split/timing label.

`GraphRaceSim` remains deliberately separate from the legacy `RaceSpec`.
It draws wander once per tick and route choice once at entry, carries remaining
time across nodes, and orders fractional merge/finish crossings by time then ID.
Contact resolution uses actual positions, clamps inside already committed edges,
and bounds corrections near tangential grazes. Keep capacity for route/finish
events when contact traces reach their cap. `PublicRaceSpec` explicitly
discriminates v1/g3,g4,g6,g7, v2/g5, v3/g8 and v4/g9. All public factories, links, HTTP requests,
offline fallback, observation, audio, presentation and export dispatch at this
boundary; never cast a graph to the legacy Track or simulate it with v1.

Public g5 extends only the final common straight to target twenty extra seconds.
Its bounded, deterministic layout fitting may move the split earlier to keep
contenders readable; it restores the removed duration on the common exit.
Curation uses the same Float32 surface, composition and 7-pixel readability gate
as presentation, including 320x844. Curated branches must use both routes, even
in exploration. A requested seed with no accepted layout returns 422; an empty
curation budget returns 503 and allows the existing local fallback. The UI
preserves the previous race after creation failure and offers a fresh race from
a failed link. A failed seed must never silently load an unreadable replacement.

Decoration uses structural scenery courses containing every physical edge.
These distances are cosmetic anchors, not normalized ranking metres. Terrain
and reservations include both branches. Common-exit river carving recomputes
actual terrain-triangle foundations before placing foliage or shore stones.
Thin railway rails and log/rock rims taper below overlapping junction floors.

The legacy palette order is frozen. Public setup/new world rolls use six worlds
with one Space choice; old orbital aliases remain reconstructible. Generator 6
adds about twenty seconds through uniform course scaling and bounded v1
simulation calibration. Generator 3/4 tracks and v1 physics remain frozen.
Cosmic/volcanic/wood dressing and shader wind use named cosmetic streams
and absolute simulation time. Space has no warp streaks, warp portals or
speed-dependent camera FOV. Regular and graph races keep their normal chase FOV;
cinematic framing remains independent. Preview and MP4 use the same presentation.
The outro links to the public app, never to its source repository.

Camera inserts receive stable 2–3-second extensions only when the entire
extended shot passes swept geometry/framing checks. Unsafe inserts are omitted;
the main chase retains at least 75% of v1 race time. Visibility QA must use the
actual thick log and endpoint gates. Jungle section hoops are omitted and the
spectator cast reserves the river crossing, keeping the aperture/reveal clear.

The production lifecycle gate expects exactly the attribution outro and broadcast
overlay on the camera. Check their names as well as counts; a count alone cannot
distinguish a missing overlay from a duplicated one.

Use `npm run capture:matrix -- --url=<production-url> --output-dir=<evidence-dir>`
for the six-race desktop/portrait plan and shutter matrix. It records sampled
images and deterministic checks; it does not constitute human full-motion review.

### Leaving a checkpoint

Update `docs/CURRENT_WORK.md` at each stopping point with:

- date and objective;
- completed behavior, not just filenames;
- files intentionally touched;
- exact automated checks and results;
- manual checks performed or still outstanding;
- known risks and assumptions;
- the next smallest safe implementation step.

Keep this document vendor-neutral. If a workflow requires a particular external
tool, also describe the underlying standard action so a different contributor
can continue without that tool.

## Graphics tiers

`client/render/presets.ts` is the only place that says what a tier contains. The
ids stay `ligero`, `estandar` and `alto`; people see Low, Mid and High. A saved
`ultra` opens High.

- Low must stay cheap and must not download textures. Mid is computed in the
  shader. Only High loads `client/public/textures/`.
- A shader that Low draws goes straight to the screen, so a `ShaderMaterial` must
  end with `#include <tonemapping_fragment>` and `#include <colorspace_fragment>`,
  or Low shows it far too dark.
- An unbound `sampler2DShadow` makes the driver drop the whole draw without a
  message. Compile shadow code out when there is no shadow map.
- Extra scenery is built after the camera plan, so plans and old links never
  change. `GroundCoverLayout.ts` is pure data; Mid is always a subset of High.
- After changing tier or loading a race, `RaceScene.warmUp()` prepares all
  shaders in parallel. Drawing first freezes the page for seconds on a first visit.
- `assetsReady()` resolves when surfaces and shaders are final. Exports and timing
  must wait for it.
- Time the GPU with `waitForGpu()` after a batch of frames. Without it a timing
  measures how fast work can be queued; after every single frame it measures the
  GPU's idle speed.
- The export tier may be slower than real time; the live tier may not. That is
  why `liveQuality.ts` and `budget.ts` are separate.

## Worlds with their own scenery (Dark Forest)

- A world that needs more than props returns early from `buildWorld` and `buildGraphWorld`
  with `WorldParts.dark`. Its layout is pure and seeded; the server may read the part in `shared/`.
- Closed places have no sun: transparent surfaces there need `userData.receivesShadow`, and a
  sprawling mesh needs `userData.hollow` or the camera check treats its box as solid.
- Name dark meshes by material (`dark-trunk`, `dark-stone`, `dark-cave`, `dark-timber`):
  `surfaceDetail` picks grain and relief from the name.
- Everything there that moves reads the race clock and the marbles' positions, never the previous frame.
- Space: paint anything that does not move with `paintCube`/`paintFlat`, then `paintAll`. Shader noise must read
  `noiseVolume()`; noise worked out in the shader took Windows 3 to 6 s to compile. Cameras look down, so place
  sights with `courseViews`/`seen`, not at random around the course.
