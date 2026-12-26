# Current work checkpoint

## 2026-12-25 — real overtaking, podium, optional introduction and four quick ideas

Approved by the user from the stakeholder's list, then approved for push and redeploy.

**Overtaking.** Simulation version 3 (`packSim.ts`, generator 8) and version 4 for split
courses (`graphPackSim.ts`, generator 9). Marbles move sideways, touch as solid balls and pass.
In 72 test races the winner starts in any row; before, it was always the front row. Links
without a version or with generators 3 to 7 keep the old simulation: 17 old races compared with
the previous code give the same spec, result and music in all seven genres. Nine new links are
frozen in `test-overtaking.ts`.

**Podium.** 13.8 s from the last marble to the end of the video, brand card included (9.3 s
more than before). Third, second and first land in turn; crown, confetti, music and a
sound for each landing. Only versions 3 and 4 have it. The results menu and the Auto Next
countdown wait for it, and one press skips it.

**Finish line.** Chequered band, arch and a banner held by balloons, on split courses too.
Grand Prix keeps its own gantry.

**"Pick your marble".** Off by default. A switch in the race setup and a box in the export
menu; kept on the device, and in the link as `intro=1`. Five seconds before the countdown.

**Quick ones.** Sharp roadside sign from afar, corner logo for the first 10 s, floating islands
instead of posts, and spectators in every world that turn to the marbles, get excited when
they come near and celebrate at the finish.

**Evidence.** Typecheck, **418/418 tests** and the production build pass, and all 15 browser
interface checks. 49 podiums (seven worlds by seven track types) were inspected in pictures, wide and
tall: none is blocked by scenery. A real 720p30 Low export through the menus, with introduction,
gives 3,043 frames and 101.4 s of picture and sound. Every menu audited at 360x740, 844x390 and
1366x768. Three rounds of loads return to the same GPU object counts. The lifecycle check passes
all its steps, with three real 1080p30 exports started and cut by a cancel, an error and a lost context.

**Not verified:** a physical phone, a person listening to the new music, and a full High export.

## 2026-12-25 — menus and interface audited on desktop and phone

The user asked for a review of the menus, the desktop and phone interfaces and the UI/UX,
then a push and a redeploy. Every menu was photographed and measured (cut-off, covered,
unnamed, too small to press, tiny text) at 1280x720, 820x1180, 844x390, 390x844, 360x640
and 320x568, in Spanish and English.

**Found and fixed**

- **The map could not be chosen** without first turning Auto Next off, which is on by default.
  There is now a "Choose map" button in the bottom bar and in the results. New Race keeps its rule.
- Worlds are picked from **pictures** of the real maps, not from a list of names.
- A phone on its side had buttons on top of the sound controls. It now has its own layout.
- On a phone the language button could not be pressed: an invisible box lay over it.
- New Race, Replay and Full screen still worked during an export and could spoil the file.
- "Start race" and "Export" could sit below the edge of a short window. They now stay in sight.
- The results could not be put away to see the finish. They close now, and stay closed.
- The English version showed Spanish track, section and browser-limit texts.
- Many sizes in the code did nothing: the base styles were outside the Tailwind layers and won
  over every utility. They are in layers now.
- Bigger press areas and text, more contrast, drawn icons instead of font characters, a sheet
  with all settings on phones, notch-safe margins, Escape closes any menu, focus and screen
  reader names, page language and title follow the chosen language.
- The scoreboard in the picture is more solid: the Space sun shone through the leader's name.

**Evidence.** Typecheck, **403/403 tests** and the production build pass. All 15 browser interface
checks pass (setup at 1280 and 320 px, links, offline fallback, Auto Next, Choose Map), with a real
1080p30 export through the menus: 3,361 frames, 112 s, H.264 and AAC. A second real export with
Auto Next on kept its race while Escape and the other buttons were pressed.
The lifecycle check passes all 12 steps through the new menus: cancel, drawing and setup errors,
and a lost graphics context during an export all give the preview back; 104 world loads keep the
GPU object counts level. After a lost context, Space and Dark Forest come back pixel for pixel.
That check had gone stale (a renamed function, and counts taken after switching tiers); it now
accepts `--lifecycle-rounds=3` for a faster run.

**Not verified:** a physical phone, a screen reader, and a full High export.

## 2026-12-25 — Space rebuilt

The user found Space boring and asked for it to be full of planets, moons, galaxies, black
holes, asteroids and stars. It now has a painted sky (Milky Way, coloured clouds, up to
6,500 round stars), one great planet the race flies over, a sun that lights everything,
a ringed planet, lava, ice, desert and ocean worlds, moons, a black hole that bends the
sky behind it, a spiral galaxy, a supernova's remains, a pulsar, a turning wheel station,
an asteroid belt the track dives through, comets, rockets and saucers. Five kinds of
visitors (astronaut, Martian, a dog for Laika, robot, octopus) watch from small rocks beside
the track, turn towards the race and cheer when it is near. The dark tube became a lit
floor in thin glass, so the marbles stand out. No warp effects: the user had those removed.

**How it is built.** `SpaceLayout` is pure and seeded. It tries places in front of the
follow camera, which looks 20 to 40 degrees down, and keeps the one seen longest, clear of
other sights and lit. `SpaceSky` holds the painter: sky and planets are painted once per
race into textures (`paintAll`), so they cost the same to draw however detailed they are.
`SpacePlanets`, `SpaceSights`, `SpaceModels` and `SpaceTrack` draw the rest; `SpaceWorld`
joins them. `Clay.ts` is the model builder shared with the Dark Forest puppets.

**Evidence.** Typecheck and **403/403 tests** pass. Five kinds of course and one split race inspected
in pictures on High, Mid and Low at 390x844. In 14 courses every great sight is in the
picture for at least 13% of the race. Median ms at 1920x1080: High 3.5 on the RTX 3070 Ti;
Mid 9.1 and Low 4.3 on Intel Iris Xe (Jungle there: 19.4 and 5.5). Painting takes about 0.13 s.

Later the same day: over three rounds of loads the GPU object counts stay level (120
geometries, 43 textures, 73 programs), and a Mid 1080p60 export gives 6,721 frames, 112 s
with sound, in 54 s, and decodes without errors.

**Not verified:** a physical phone and a full High export.

## 2026-12-25 — Dark Forest / Selva Oscura (steps 2 to 4)

A new world, `selvaoscura`, in the menu and in the random pool of **generator 7**.
Versions 3 to 6 keep their own pools, so old links open the same races. The race
starts on a hollow branch in the treetops, drops to the muddy forest floor, passes a
stepped temple under one great light beam, enters a cave through a stone face, and ends
in an underground plaza lit by torches. The track changes from wood to mud, grass, stone
and cave rock. Only the look changes: the same seed has the same winner in any world.

**How it is built.** `shared/darkForest.ts` decides where the cave fits (it needs rock
above it), and `curate` prefers seeds that have one. `DarkForestLayout` and `CavernLayout`
are pure plans; `DarkForestWorld` and `DarkTrack` draw them. `DarkForestAir` holds the
light of each stretch as a function of distance, `DarkForestLight` the beams, mist and
baked cave glow. The world is built in a `PLANNING` state, camera shots are checked
against it, and the tier is applied after, so every tier gets the same shots.

**Spectators.** `DarkForestCastLayout` seats them at track height on stumps, broken
columns, boughs and lianas; `DarkForestPuppets` models a jaguar, a masked warrior of an
invented people, a tree boa, a sloth, a capybara with a bird on its head, and stone idols
whose eyes light up. They watch the marbles all the time and cheer when they come close.
`DarkForestLife` adds butterflies, macaws, bats and caiman eyes; frogs sit on the track's
rim. Animal calls and cave drips are in `shared/audio/wildScore.ts`, on the crowd's volume.

**Also faster everywhere:** `StaticVisibility` builds its index about four times faster
with the same answers (80,000 random checks in four maps).

**Evidence.** Typecheck, **401/401 tests** (13 new) and production build pass. Six courses
and two split races inspected in pictures on High, one on Mid, and Low at 390x844. A 1080p60
Mid MP4 of 92.6 s with sound (5,559 frames, 52 s) decodes. Three rounds of loads and tier
changes return to the same GPU object counts. Median ms at 1920x1080: Low 1.2, Mid 2.9, High
3.6 on the RTX 3070 Ti; Low 7.2 and Mid 20.4 on Intel Iris Xe (Jungle there: 5.5 and 19.4).
Pictures: `artifacts/acceptance/2026-12-25-dark-forest/`.

**Not verified:** a physical phone, a full High export, and a person listening to the calls.

The stakeholder's ideas were reviewed in `STAKEHOLDER_IDEAS_2026-12-25.md`. Main finding:
the winner always starts in the front row, because marbles never leave their lane.

## 2026-12-25 — three graphics tiers, Low / Mid / High (step 1 of the Dark Forest work)

User approved this order: (1) fix the rendering problems and build three tiers,
then show before/after pictures; (2) Dark Forest: forest and temple; (3) cave and
abandoned mine; (4) puppets, sounds, video export and phone size. Step 1 is done
on the local branch `feature/graphics-tiers`. Nothing pushed or deployed.

**Tiers** (`client/render/presets.ts`). Low: as light as before, plus shadows under
the marbles in bowls. Mid: sun shadows near the race, computed grain and relief,
fuller plants, moving water. High: cascaded shadows, photo surfaces (6.4 MB, CC0
Poly Haven, loaded per race), dense ground cover, contact shading, light shafts,
lens blur, glass marbles reflecting the map, four sub-pixel-shifted draws per
exported frame instead of 4K supersampling. The old Ultra opens High.

**Live and export are separate now.** `liveQuality.ts` picks the live tier from
measured milliseconds, may draw Mid at 80% size, and goes down one tier if the
real race stays under about 42 fps. `GraphicsPanel.tsx` offers Auto/Low/Mid/High and
remembers it. The export panel still previews the export's tier while open.

**Old problems fixed.** Sky, embers and smoke far too dark on Low (missing colour
conversion); pale halo instead of a shadow under marbles; river frozen in split
races; sky cut by the far plane on long courses; speed test timed queued work
rather than drawing; 17 s first visit, now about 11 s (`RaceScene.warmUp()`).

**New modules.** render: `SunShadows`, `ScreenEffects`, `worldLight`,
`surfaceTextures`, `noiseTexture`, `leafAtlas`, `MarbleProbes`, `waterMaterial`,
`liveQuality`, `subPixel`. scene: `SceneryModels`, `GroundCoverLayout`,
`SceneryDetail`, `GrandPrixCover`. Physics, generators, RNG streams, camera plans and
frozen outcomes are untouched: extra scenery is built after the camera plan.

**Evidence.** Typecheck, **388/388 tests** and production build pass. Built-app
checks pass: 30/60/120 Hz parity, seeks, restart and shutter in Low (390x844), Mid
and High; two rounds of six maps in three tiers leave no GPU objects behind; a
full 720p30 Low MP4 with sound (2996 frames) downloads and decodes. Pictures:
`artifacts/acceptance/2026-12-25-graphics-tiers/`.

**Unfinished: a full High 1080p60 MP4.** The computer stopped at about 12:33 while
one was exporting and a second GPU test ran beside it. Windows recorded Kernel-Power
41 with no stop code, so the cause is unproven; earlier sudden stops are on record
for 27 November (no code) and 17 December (0x10E, video memory). Run GPU work one
job at a time and watch temperature. Before the last savings High exported about 24
frames per second in Jungle, so a 100 s race takes around 4 minutes.

Median ms per live frame at 1920x1080:

| | Jungle | Desert | Glacier | Magma | Grand Prix | Space |
|---|---|---|---|---|---|---|
| Low, Intel Iris Xe | 7.5 | 5.3 | 5.9 | 3.5 | 5.0 | 1.2 |
| Mid, Intel Iris Xe | 18.3 | 18.2 | 11.9 | 11.2 | 13.0 | 5.6 |
| Mid, RTX 3070 Ti | 2.6 | 3.2 | 1.7 | 1.3 | 1.3 | 2.5 |
| High, RTX 3070 Ti | 6.1 | 2.8 | 2.4 | 2.4 | 2.8 | 1.0 |

**Not verified:** a full High export, a physical phone, and a person watching full motion. **Known
limits:** lava ponds keep straight edges; loading a race still spends about a second
painting marble patterns.

**Next safe step:** step 2. The Dark Forest needs a new generator version for the
random pool; `PALETTE_NAMES` and `PUBLIC_WORLD_NAMES` are frozen for existing ones.

## 2026-10-24 — volcanic mascots, higher main lake and quiet living lava

Latest user steering supersedes the previous all-basin finish cap: raise the
main lake further but keep it below the finish; scattered ponds may sit above
the finish at their own local elevations. User approved fire dragons inspired
by Volvagia's serpentine silhouette, ember salamanders and basalt golems, and
requested barely noticeable lava movement, occasional tiny bubbles/bursts and
sparse sparks. Work remains local; preserve the earlier dirty tree.

The main lake rises another **3 m**, with a shaped rock bank inside its reserved
footprint and clipping restricted to the inner basin. Its finish ceiling and
lowest-course clearance remain. Ponds now use their own terrain rims without a
finish-height cap and can appear throughout the course's elevation range.
`LavaLife.ts` adds 12 mm surface motion, tiny bubble domes on 19–33 s individual
cycles, and brief three-ember bursts. Light uses a stable subset. All effects
use absolute simulation time and fixed buffers; the basin surface remains one
draw, with one instanced bubble draw and one small Points draw added.

`MagmaCharacters.ts` builds original copper fire dragons with coils, horns,
flame-like manes and belly plates, spotted charcoal salamanders, and faceted
basalt golems. Static geometry is merged and cached by the existing Workshop.
Magma's palette no longer uses the placeholder robot. Up to four spectators
(dragon/salamander/dragon/golem) occupy safely reserved stands; unsafe positions
are omitted. Platforms reach the actual rocky ground. Both regular and graph
Magma races have the new cast. Graph cheering uses physical edge distance;
regular cheering now reads the sampled presentation pose for export subframes.
Every animated mascot fits its 2.65 m reserved horizontal footprint.

Files: `LavaLakeLayout.ts`, new `LavaLife.ts` and `MagmaCharacters.ts`,
`Characters.ts`, `MagmaWorld.ts`, `World.ts`, `GraphWorld.ts`, `RaceScene.ts`,
Magma's cast types/palette, existing lake tests, new mascot/lava-life tests and
browser capture/parity helpers. Physics/generator/RNG streams and frozen race
outcomes remain unchanged. Typecheck, **362/362 tests**, production build and
`git diff --check` pass. Existing build warnings remain.

Final production evidence: `artifacts/acceptance/2026-10-24-magma-living-final/`
and `2026-10-24-magma-living-light-final/`. Desktop and 390x844 Light public graph
captures pass 30/60/120 Hz parity including mascot and bubble/spark poses,
backward seeks, confetti, restart and applicable camera-cut shutter checks,
with no captured browser errors. Main-lake height assertions exclude local
ponds, as requested. `mascots.png`, lake close-up and tiny bubble formation/burst
frames were visually inspected. `lava-life.json` records the bubble radius and
brief spark alpha values followed by a settled frame with neither visible.
Earlier `magma-mascots-*` captures precede the final graph leader-sampling fix.

No encoded MP4, physical-phone or human full-motion acceptance is claimed.
No commit, push or deployment. Built app remains on port 5004. Next safe step:
review the cast/lava in motion and tune art to actual user feedback.

## 2026-10-24 — slightly higher Magma lake and scattered ponds

User requested another small lake-level rise, always below the finish line,
plus sporadic lava ponds. The main basin rises **55 cm** while retaining its
rock banks. `lavaLevelCeiling()` caps lake/pond surfaces, including their 2 cm
render lift, at least 3 m below the actual finish anchor. The main lake also
retains its stricter lowest-course clearance.

`buildLavaPonds()` targets three to five smaller, irregular basins on an
independent cosmetic stream. It searches low terrain around the course, reserves
the entire footprint against the course/camera, main lake, other ponds,
volcanoes, props and billboards, and rejects deep shafts or imperceptible pools.
Higher rocky ground stays dry. The lake and ponds share one geometry/material
and draw call, and use the existing absolute-time orange lava animation.
Regular and graph worlds share the same placement, terrain and mesh functions.
No simulation, race result, generator version or prior character work changed.

Files: `LavaLakeLayout.ts`, `MagmaWorld.ts`, `World.ts`, `GraphWorldLayout.ts`,
`GraphWorld.ts`, existing Magma tests and capture metadata/height assertions.
Typecheck, **356/356 tests**, production build and `git diff --check` pass.
Final desktop/portrait captures pass finish-height assertions, actual 30/60/120 Hz
parity, backward seeks, restart/confetti and applicable shutter checks, with zero
captured browser errors. Existing build warnings remain.
Final evidence: `artifacts/acceptance/2026-10-24-magma-ponds-desktop-final/`
and `2026-10-24-magma-ponds-portrait-final/`. The desktop MAGMASHOW/g6 layout has
three ponds; the 390x844 Light FORK007/g5 layout has five. Both overviews were
visually inspected. Earlier captures without the `final` suffix use an
intermediate placement search. Physical-phone/full-motion/encoded-MP4 review
remains open. Local development only; no commit, push or deployment.

## 2026-10-24 — reference rivals, modest scene polish and a contained Magma lake

User requested marble characters from the WhatsApp reference, readable rolling
detail, a small graphics improvement to tracks/environments, and a visible lava
lake in Magma's lower landscape without flooding the map. Development remains
local; preserve the earlier uncommitted Magma art and deployment documentation.

`RivalRoster.ts` contains Blaze, Frost, Clover, Shadow, Bolt, Violet, Ember,
Surge, Pinkie, Pearl, Aurum and Nova. A named cosmetic stream selects eight
distinct rivals per race. Names/colors in regular and graph HUD snapshots and
the encoded broadcast agree with the rendered cast. `RivalEmblem.ts` supplies
shared vector emblems; marble textures add swirls, asymmetric broken orbit lines,
small flecks and inlays. Per-character metalness, clearcoat and packed linear
roughness/relief maps distinguish materials. Geometry remains shared, maps are
disposed on replacement, and Light uses smaller maps and no bump sampling.
RaceSpec names/traits, generators, simulation, finish order and timing are intact.

Scene polish adds derivative-filtered material grain/normal relief to selected
roads, timber, rock and terrain, thin neutral reflection cards, and a common
surface-world sky with quiet clouds and sun haze. Detail uniforms disable the
added grain/clouds in Light and survive preset switches without allocation.
These shader changes add no draw calls or texture downloads. Magma's terrain
alone increases from 64 to 128 subdivisions to support the basin shoreline.

`LavaLakeLayout.ts` selects one bounded basin outside the complete track/camera
corridor, with a high liquid surface inside its rocky banks and an irregular
shoreline. Terrain is lowered only inside that footprint. The lake clips against
the actual terrain triangles; higher ground remains dry. Billboards, ordinary
props and volcanoes reserve the basin. Both regular and public graph worlds use
the same layout/mesh functions. Slow orange convection and dark crust animate
from absolute simulation time; existing discrete volcanic flows remain.

Verification: typecheck, **351/351 tests**, production build and `git diff --check`
pass. Existing Tailwind sourcemap and chunk size warnings remain. Six-world
production desktop captures and the 390x844
Light Magma graph path include seam/pole checks, actual 30/60/120 Hz parity,
backward seeks, restart, confetti and applicable cut-safe shutter checks. Evidence
is under `artifacts/acceptance/2026-10-24-graphics-*/`, with final Magma art in
`2026-10-24-magma-basin-final/` and `2026-10-24-magma-basin-light-final/`.
Earlier same-day `magma-lake-*` captures show superseded lake art. The twelve-rival
material study is `2026-10-24-graphics-gp-high/rivals.png`.
All final capture tools exit successfully with zero captured browser errors and
zero color-texture seam/pole differences. Desktop lake close-up/overview, GP
material study and Jungle race frames were visually inspected. Browser screenshots
are desktop GPU evidence; capture/readback timing is not a phone FPS benchmark.

No new encoded MP4, physical phone, listening or human full-motion acceptance is
claimed. No commit, push or deployment. Local built app: port 5004. Next safe
step: review the new art in motion, especially rival similarity at phone distance
and the lake's visibility from ordinary chase views, before further art tuning.

## 2026-10-12 — local Magma art pass: cooled rock and discrete orange flows

User wants a rock landscape with lava flows and decoration, rather than an
all-over glowing vein pattern, and orange rather than yellow lava. Explicit
steering: development only; no commit, GitHub push or Replit update/deploy until
new notice. Preserve the previous uncommitted publication documentation.

`MagmaWorld.ts` now gives the terrain a non-emissive, static, subtly mottled rock
material. The separate lava material uses a softer orange/red range and lower
emission. Some craters are dormant, with no molten ribbons, sparks or smoke;
active craters have dimmer orange sparks and less opaque smoke. The cone occupies
72% of its existing reserved radius so its streams can continue onto nearby
ground without expanding the formation's clearance footprint. Ribbons use actual
rendered-terrain triangle heights in regular and graph worlds. Existing basalt
boulders and the rock half-channel remain. Palette ground/fog colors are quieter;
marble colors, simulation, generators and frozen outcomes are unchanged.

Files: `client/scene/MagmaWorld.ts`, `World.ts`, `GraphWorld.ts`,
`shared/palette.ts`, the existing Magma test fixture caller/label and README.
Final typecheck, **344/344 tests**, production build and `git diff --check` pass.
Final built desktop MAGMASHOW/g6 and Light 390x844 FORK007/g5 captures pass actual
30/60/120 Hz parity, backward seeks, restart, confetti and applicable camera-cut
checks. Desktop ground/flows and both initial desktop/portrait views were
inspected. Evidence: `artifacts/acceptance/2026-10-12-magma-rock-final/` and
`2026-10-12-magma-rock-portrait-final/`. Earlier same-day captures are intermediate
art states. This is desktop browser evidence, not physical-phone or human
full-motion acceptance; no new encoded MP4 gate was run for this art pass.

Mascot direction proposed: friendly charcoal/basalt dragons with copper horns,
paired with ember salamanders with orange spots. These are suggestions, not
implemented species; the current cast remains unchanged. Further art grading
and mascot choice can continue locally. No commit, push, paid Agent or deployment
was performed. The read-only Git fetch preceding the development-only steering
returned the same `6e57364` main; no newer Replit port-fix commit was visible then.

## 2026-10-12 — user confirms publication; Replit handoff documented only

The user reports the app is now published and asked only to document the supplied
Replit Agent handoff. Added the report and its limits to `docs/DEPLOYMENT.md`.
The Agent synced `6e57364`, moved development Vite from 5173 to 5000 and the API
from 5000 to 5001, restored the workspace preview workflow and a project note,
and reported successful typecheck, 344 tests, production build, built-server
response and preview proxy health/JavaScript checks. It said `package.json` and
`vite.config.ts` remain changed locally on Replit and were not pushed to GitHub.

The no-WebGL preview fallback, external access-gate 403, existing build warnings
and the Agent UI's "Free — No credits used" result are recorded as reported
evidence. No actual Replit diffs, hosting bill or machine settings were inspected
in this turn. The quoted status panel was stale; publication is user-confirmed.
Production should retain its built Node/static/API process on port 5000; the
reported port split concerns development preview. Future sync must reconcile the
unpublished Replit configuration changes before pulling over them.

Only this checkpoint and deployment documentation changed. No runtime edits,
commit, push, Agent call or redeploy. Verification: documentation diff review and
`git diff --check`; no application tests rerun for this documentation-only task.
Human motion/audio, actual phone and hosted cold-start/resource checks remain open.

## 2026-10-12 — warp removed, app attribution and conservative deployment handoff

User requested completion of pending active development, removal of Space warp,
no repository address in frontend/UI/UX, a push to GitHub main, and a conservative
Replit update with no paid Agent. This authorization supersedes the historical
no-commit/no-push/no-deploy stops below. The user chose manual Replit controls if
sync requires extra complexity. Preserve the earlier complete development batch
and frozen fixtures; future optional roadmap items remain separately scoped.

Removed Space's near-camera speed streaks, launcher/exit portals, envelope helpers
and FOV modulation from v1 and v2. Cosmic scenery and transparent tubes remain;
physics, generator versions, duration and finish order are unchanged. Space update
no longer needs a decorative leader distance. Preview and MP4 share the same
camera paths. `client/branding.ts` now uses `canicarrera.replit.app`; scanning
client source and the production JS finds no source-repository address. The new
outro and 320px Light split frames were inspected.

Updated existing Space/public graph tests for steady chase FOV and retained
seek/resource checks; removed the obsolete warp-envelope test. Typecheck,
**344/344 tests**, production build (113 modules) and `git diff --check` pass.
Existing Tailwind sourcemap/large-chunk warnings remain. Desktop Space and 320px
Light public-branch captures pass actual 30/60/120 Hz parity, backward seek,
restart, confetti and cut-safe shutter checks. The UI harness now fixes its own
Circuit fixture independently of the requested export race; the initial attempt
incorrectly compared a requested Space graph with a hardcoded GP spec. Corrected
production UI rerun passes all twenty frozen HTTP fixtures, setup at 1280/320px,
clipboard links, exact offline fallback, Auto Next and generation-failure recovery.

Space public-branch MP4 fully decodes: 2807 H.264 frames, 93.566667/93.568 s video/
AAC, 7193 monotonic packets, four cut-boundary keyframes and twelve encoder-input
comparisons (BT.709 SSIM .999263–.999456). Audio mean -19.2 dB, peak -2.2 dB.
Evidence: `artifacts/acceptance/2026-10-12-space-export-final/`,
`2026-10-12-space-no-warp/` and `2026-10-12-space-portrait/`. Regular g6 Space
also fully decodes: 3361 frames, 112.033333/112.042667 s video/AAC, 8613 monotonic
packets and six encoder-input comparisons, BT.709 SSIM .999113–.999615. Audio
mean -18.6 dB, peak -2.2 dB. Evidence is in
`artifacts/acceptance/2026-10-12-space-regular-export/`. Both final MP4 verifiers
pass; no required automated implementation check remains.

Production server on Node 22.22.2 was pinned to one CPU core. Twenty-four API
requests in pairs across unconstrained, Space, Space/Jungle branches, Magma and GP
all completed with validated requested palettes: median 1.616 s, p95 8.711 s,
max 9.428 s. Local sampled memory peaked around 140 MiB. The first Node harness
attempt hit an idle keep-alive reset; the final run uses fresh HTTP connections.
These are laptop measurements, not hosted Replit/cold-start evidence. Start with
1 vCPU / 1 GiB, max one machine, or the smallest supported pairing. `.replit`
comments document the target but cannot apply machine settings.

Replit MCP confirms the existing published URL, but exposes no Agent-free Git
sync, write/command or machine-size control. No paid Agent or publish operation
was invoked. Actual deployment settings and latest workspace sync are unverified;
republishing now could deploy old code. `docs/DEPLOYMENT.md` records the manual
pull/settings/single-republish steps and separate Autoscale usage costs. Human
full-motion/audio and real-phone acceptance remain open. No release version bump
is implied by automated implementation evidence.

## 2026-10-10 — active development batch implemented and automatically verified

The autonomous implementation batch now includes all six public worlds, public
split/merge setup and v2/g5 dispatch, longer g6 races, widened wood log, volcanic
rock channel, richer Space/glass tube/warp, longer cinematic inserts, grounded
riverbank dressing and adaptive terrain-founded mountain shoulders. Preserve
the large existing dirty tree; no commit, push, deployment or version bump.

Current suite **345/345**, typecheck, production build (113 modules) and
`git diff --check` pass. The existing Tailwind sourcemap and >500kB chunk warnings
remain. Twenty frozen HTTP/spec/outcome fixtures match: eleven v3 plus nine
public g5/g6 fixtures. Final production UI checks pass at 1280px and
320px, including public Space branches, clipboard replay, exact offline fallback
and a recoverable generation-failure notice retaining the previous race.
Logs: `2026-10-10-final-frozen-tests.log`, `2026-10-10-final-frozen-ui.log`
under `artifacts/acceptance/`. The write-once public fixture tool refuses to
overwrite history; ordinary verification uses `npm.cmd test`.

The 200 public seed matrix initially accepted 163/200. Bounded earlier-split
fitting raises this to **187/200**, all complete/readable at >=7 px, with
**+19.998 seconds mean** relative to the selected raw layout. 186 use both
routes; curated generation excludes the remaining one-route case. Thirteen
requested seeds remain legitimately rejected with 422; random curation skips
them. Report: `artifacts/acceptance/2026-10-10-public-fork-coverage-fitted.json`.
The separate twelve paired g6 cases measured +19.89 s (19.72–20.08).

Mountain coverage keeps the full geometry/foundation/camera checks. The fixed
g4 matrix improves desert 28->36/120, glacier 81->101/120; g6 reaches 49/120 and
115/120. Smaller shoulders have the same independent triangle proofs. Actual
MOUNTAIN002/desert/Circuit/g4 compact-passage traversal and overview were captured
and inspected. Light shoreline adds two stable instanced draws; rocks reserve
their full footprint against terrain, track and signs. Graph Jungle's river
crosses only its common exit and uses carved triangle heights for foundations.

Public branch Rock/audio MP4 already fully decoded: 2807 frames/93.55 s,
7193 monotonic packets, all cut-boundary keyframes and twelve renderer-input
comparisons pass BT.709 SSIM .995633–.999363; AAC mean -19.2dB/peak -2.2dB.
Its same-page lifecycle passed 96 loads/384 presets, two real exports,
cancellation/draw/setup/context failures, restored WebGL and Auto Next/Replay.
Final Space branch lifecycle passes **104 loads/416 switches**, native GPU/
listener/encoder/port/RAF plateau, two real exports on one page, actual WebGL
restoration, all four export failure paths and Auto Next/Replay. Natural Standard
foreground playback: **93557 ms, 13464 frames**, zero hidden frames, 6.9/7.1 ms
median/p95 intervals, no >33ms intervals and zero unhandled exceptions. Synchronized
GPU draw p95 Light/Standard/High .5/.6/.6 ms on this RTX laptop; this is not phone
evidence. Full report:
`artifacts/acceptance/2026-10-10-final-recovery/native-1080p30-rock-cpu1-1791658285901/lifecycle.json`.

The final public Space branch H.264/AAC MP4 fully decodes: **2807 frames**,
93.566667/93.568 s streams, 7193 monotonic packets, four cut-boundary keyframes
and **17 reference comparisons**, including five warp entry/cruise/exit frames,
pass BT.709 SSIM **.999135–.999455**; AAC mean -19.2dB / peak -2.2dB. Its
`video-validation.json` sits beside `lifecycle.json` above. The separate g6
SPACESHOW MP4 fully decodes too: 3361 frames, 112.033333/112.042667 s streams,
8613 packets, five warp references, SSIM .998743–.999615, AAC -18.6/-2.2dB.
That video's first lifecycle attempt failed a cold-vs-warm lazy-upload comparison
(20 vs34 uploaded geometries), not a decoded-video gate. The harness now draws
the same warm-up poses before comparing restoration; the final rerun passes.
Keep the original failure evidence distinct from the successful rerun.

Final source adds Jungle cast reservations and omits floating
section hoops after production revealed they blocked the waterfall view. The
integration test now uses actual log/furniture meshes and passes. Final Light
390x844 reveal lasts **5.291s** (+2.291s), both leading racers stay framed; images
and cadence/seek/cut checks were inspected. Evidence:
`artifacts/acceptance/2026-10-10-shore-reveal-final/`.
Final Magma portrait, Space warp portrait, compact mountain traversal and GP/
railway split/merge frames were captured and inspected. Railway sleepers now use
the complete physical frame, keeping every corner below the running floor; the
last cosmetic transform/color correction was checked by independent corner
tests and `2026-10-10-rail-fork-corrected/` production captures after the full
lifecycle run. It changes neither allocation counts nor race/camera physics.
Source and dist are current. No required automated development check remains.
Local production server session 17284: `http://127.0.0.1:5003/`.

Physical-phone and human full-motion/audio acceptance remain unperformed. The
future product roadmap (editor/AI, named marbles, commentary, shorts,
tournaments, deployment settings) remains separately scoped; see TODO audit.
Next: human full-motion/warp/art/audio review and physical-phone acceptance;
address actual findings before considering beta.3 publication. The beta.1
release identifier remains unchanged; implementation evidence is not a release.

## 2026-10-10 — Space, duration and public branch integration (in progress)

Latest user steering: Magma must keep a rock half-channel; unify orbital choices
as Space with richer cosmic scenery and a cinematic warp passage; keep the glass
tunnel; extend accepted cinematic shots by a stable random 2–3 seconds; make new
races about twenty seconds longer. These supplement the autonomous backlog work.

Implemented g6 for new unseeded creation, leaving seeded unversioned g3 and
explicit g4 reconstruction intact. The legacy palette list is frozen. New world
roll/setup show six choices: Space, Jungle, Desert, Glacier, Magma and Grand Prix.
The expanded g6 course preserves slopes/topology and calibrates duration with
the frozen v1 simulator. Twelve paired cases across six grammars measured
**+19.89 seconds mean (19.72–20.08)**, all finished. Scoring shifts only g6's
duration taste window. Historic specs/outcomes remain covered by frozen tests.

SpaceWorld/SpaceLayout draw procedural planets, rings, neutron-star jets, a
black-hole feeding star stream, galaxies, comets, ships and humanoid visitors.
Phone presets use stable subsets. Warp is visual only: launch/exit rings,
surrounding streaks and a smooth eight-degree FOV envelope. It ends >=65 metres
before the v1 finish; short courses omit it. All animation uses sim time and
backward seeks/preset changes retain resources. Space bodies reserve complete
ring/accretion envelopes against the full physical course. Magma now has a
procedural basalt inner channel and darker outer shell.

Camera inserts now receive seeded 2–3-second extensions; shifted windows/scales
still pass the complete swept visibility gate. Unsafe extended views are omitted.
Main chase keeps its 75% budget. Portrait non-road countdown now targets the
actual grid centre. Production desktop Space and Light portrait Magma captures
were inspected; Magma grid/front contenders remain framed. Current last complete
suite: **334/334**, typecheck/build pass. Artifacts:
`artifacts/acceptance/2026-10-10-space-extension-tests.log`,
`2026-10-10-space-desktop/`, `2026-10-10-magma-rock-portrait/`.
The earlier real Magma H.264/AAC export completed (2140 frames, ~75 MB);
decoding/new longer-generation exports still need their separate final gates.

Public branch integration is underway in shared/publicRace.ts, RaceScene,
GraphWorld, API/link/store types, score dispatch and the existing export loop.
Graph presentation/readability shares the server's Float32 contact/composition
math; 320-wide portrait is included. Public g5 extends the common exit, retries
seeded geometry only if unreadable/incomplete, and keeps the internal fixtures
unchanged. Cross-route gaps are explicitly separate-routes, never fake metres.
Graph billboards/props use structural scenery courses over all physical edges;
no graph is cast to v1 Track. Jungle/Magma shells flatten at welded junctions.
Public consumers compile, but **the branch selector is not enabled yet**.
The expanded public graph suite is running; browser, integrated MP4, broader
seed and lifecycle gates are next. Local production server session 52783 was
started on port 5003, but needs restarting to serve the newly built server.

No commits/push/deployment. Human full-motion/audio and physical-phone acceptance
remain unperformed. Original pending shore dressing and legitimate mountain-fit
coverage also remain open. Preserve the substantial pre-existing dirty worktree.

## 2026-10-10 — Jungle half-log and volcanic Magma (continuation in progress)

User authorized autonomous continuation of the active backlog while away and
requested a wider half-log Jungle track plus a volcanic Magma world. Preserved
the existing dirty worktree; no commit, push or deployment.

Jungle now draws separate pale heartwood, dark longitudinal bark, thick exposed
cut rims and capped end grain. Procedural grain and knots need no fetched assets.
The upper opening is 16% wider; the lower bowl is unchanged over the entire v1
marble angular envelope, preserving physical contact and race outcomes. No F1
kerbs on the log. `LogTrackLayout.ts` owns the renderer-free section and vertices;
`LogTrackWorld.ts` owns the three meshes/materials.

Magma's existing world ID now selects a surface biome with flowing crust/lava
terrain, safely placed cratered volcanoes, moving lava ribbons, staggered
ballistic eruption sparks, soft rising smoke and drifting ash. It keeps the
original palette list order and marble saturation/lightness, so existing specs
and frozen seed outcomes remain intact. `MagmaLayout.ts` owns conservative
mountain/effect footprints; `MagmaWorld.ts` owns animation and shaders. Animation
uses absolute simulation time, with stable Light/Standard/High particle subsets.
Added low basalt rocks instead of using the glacier's tall shard silhouettes.
Moved Magma from orbital to surface worlds in manual setup.

Verification so far: **324/324 tests** (including 14 new geometry, clearance,
outcome, backward-seek and preset checks), production build pass. Initial real
JUNGLESHOW/MAGMASHOW desktop captures and cadence/restart/shutter checks passed;
images inspected. Initial Magma lava was too bright and shard scenery was wrong;
both refined, portrait captures underway. Test log:
`artifacts/acceptance/2026-10-10-log-magma-tests.log`. Windows sandbox blocks
artifact/Vite temp writes; standard build/capture commands run with approved
escalation. No physical phone, subjective listening or human full-motion claim.

Next active work: finish visual browser/export/lifecycle gates, then integrate
renderer-free graph composition/readability curation and full graph world/preset
scene before enabling public v2/g5 links/API/setup.

## 2026-10-09 — continuation: internal fork rendering and honest observations

User asked to continue the reward/effort sequence. Preserved the existing dirty
worktree. No commit, push, deployment or public branch toggle.

Mountain coverage is now measured using link-safe seeds, generator 4, all six
grammars and actual rendered-ground heights: **240 cases**, 20 per grammar/world.
Desert places 28/120 mountains; glacier 81/120. Per-grammar placement counts in
descenso/helice/guantelete/acantilado/serpiente/circuito order are desert
3/3/5/6/4/7 and glacier 17/12/17/17/17/1 (each out of 20). Most omissions are
mountain-fit rejection; two glacier helices have no safe bore even without the
mountain. Kept the safety gates intact. This supersedes the earlier small-sample
coverage uncertainty, not the actual mountain geometry. Reproduce with
`npm.cmd run measure:mountains`; report is
`artifacts/acceptance/tunnel-mountain-coverage.json`.

Internal fork presentation is implemented in `GraphTrackPresentation.ts` and
`GraphPresentationTimeline.ts`: four physical road meshes with welded endpoints,
Float32 triangle contact, weak CPU ownership, explicit GPU disposal, a bounded
120 Hz trace, physical fractional node interpolation, persistent route identity,
and cut-safe shutter queries. Roads draw both actual branches with a real gap;
there is no fictitious central route. Preview queries do not mutate physics.
The camera selects the leading battle on the common approach and holds both
routes through those contenders' merges plus >=0.75 s and a stable common-edge
leader threshold. It does not wait for the entire tail. Portrait turns the course
vertically and reserves space above it for the broadcast panel.

The initial whole-pack camera made racers 2 px wide; a tighter composition fixed
that, but a real overlay probe then found portrait occlusions. Final framing
fits actual surfaces/subjects in the camera basis and reserves the HUD. Final
FORK007/FORK003 desktop/portrait captures have **zero selected-racer overlay
occlusions**, 7.2/9.6 px minimum portrait racers, 28 images and no browser
exceptions: `artifacts/acceptance/internal-fork-hud-safe/`. Earlier diagnostic
captures remain as evidence, not current acceptance. `capture:fork` now fails on
overlay occlusion. Its `drawMeanMs` is CPU submission cost, not GPU throughput.

`TerrainLayout.ts` now has `buildGraphTerrainHeightfield`, carving against every
placed edge with the existing triangle-height contract; the v1 wrapper keeps its
original sample order and arithmetic. The Vite-only fixture under
`client/internal/fork-preview.html` draws real all-edge terrain, patterned
marbles, route paint and the shared pixel broadcast. It is not a production
build entry. Start `npm.cmd run dev:web -- --host 127.0.0.1 --port 5174`, then
open `/internal/fork-preview.html?seed=FORK007`. No new public selector/link/API.

`shared/graphObservation.ts` supplies current standings, discriminated physical
metres / separate routes / finished time gaps, bounded tension, stable common-edge
overtakes, route-use counts, entry-to-merge order inversions and separate v2 taste.
It observes every physical tick without changing simulation RNG or outcomes.
`shared/audio/graphScore.ts` reuses all seven arrangements, actual contact/finish
events, confirmed common-edge pass cues and one quiet split-entry cue. Sparse IDs
get stable distinct audio seats. `buildScore` and `BroadcastOverlay` accept only
the structural data they use; neither needs a fabricated v1 Track/RaceSpec.
Bilingual split/merge/gap labels are in `i18n.ts`.

200 complete analytical fork traces finish all eight racers; 199 use both routes,
143 have actual entry/merge pair-order reversals. **132/200** meet the current
>=7 px landscape/portrait selected-racer threshold with HUD space reserved.
The other 68 need camera/layout refinement or rejection before public support.
The report ranks only readable cases; this is not yet public/server curation.
`npm.cmd run measure:fork -- --output=artifacts/acceptance/internal-fork-hud-safe-coverage.json`
reproduces the report. Raw physics taste alone must not expose unreadable seeds.

Verification: **310/310 standard tests**, typecheck and production build pass.
Test evidence: `artifacts/acceptance/internal-fork-final-tests.log`. The shared
overlay/terrain production regression passes all ten worlds in desktop/portrait:
`artifacts/acceptance/all-world-fork-foundation-2026-10-09/`, 20 cases, 192 images,
88 cut checks, accepted static pass-by on every world, identical aspect plans.
Frozen v1 specs/outcomes remain intact. Existing Three chunk/Tailwind sourcemap
build warnings remain.

Actual internal FORK007 1080p30/Rock export uses the production WebCodecs encoder,
offline audio renderer and the fixture's same draw function. It does not exercise
the public export UI or full-world RaceScene lifecycle. Initial MP4 fully decoded
and matched 16 inputs, including split/merge cuts and physical route crossings.
Final camera export is at `artifacts/acceptance/internal-fork-export-hud-safe/`:
2104 frames, 35,248,405 bytes, 36.4 s encoding. Full video/audio decode passes:
70.133333/70.144 s, 5392 monotonic packets, all 16 encoder-input comparisons
pass BT.709 SSIM 0.999010–0.999598, four requested cut-boundary keyframes;
audio -19.0 dB mean / -2.2 dB peak. Verification is in `video-validation.json`.
Reproduce with `npm.cmd run export:fork`, then
`npm.cmd run verify:apex-video -- artifacts/acceptance/internal-fork-export`.
The verifier explicitly identifies the internal v2 manifest and reconstructs
its duration with the graph engine; the public v1 factory remains unchanged.

Added production JUNGLESHOW waterfall preset captures at 53.5/55.5/56.3 s:
`artifacts/acceptance/waterfall-presets-2026-10-09/light-portrait/` and
`high-desktop/`. Both actual 30/60/120 cadence, reverse seek/restart/confetti and
cut/shutter checks pass with zero browser exceptions. Both leading racers stay
in frame during the reveal; after the return to chase at 56.3 s, the leader stays
in frame and the second racer is behind the chase view. Images inspected. The
fall is present but the overhead river composition still looks sparse and
geometric, especially in Light. This is a polish finding, not a completed human
moving-scene or physical-phone acceptance claim.

Next: integrate readable-case curation and a complete graph scene/world/preset
adapter, then public v2/g5 factory dispatch, API/links/setup and branch lifecycle
recovery. The existing app still rejects v2 and supports g3/g4. Branches remain
internal until these consumers and public MP4/recovery gates pass. Physical
phones, subjective listening and human full-motion review remain unperformed.

## 2026-10-09 — static pass-by cameras, terrain passages and internal forks

This entry supersedes the older continuation entries below. User authorized
working through pending development by reward/effort and added static cinematic
pass-by shots on every world plus environmentally justified tunnels.

Completed presentation work: desert railway (rails/sleepers/ballast/trestles,
Circuit default), accepted waterfall reveal, brighter jungle terrain and separate
low-plant/water reservations, glacier transformed-tip footprint, encoded hard-cut
keyframes, and a fixed camera ahead of the racers. Pass-by position **and rotation**
stay static while actual trace travel crosses the station; no speed boost. Channel
worlds use a higher station to clear the rim. All ten worlds use the same planner
and actual visibility gates, four aspects, protected finish/start and shot budgets.
The first jungle pass-by attempt failed rim visibility; increasing station height
resolved it without bypassing occlusion. A seed can still fall back to chase if
no safe optional station exists.

Desert mines now pass through a broad rocky ridge; ice caves through a glacier
mountain. New pure `TunnelMountainLayout.ts` supplies lofted terrain, buried
foundations, rough crest, sloping foot shoulders, two open portal faces and the
expanded prop reservation. Foundations query the actual rendered ground triangles
(cached `TerrainLayout.meshHeightAt`), not just the smoother analytical height;
an independent Three.js ground-triangle ray check proves burial. Terrain is built
before tunnel selection. Candidates must fit their mountain, the full chase/track
bore through both approaches, and
non-local course envelopes. Unsafe passages are omitted together with their
mountain. The old exposed cylinder shells are removed. Jungle ruins remain open
architecture. `World.ts`, `SetPieceLayout.ts`, capture/benchmark tools and the
new `test-tunnel-mountain.ts` integrate this contract. Both worlds place passages
in multiple diagnostic grammars; this small six-grammar sample is not a 90%
coverage claim. The earlier 60/60 shell-only layout tests do not measure mountain
placement. First smooth exteriors were too regular; reviewed refined captures
now use asymmetric faceted slopes. No terrain/rail/camera change modifies physics.

Branch foundation: `createRaceSim` routes all public v1 callers through the
untouched legacy simulator and rejects unknown versions. `trackGraph.ts`,
`splitGenerator.ts` and isolated `graphSim.ts` supply four placed cubic edges,
exact tangent joins, normalized ranking with physical local distances, stable
once-entry per-marble choice, fractional node/finish travel, world-space contacts
at connected edges, and bounded merge correction. 200 placed graph layouts and
200 internal races pass; all eight finish, both routes win, tracing, ragged
stepping, restart and source array order preserve outcomes. These remain internal:
public API/links support v1 and generators 3/4 only. Do not expose v2 before
route-aware rendering/timeline, curation/audio/HUD/links and real branch export.

Verification: **264/264 tests**, typecheck and production build pass. Build keeps
the existing large Three.js chunk / Tailwind sourcemap warnings. Local Edge:

- Six-race matrix with static shots: `artifacts/acceptance/camera-matrix/`,
  12 desktop/portrait cases, 168 captures, 88 cut/shutter checks.
- All-world matrix: `artifacts/acceptance/all-world-cameras-final-2026-10-09/`,
  20 cases, 192 captures, 88 cut checks; accepted pass-by on all ten worlds and
  identical plans between aspects. This precedes the last mountain refinement;
  refined-mountain rerun `all-world-cameras-grounded-2026-10-09/` passes the same
  20 cases / 192 captures / 88 cut checks. The final ground-triangle source also
  passes: `all-world-cameras-complete-2026-10-09/`, same 20/192/88, all ten worlds
  with a real accepted pass-by and identical plans between aspects.
- Refined mountain passages: `artifacts/acceptance/mountains-refined-2026-10-09/`,
  desert/glacier each at 1280x720 and 390x844, five real traversal frames plus
  exterior/whole-course views; zero browser exceptions, actual 30/60/120 cadence,
  reverse seek, restart/confetti and cut parity checks pass. Exterior and interior
  samples inspected; diagnostic exterior camera is not an accepted cinematic cut.
- Final ground-triangle source mountain captures:
  `artifacts/acceptance/mountains-complete-2026-10-09/`, desert desktop and glacier
  portrait each with five traversal frames and both overview views. Parity and
  zero-browser-error checks pass; final exteriors inspected.
- Expanded lifecycle `artifacts/acceptance/lifecycle-final-2026-10-09/
  native-1080p30-rock-cpu1-1791596788164/`: 40 race loads, 160 preset switches,
  context loss, recovery and second export, cancellation and injected setup/draw
  failures; 12 checks, zero browser errors. Resource plateau 35 geometries,
  29 textures, 15 programs. This precedes new pass-by/mountain geometry.
- Final UI/lifecycle rerun `artifacts/acceptance/grounded-lifecycle-2026-10-09/
  native-1080p30-rock-cpu1-1791599579664/`: all 11 UI and 12 lifecycle checks pass,
  zero browser exceptions. Eight rounds explicitly assert the real desert ridge
  and glacier mountain exist on every load, then return to the same 35-geometry,
  29-texture, 15-program GP plateau. Both actual MP4s fully decode (2038 frames,
  67.933333/67.968 s, 5224 monotonic packets); main export matches all 24 references
  (SSIM 0.992173–0.998473) with 12 boundary keyframes. Second export has decode-only
  acceptance. Context loss/rebuild, cancel/setup/draw failures, export context
  loss and Auto Next/Replay pass. Natural foreground Standard race: 67956 ms,
  9780 frames, no hidden frames, median/p95 interval 6.9/7.1 ms, zero >33 ms.
  Desktop RTX laptop evidence; no physical-phone or human full-motion claim.
- Fixed-shot GP MP4 `artifacts/acceptance/passby-export-2026-10-09/
  native-1080p30-rock-cpu1-1791597908558/`: all video/audio decoded; 2038 frames,
  67.933333/67.968 s, 5224 monotonic packets, 24 matched encoder references
  (BT.709 YUV SSIM 0.992173–0.998473), 12 cut-boundary keyframes. Audio -19.1 dB
  mean / -2.2 dB peak.
- Final mountain MP4 `artifacts/acceptance/mountain-grounded-export-2026-10-09/
  native-1080p30-rock-cpu1-1791599334561/`: full video/audio decode, 1948 frames,
  64.933333/64.938667 s, 4992 monotonic packets, 17 matched references including
  all five approach/entrance/interior/exit/departure samples, four boundary
  keyframes; BT.709 SSIM 0.990587–0.997704; audio -19.1/-2.2 dB.
  `--passage-references` and the verifier explicitly
  require those five samples. Dark interior input/decoded frames inspected;
  RGB diagnostics remain recorded alongside video-domain comparisons.
- Final waterfall MP4 `artifacts/waterfall/export-final/
  native-1080p30-orchestral-cpu1-1791596013237/`: full decode, 2399 frames,
  79.966667/79.978667 s, 6148 monotonic packets, 13 references SSIM
  0.996123–0.998841, four boundary keyframes; audio -25.8/-3.4 dB.

Video comparison explicitly uses the file's BT.709 limited-range YUV420P domain
and keeps historical RGB diagnostics. The unchanged 0.95 threshold rejects a
deliberate opposite-side-of-cut mismatch at 0.835587. Physical phones, subjective
audio and human full-motion review remain open; screenshots and laptop metrics
do not replace them. No commit, push, publication or deployment performed.

Next: broader mountain omission/composition review, then integrate the internal
branch model into canonical presentation and rendering before API/UI. The
reward/effort order is recorded in `docs/TODO_AUDIT_2026-09-25.md`.
Keep v1 frozen fixtures passing and preserve the existing uncommitted worktree.

## 2026-10-09 — waterfall, camera acceptance and compatibility continuation

J4 has a real accepted waterfall insert on JUNGLESHOW/descenso: 53.25–56.25 s.
It frames actual lip/pool geometry and the nearby race, uses a single racer when
the second is far away, and validates all four aspects against real static
geometry. It returns to chase before the bend's channel rim hides the racer.
Visible-sphere flank probes now use the front sphere surface, perpendicular to
the view ray, rather than interior centre-depth points. BVH rejections identify
the blocker. No scene visibility gate is bypassed.

The fall is now a steep 9 m curtain over 1.3 horizontal metres with a connected
pool/outflow. Tall vegetation retains the wide camera corridor; low plants honor
a separate wet-bank reservation. Jungle terrain is brighter after actual dark
captures. The glacier octahedron footprint now includes rotated tall tips, with
an independent actual-vertex clearance regression.

The new `capture:matrix` reuses the production capture tool: first six-race,
12-case desktop/portrait matrix passed, 144 images and 72 real shutter-cut checks.
Evidence: `artifacts/acceptance/camera-matrix-2026-10-09/`. This precedes the
latest atmosphere/dispatch changes and must be rerun for final acceptance.

Exports capture start/corners/finish/outro plus before/at/after both cuts and the
waterfall midpoint. Hard cuts now request keyframes on both boundary frames.
Railway MP4: 2091 frames, 69.700 s video / 69.717333 s audio, 5359 monotonic
packets, full decode and six historical RGB SSIM comparisons pass (0.951718–
0.990106). Evidence: `artifacts/railway/export/native-1080p30-rock-cpu1-1791595209198/`.

Jungle exports were saved and decoded; the original equal-weight RGB comparison
failed on very dark blue values (first export 0.948445 before cut; subsequent
export 0.940249 outro). The verifier now explicitly compares both PNGs in the
file's BT.709 limited-range YUV420P domain, retaining historical RGB diagnostics.
The outro is 0.998754 in the video domain; deliberately comparing opposite sides
of the first cut scores 0.835587 and fails the unchanged 0.95 threshold. Fresh
all-frame verification is in progress; do not claim complete export acceptance
until its report exists. Corrected file: `artifacts/waterfall/export-final/
native-1080p30-orchestral-cpu1-1791596013237/`.

B0 now has `createRaceSim` dispatch, used by batch simulation, live/restarted/
backward client playback and presentation tracing. V1 still uses the untouched
legacy class; unsupported versions are rejected. Graph/v2 B1–B6 are still open.

Current completed tests before dispatch: 223/223; typecheck after dispatch passes.
Next: final test/build, final six-race matrix and lifecycle/UI/export checks;
then the placed graph and v2 simulator. Human full-motion, subjective audio,
physical phones and publishing remain unperformed. Prior uncommitted work is
preserved; no commit, push or deployment.

## 2026-10-09 — reward/effort continuation: desert railway

User authorized working through pending development until the usage window ends.
Order: desert railway; jungle waterfall reveal; camera and encoded-cut coverage;
atmosphere/scale polish; final automated compatibility/lifecycle matrix; then
versioned branching. Physical-device and subjective listening/full-motion review
remain separate acceptance work requiring actual evidence.

The desert now uses a continuous flat racing bed, ballast shoulders, two steel
rails, seeded timber sleepers and terrain-founded trestles. Support placement
uses full beam/pier road/camera clearance and reserves the existing mine. Dunes
and billboards reserve the pier footprints. Manual Desert selection defaults to
Circuit unless a track choice was explicitly made. No generator or simulation
version change: fully-expanded specs, seed reconstruction and outcomes stay intact.

Files: new `RailwayLayout.ts`, `RailwayWorld.ts`, `tools/test-railway.ts`;
palette, RaceScene, World, setup panel, test runner, README; benchmark reference
capture now also works without the Grand Prix-specific UI gate.

Verification: typecheck, 217/217 tests and production build pass. The sandboxed
build hit the known `.vite-temp` EPERM; the approved standard build succeeded.
Real production Edge captures and presentation parity checks passed at 1280x720
and 390x844: `artifacts/railway/desktop/` and `portrait/`. Desktop chase and
overview images inspected. This is sampled visual evidence, not physical-phone
or human full-motion acceptance. Actual railway MP4 validation is next.

All prior uncommitted work preserved; no commit, push or deployment.

## 2026-09-25 — APEX/CANOPY implementation and honest acceptance status

The latest source checkpoint has 210/210 tests, `npm.cmd run check`, the production
build and `git diff --check` passing. The first sandboxed build hit the known Vite
`.vite-temp` EPERM; the approved production build passed. Existing uncommitted work
was preserved. No commit, push, or deployment was made.

The earlier C0/C1–C4 checkpoints below are complete implementation records, not
the current next step. C5 still needs broader six-race/portrait and encoded-cut
acceptance. F0–F7 have substantial implementations and prior browser evidence;
F8 still needs moving visual review and physical-device/subjective checks.

J0–J3 now have a deterministic layered jungle, stable preset subsets, a connected
river/fall/pool under a structural crossing, terrain carving, and absolute-time
water/mist/wind. Fixed legacy jungle coverage is 54/60 layouts; six candidates
are conservatively omitted. Three real browser captures and a close-up review
confirmed the water geometry and exposed a missing integration: the forest was
not receiving the water exclusion. That is fixed and covered by an integrated
forest clearance test; the fall is visible in a diagnostic close-up. The normal
chase rarely shows it, and the J4 reveal camera is still rejected
by the scene visibility validator on inspected seeds, so J4/J5 remain open.
The last close-up is `artifacts/apex/jungle-fall-corridor/` (diagnostic camera,
not accepted race footage). A production 1280×720 Standard capture used about
59 draw calls and 72 geometries at the waterfall diagnostic position; this is
one desktop sample, not a device-performance gate.

R0 is implemented: a bilingual camera-attached broadcast layer presents the
countdown, live top three with color/pattern identity, and actual winner in the
export pixels. A real production-UI GP 1080p30 Rock MP4 was decoded and compared
against six encoder inputs: 2038 frames, 67.9333 s video, 67.968 s audio,
SSIM 0.965338–0.99285, monotonic packets, no browser UI-gate failure. Evidence:
`artifacts/apex/broadcast-export/native-1080p30-rock-cpu1-1790348839299/`.
Desktop and portrait sampled overlays were inspected; human full-motion and
subjective audio review were not performed.

B0 has a durable contract audit in `docs/BRANCH_GRAPH_AUDIT.md`; its required
version dispatcher is still pending. B1–B6 have no
implementation yet. The v1 single-curve simulator must remain byte-compatible;
a real split needs a placed graph, v2 integration/collision/ranking, generator 5,
and route-aware camera, curation, UI, audio and links. See
`docs/TODO_AUDIT_2026-09-25.md` for the complete status map.

Next safe work: clear a designed waterfall view corridor and validate a real
J4 race shot in both aspects; finish C5/J5 encoded traversal acceptance. Then
implement B1–B6 behind v1 dispatch, followed by R1/R2/R3 and physical-device
checks. Do not mark the plan complete from sampled images or CPU-only tests.

## Active long-horizon continuation — C0 implemented, C1–C4 next

User authorized all remaining APEX/CANOPY development with frequent checkpoints.
See `docs/DEVELOPMENT_LEDGER.md` for the running ledger; historical stage stops
are superseded. No commit/push/deploy requested.

C0 now uses a selected-race canonical 120 Hz presentation trace for marble poses
and chase cameras, shared audio/export summary, absolute-time weather/confetti,
and arbitrary forward/backward sampling. Trace allocation is 6,653,856 bytes for
eight marbles, bounded at maximum race duration. Shared physics is unchanged.
Typecheck, 188 tests and production build pass. Actual production Edge scene
checks pass at 390×844 for 30/60/120 cadence, backward export seeking, confetti
recreation and restart (1e-5 tolerance). Desktop and portrait seven-keyframe
captures are in `artifacts/apex/c0-desktop` and `c0-portrait`; opening and 18-second
frames inspected. No human full-motion or physical-device acceptance claimed.

Next: C1/C2 shot contracts and event-aware selection; C3 swept-path/sightline
validation; C4 shutter behavior at cuts. F visual acceptance remains partial.
Temporary production server runs on port 5001 for ongoing verification.

## Lifecycle evidence recovery and contact CPU benchmark — 2026-09-22

The September 20 continuation went further than the checkpoint below recorded.
This session preserved all existing application changes and audited the saved
`artifacts/apex/lifecycle-accepted/native-1080p30-rock-cpu1-1789936719297/`
reports. These are **recovered September 20 browser results**, not a fresh browser
run or a guarantee that every later working-tree edit was present in that build.

- `lifecycle.json` records all 12 gates passing with no unhandled exceptions:
  24 alternating GP/jungle/orbit loads plus baseline returns, 96 preset switches,
  real context recovery, two same-page UI exports, cancellation, injected draw/setup
  failures, context loss during export, Auto Next and Replay suppression.
- Warm resource plateau: 37 geometries, 30 Three.js textures; native counts 165
  buffers, 34 textures, 11 framebuffers, 2 renderbuffers and 17 programs. Closed
  codecs, two baseline message ports and stable DOM listeners are recorded.
- Both saved MP4s have full H.264/AAC decode reports: 2038 video frames and 5224
  monotonic stream packets, 67.933333 s video / 67.968 s audio. First export has
  six encoder-input comparisons (SSIM 0.965417–0.993472); second is decode-only.
  First MP4 SHA-256 was checked against the benchmark metadata this session.
  Recorded export wall times are 26.442 and 27.403 s.
- Saved natural-cadence run: 9773 frames, no hidden frames, median 6.9 ms and
  p95 7.1 ms frame interval. Static-shadow GPU medians on/off/on were
  0.270/0.227/0.310 ms. These describe one desktop run; no phone, subjective
  listening, or human full-motion acceptance is implied.

New development: `npm run measure:apex -- --contact` measures actual full-course
poses for three Circuit seeds and all five legacy grammars at 30/60 fps. It
separates road-contact placement from projected contact-shadow buffer updates,
warms the surface cache/JIT, reuses output buffers and excludes simulation from
the timed region. Frame counts follow the exporter's rounding. Report includes
CPU/Node version, finite-output checksum and explicitly labelled batch means.
It neither changes application behavior nor creates a timing-based test gate.

On this i9-12900H / Node 22.22.2, all 16 cases completed: mean CPU time for eight
marbles was 0.064–0.069 ms/frame for contact, 0.0034–0.0045 ms/frame for shadow
geometry. Evidence: `artifacts/apex/road-contact-cpu-2026-09-22.json`. This excludes
cold creation, GPU uploads/rendering and browser scheduling; it is not FPS.

Current verification: typecheck passes; 173/173 existing tests pass; production
build passes with known Tailwind sourcemap/large-chunk warnings; whitespace check
passes. Build and artifact output required approved sandbox escalation. No
commit, push, deployment or application-source edits were made in this session.
Intentional edits: `tools/measure-apex.ts`, new `tools/measure-road-contact.ts`,
README, development guide, execution plan and this checkpoint.

Next: remaining F visual acceptance (legacy terrain/support refinement and
close-up moving marble/camera review), then C0 deterministic camera direction.
Physical-device and subjective audio/full-motion checks remain open. Re-run the
production lifecycle gate if application/rendering changes invalidate its saved
evidence; do not infer full F0–F8 acceptance from these bounded measurements.

## Stage 3 completion — 2026-09-20 export verification

Resumed under the user's request to find and finish the next task. This checkpoint
supersedes the historical pause below. Existing application changes were preserved;
this session changed verification tooling and documentation only.

- Repaired benchmark finalization: retrieve encoder-input PNGs separately, save
  recovery metadata before retrieval, disable extensions in the isolated browser,
  and calculate captured frame indices from the selected 30/60 fps quality.
- The video verifier accepts a completed benchmark or honest recovery metadata.
  Older recovery files require explicit quality; reference times and bounds are
  checked. No fabricated benchmark report was needed for the September 10 file.
- Fully decoded the saved APEXGP04 Standard 1080p30 MP4 and AAC: 2038 video frames,
  67.933333 s video, 67.968 s audio, 5224 strictly increasing per-stream packet
  timestamps. Audio mean -19.1 dB, peak -2.2 dB. All six reference comparisons
  passed SSIM > 0.95 (range 0.965426–0.993474).
- Inspected all six decoded opening/launch/corner/finish/outro images and the
  corner/outro encoder inputs. Racers, track and finish official remain readable
  at these samples; the complete outro title and URL survive encoding. Some
  trailing racers are outside the chase frame. This is sampled visual review,
  not human full-motion viewing or subjective listening.
- Fresh production Edge run on the actual RTX 3070 Ti Laptop GPU passed all 11
  HTTP/UI checks, then downloaded another real audio MP4 and automatically saved
  all six PNGs and `benchmark-result.json`. The repaired finalization completed
  without intervention. Evidence: `artifacts/apex/stage3-final/
  native-1080p30-rock-cpu1-1789933934866/`.
- The fresh file also passed complete video/audio decoding, all 5224 packet
  timestamps, duration/frame arithmetic and six comparisons (SSIM
  0.965319–0.993466). File: 73714018 bytes; export wall time 85.620 s, UI 86 s.
  This is slower than September's 33 s observation; conditions were not controlled
  sufficiently to attribute the difference. Investigate in the performance gate.
- Original decoded evidence remains alongside the saved file in
  `artifacts/apex/stage3/native-1080p30-rock-cpu1-1789087234310/`:
  `video-validation.json`, `ffprobe.json`, `audio-levels.txt`, `decoded-*.png`.
- Typecheck, 161/161 tests, production build, JS syntax and whitespace checks
  pass. Build retains the known Tailwind sourcemap and large-chunk warnings.
  Sandbox write denials for artifact/Vite output were resolved with approved
  command escalation; they were not application failures.
- The temporary production server was stopped after verification. Its sandbox
  denied writes to `data/telemetry.jsonl`; HTTP/UI/export checks passed, but this
  run does not verify telemetry persistence. The isolated benchmark browser
  closed automatically. No pre-existing server was stopped.

Intentional files: `tools/run-browser-benchmark.mjs`, `tools/verify-apex-video.ts`,
`docs/DEVELOPMENT.md`, this checkpoint, and the execution plan. No commit, push,
deployment, physics or application-source changes.

Next: the twenty-replacement/two-export lifecycle and sustained performance gate,
including preset switches, context recovery, resource plateau, road-contact CPU
cost and static-shadow cost. Two separate exported files do not establish a
same-session lifecycle plateau. Physical phones, subjective audio/full-motion
review, legacy terrain/support refinement and full F0–F8 acceptance remain open.
Do not infer a complete F milestone from this bounded stage.

## Paused mid-stage 3 — 2026-09-10 user usage-window stop

**User explicitly requested an immediate graceful stop. Do not resume until
requested.** Work is saved locally/uncommitted; no commit, push or deployment.
Stage 3 is partial. Its production UI checks and actual MP4 download succeeded;
full decode and encoded-frame review are pending. F0–F8 acceptance remains open.

### Saved results

- Production build runs separately at `http://127.0.0.1:5001/`, started with
  `$env:PORT='5001'; npm.cmd start`. Existing dev server on localhost:5173 was
  preserved. Servers were left available; verify their processes on resumption.
- Typecheck and **161/161 tests pass** in this stage. Production build passes
  with the existing warnings. `git diff --check` and JS syntax checks passed
  before the newest video-verifier addition; typecheck passed after that addition.
- Production UI/HTTP checker passed all eleven named checks: built/cache headers;
  all 11 legacy HTTP specs/metrics; invalid HTTP fields; seeded Circuit agreement;
  real clipboard reload preserving spec/music/billboard colors; results Replay;
  exact local fallback with API blocked; invalid-link errors; setup at 1280/320px
  (GP default, explicit Random/legacy retention, Cancel, configured start); and
  one-click New Race with Auto Next enabled.
- **Real UI export downloaded:** APEXGP04, grandprix/circuito/g=4, 1080p30,
  Standard, Rock audio requested. UI reported **2038 frames in 33 s, 70.3 MB**.
  Actual file size: **73734147 bytes**. Audio stream presence/decodability has
  NOT yet been verified; do not infer it solely from the selected audio control.
- Evidence directory:
  `artifacts/apex/stage3/native-1080p30-rock-cpu1-1789087234310/`.
  Contains `canicarrera-APEXGP04-1080p30-estandar.mp4`, `apex-ui-checks.json`,
  `setup-1280.png`, `setup-320.png`, `export-recovery.json`, and six encoder-input
  PNGs listed in `encoded-references.json` (frames 45, 90, 540, 1020, 1493, 2008).
  Reference images were captured during the actual export, not reconstructed
  at a different preview cadence. They have not yet been visually reviewed.

### Harness changes and remaining issue

- Added `tools/check-apex-ui.mjs`, invoked with `--apex-ui-checks` by the existing
  `benchmark:browser` script. Helpers are injected to avoid a circular async
  module import. New Race matching accounts for both responsive text spans.
- Extended `tools/run-browser-benchmark.mjs` with UI results, saved JSON/failure
  diagnostics, and encoder-input captures. Headless Edge sometimes reports hidden
  after reload and stops RAF; drawing one finished scene frame lets the real HUD
  publish results before the harness clicks the actual export UI.
- The successful download run stalled during post-download finalization. No
  `benchmark-result.json` was produced. The six references were recovered through
  a separate CDP connection **one image at a time**, which worked immediately.
  Investigate the aggregate multi-megabyte reference read in the harness first;
  do not rerun the export just to recover an already saved MP4. Cause is not
  conclusively established. The active harness and its isolated browser were
  stopped for the user's pause, after recovery metadata was saved.
- The isolated Edge profile also started a machine-installed extension and
  auxiliary tabs. Consider disabling extensions in the isolated harness to avoid
  focus/noise contamination. Do not change the user's normal browser profile.
- Added `tools/verify-apex-video.ts` and package script `verify:apex-video` to
  run ffprobe, decode both complete streams, check frame/duration arithmetic and
  packet timestamps, extract six frames and compare SSIM with encoder inputs.
  **It has only passed typecheck, not an actual execution yet.** It currently
  expects `benchmark-result.json`; adapt it to the honest `export-recovery.json`
  input (saved spec/file plus known 1080p30) or reconstruct only supported fields.
  FFmpeg and ffprobe are installed and available on PATH.

Next concrete action after authorization: fix/finalize the reference retrieval
and verifier input, then decode this existing MP4 and inspect its start, corner,
finish and outro against the saved reference frames. Record actual stream/audio
results and finish stage 3 before advancing to lifecycle/performance. No human
full-motion, physical-phone, or twenty-load/two-export lifecycle gate was done.

Intentional source/tool edits this stage: `tools/check-apex-ui.mjs`,
`tools/run-browser-benchmark.mjs`, `tools/verify-apex-video.ts`, `package.json`;
checkpoint edits: this file and the execution plan. Application code unchanged.

## Stage 2 checkpoint — 2026-09-10 road contact and Circuit visual matrix

The user authorized the next bounded stage. **Stage 2 is complete; pause here for
the next instruction.** All changes remain local/uncommitted. No commit, push or
deployment. Plan: APEX-CANOPY-20260905, progress on F3/F4/F6 verification; full
F0–F8 acceptance remains open and C/J/B/R remain unstarted.

### Fixed behavior and source changes

- New tests compare marble centres against actual indexed Float32 road triangles,
  using an independent Three.js closest-point calculation in the test harness.
  They exposed legacy marble penetration up to **17.709 mm** and separation up to
  **15.731 mm**. The three new Circuit seeds were already within 2.429–7.378 mm.
- `TrackPresentation.ts` now exposes `roadContactPosition`: a bounded local
  triangle search corrects placement along track-local up only. The rendered
  sphere retains the intended **5 mm** air gap. Its lateral and longitudinal
  spacing are unchanged. The CPU road data cache uses weak Track ownership.
- `RaceScene.ts` uses this correction for GP marbles. Channel/tube placement,
  shared simulation, RNG streams and versions remain unchanged. The former
  `marblePresentationPosition` remains the analytic baseline for compatibility.
- `Marbles.ts` places contact-shadow centres 9 mm above the actual triangles and
  orients their planes to the local triangle normal. No new GPU assets are added.
- New `tools/test-apex-presentation.ts`, invoked by `tools/test-apex.ts`, checks
  triangle winding/area, 107230 marble contacts over three Circuit and all five
  legacy grammars, preserved spacing, shadow centres/normals, and 24 deterministic
  patterns with seam/pole continuity and 17.4–25.0% marked surface coverage.
- `tools/capture-apex.mjs` now supports `--times=keyframes` and `--patterns=true`.
  It captures opening, launch, corners, first/last finish and outro; records
  projected leading-pair centres; verifies actual CanvasTexture seam/pole pixels;
  saves texture atlases; and fails on app exceptions, console errors, texture
  mismatches, or a silently substituted render preset.

### Exact verification and visual evidence

- `npm.cmd run check`: pass. `npm.cmd test`: **161/161 pass**. Contact distance
  across all 107230 samples is 5.000 mm at printed precision, within 0.01 mm test
  tolerance. All 11 frozen specs/outcomes and 120 Circuit candidates still pass.
- `npm.cmd run build`: pass, with the existing Tailwind sourcemap and large
  Three.js bundle warnings. `git diff --check`: pass.
- **27-case matrix:** APEXGP04/09/12, GP/Circuit/g=4, each at Light/Standard/High
  and 1280×720, 320×740 portrait, 844×390 landscape. Seven keyframes per case,
  advanced from zero at 60 Hz. Also captured APEXGP04/Standard at 390×844 and
  ANALYSISF1/GP/guantelete/g=3 at 10/18/28/40 seconds.
- Total: **29 runs, 200 frames, 224 actual pattern texture checks**. No app
  exceptions/console errors, seam/pole mismatches, or offscreen leading-pair
  centres at sampled times. Edge emitted unrelated browser-internal stderr
  diagnostics; these are distinct from the recorded page errors.
- Evidence: ignored `artifacts/apex/stage2/`, with per-case expanded spec/GPU/
  preset/time manifests, PNGs and texture atlases. All nine `review-gp*-*.png`
  comparison sheets were inspected (opening, 18-second corner, first finish for
  every matrix case), along with selected full-size frames, the 390px finish/
  outro, the legacy 18-second frame and a texture atlas.
- Visual finding: the reviewed leading contests remain readable; Light retains
  garages, stands, officials, road paint and recognizable patterns. Standard/High
  add reflections and static venue shadows. Some trailing marbles and peripheral
  fixtures fall outside narrow frames; the leader-focused chase is unchanged.
- Actual hardware: native Edge on RTX 3070 Ti Laptop GPU. These are desktop
  viewports, not physical phones. Captured full-frame statistics reached 62 calls
  and 191998 triangles across all cases. Readback times include PNG work and
  occasional concurrent work: **no FPS, CPU-cost or resource-plateau claim**.

### Remaining gates and next bounded stage

No human full-motion viewing, encoded MP4, production HTTP/setup/share UI matrix,
physical-device QA or twenty-replacement/two-export lifecycle gate was performed.
Close-up spinning-marble review, full shadow-footprint conformance on the sharpest
legacy bends, solver CPU cost under sustained playback/export, and existing legacy
terrain/column refinement remain acceptance concerns. An in-frame centre is not
a proof of full-sphere containment or unobstructed sightlines at every instant.
Camera damping and incremental rotation remain cadence-dependent pending C0.

**Next stage:** run the production HTTP/share/setup/replay checks and create a real
1080p30 Standard GP MP4 with audio through the export UI; decode both streams and
inspect start, corner, finish and outro frames. Use the normal build/start scripts,
keeping the existing dev server available. Stop after that evidence checkpoint;
take the full lifecycle/performance gate as a subsequent bounded stage. Do not
mark any full F task complete solely on this sampled visual matrix.

Intentional files this stage: `TrackPresentation.ts`, `RaceScene.ts`, `Marbles.ts`,
`tools/test-apex-presentation.ts`, `tools/test-apex.ts`, `tools/capture-apex.mjs`,
this checkpoint, `docs/DEVELOPMENT.md`, and the execution plan.
Dev preview remains `http://localhost:5173/?c=APEXGP04&world=grandprix&track=circuito&g=4`.
An accidentally started duplicate Vite on 5174 was stopped; the existing 5173
server was preserved. Verify server availability again on a later session.

## Stage 1 checkpoint — 2026-09-10 APEX audit and support clearance

User requested resuming the execution plan in bounded stages with graceful stops.
This stage is complete; pause here for the user's next stage instruction. Work is
saved locally and uncommitted. No commit, push, or deployment was performed.

Plan: **APEX-CANOPY-20260905**. F0–F7 have substantial implementation; none of the
full F0–F8 acceptance checkboxes is newly completed. C/J/B/R remain unstarted.
The previous pause below is historical, superseded by this checkpoint.

### Audit and change

- Confirmed the current source matches the September 6 checkpoint: generator 4
  Circuit, v3 link compatibility, flat GP road, graded venue, personnel, shared
  marble patterns, chase framing, and static Circuit shadows are present.
- Reviewed saved `sunlight` frames at 1.5, 18, and 49.8 simulation seconds:
  opening venue, patterned racers/corner, finish official and shadow placement
  are coherent in those images. This is sampled-image review only.
- Closed a support-validation gap: old placement tested column centre distance
  but never the full cantilever. `GrandPrixLayout.ts` now checks actual cylinder
  radius, the beam's horizontal rectangle and vertical thickness, road/racer
  and active-chase envelopes, plus 0.25 m sampling allowance. The earlier broad
  column exclusion remains. Unsafe candidates try the existing alternate sites.
- `GrandPrixWorld.ts` consumes the same support dimensions as the pure validator.
  Physics, generation streams, versions and expanded race outcomes are unchanged.
- Added four regression checks in `tools/test-apex.ts`: a beam crossing a lower
  chase corridor despite a clear pier, cylinder radius/sample clearance, valid
  under-shoulder attachment, and deterministic nonempty legacy support layouts.
  Six layouts (two seeds × helix/cliff/serpent) retain 54 validated supports.

### Verification and evidence

- Final `npm.cmd run check`: pass. Final `npm.cmd test`: **154/154 pass**,
  including all 11 legacy expanded specs/outcomes and 120 Circuit candidates.
- Final `npm.cmd run build`: pass, with existing Tailwind sourcemap and large
  Three.js chunk warnings. `git diff --check`: pass.
- Fresh isolated Edge, native RTX 3070 Ti Laptop GPU, Standard, 1280×720,
  `ANALYSISF1`, `grandprix/helice`, unversioned link (v3), 60 Hz advancement:
  captures at 10, 18, 28, 40 seconds plus overview. Final frames at 18/28/40
  were inspected; racers remain readable at those samples.
- Final evidence: `artifacts/apex/stage1-supports-final/` (PNGs and manifest).
  `stage1-supports-before/` is this stage's baseline. `stage1-supports-after/`
  is a rejected intermediate rule that omitted all supports; do not use it as
  final evidence. Nonempty-layout regression caught that problem before handoff.
- Final helix readback: 33–42 full-frame calls, 114456–125496 triangles,
  36 geometries and 27 textures. Counts match this stage's baseline; this seed
  retains its earlier support arrangement. This is a validation improvement,
  not a claim of a visible change on that seed or an FPS/performance result.
  Readback timing includes PNG work and overlapped other checks.
- Intentional source/doc edits this stage: `GrandPrixLayout.ts`,
  `GrandPrixWorld.ts`, `tools/test-apex.ts`, this file, and the execution plan.

### Remaining limits and next bounded stages

Legacy helix terrain still has harsh vertical walls and visually prominent tall
columns. The envelope check does not prove every damped camera pose, sightline,
countdown/finish orbit, or beam/shoulder joint across every legacy seed. F4/F7/F8
remain open. Shadow performance, preset switching and resource disposal are not
accepted by inspecting these images. No new MP4, full-motion human review,
physical-device QA, HTTP/UI matrix, or lifecycle gate was performed this stage.

Next smallest stage: **F3/F4/F6 visual and geometric verification**. Add actual
road-triangle contact and pattern seam/pole checks; inspect three Circuit seeds
(APEXGP04/09/12) at Standard/Light/High and portrait/landscape sizes. Record or
fix observed defects before broadening scope. Then take separate bounded stages
for the production HTTP/share/setup matrix and actual 1080p30 audio MP4 decode,
followed by the twenty-replacement/two-export lifecycle gate. Update F task
acceptance individually only when its complete evidence exists.

The development server was restarted and remains available at
`http://localhost:5173/?c=APEXGP04&world=grandprix&track=circuito&g=4`.
API uses port 5000. Use localhost for the IPv6 Vite listener. Verify processes
again on a later session; the server's continued lifetime is not guaranteed.

## Paused checkpoint — 2026-09-06 APEX Grand Prix

**User requested an immediate graceful stop: the usage window is exhausted.**
Stop implementation here. Do not resume until requested. All work is saved locally
and uncommitted; no commit, push or deployment was requested or performed.

The development server was explicitly requested for human inspection and is left
running (`npm.cmd run dev`, Vite `http://localhost:5173/`, API port 5000).
Current showcase: `http://localhost:5173/?c=APEXGP04&world=grandprix&track=circuito&g=4`.
APEXGP01 also works. Use localhost for Vite on this machine; 127.0.0.1 did not
connect to the IPv6-bound development listener.

### Saved implementation and evidence at the stop

- Three gentle open Circuit templates and validated generator/link/API integration
  are implemented. All 11 saved legacy specs reproduce both generation and outcomes.
  `SIM_VERSION` remains 1. New unseeded requests use generator 4; seeded requests
  without a version use generator 3. Invalid versions do not become local random races.
- GP has a flat textured asphalt ribbon, corner kerbs, edge/grid/finish paint,
  continuous grass shoulders and dedicated graded terrain. Pure layout reserves
  five garage bays, a service lane/pit wall, main/finish stands, marshal stations,
  numbered corner boards, and optional billboard exclusions.
- Venue meshes include recessed garages, shutters, team fascias, a control room,
  equipment/tyres, roofed tiered seating/crowds, helmeted human crew/officials,
  five countdown lamps, finish gantry and a simulation-time chequered flag.
  GP ambient confetti and robot-plinth cast are omitted; finish confetti remains.
- Shared `Marbles.ts` owns tiered smooth geometry and seam-free procedural ribbon,
  bands and eye patterns. GP gets instanced contact shadows. Preset changes replace
  visual resources without changing the simulation. Channel/tube contacts remain
  disabled rather than projecting a flat shadow onto a curved surface.
- GP chase framing now targets visible marble centres and has separate portrait
  framing. This is still the existing chase director; C/J/B/R are not implemented.
  Incremental marble rotation and damped camera remain cadence-dependent, as
  explicitly allowed for this stage pending C0. No full pose-parity claim is made.
- Capability cache is now v5 and tied to the loaded scene cost class; materially
  different world/track classes request measurement before playback.
- Most recent addition: a single **static** 2048px sunlight shadow map for Circuit
  at Standard and above, baked on load/preset change. Moving marbles retain contact
  shadows. This pass was captured but **its images and performance were not reviewed
  before the stop**. Light and legacy GP do not enable it.
- Legacy helix captures exposed overly close support columns. The latest change
  replaces them with fewer offset piers selected against a 4.1m corridor, plus
  cantilever beams. **Recapture and validate the beams/columns before acceptance.**
  The old captures show the earlier unsafe columns and are not final evidence.

### Exact verification state

- Latest `npm.cmd run check`: **passes**, after the sunlight and support changes.
- Latest full `npm.cmd test`: **150/150 pass**, BEFORE the last support/shadow
  changes. Rerun before claiming a completed checkpoint.
- Earlier tests cover legacy outcomes, 120 raw Circuit candidates, the validated
  fallback, version/link rejection, twelve showcase facility layouts, pad support
  corners, and actual terrain-triangle interpolation under dense road samples.
- **No production build or encoded MP4 was performed in this session.**
- Actual headless Edge canvas frames were captured and visually inspected for
  baseline, Circuit silhouette, initial venue, patterned marbles/chase, 390×844
  portrait, and legacy serpiente/helice/acantilado. These are sampled frames,
  not a human full-motion viewing claim or physical-phone QA.
- `artifacts/apex/` is ignored and contains PNGs plus expanded-spec/GPU/capture
  manifests. Key folders: `baseline`, `baseline-portrait`, `circuit-road`,
  `venue-first`, `pattern-camera`, `portrait-390`, `legacy-serpiente`,
  `legacy-helice`, `legacy-acantilado`, and the unreviewed newest `sunlight`.
- Capture timings include canvas PNG readback and some captures ran concurrently.
  Do not treat them as isolated GPU benchmarks or claim a 60fps acceptance result.
- Resource replacement/context recovery, server/local HTTP comparisons, production
  replay/share/UI paths, Light/High captures, 320px/landscape, complete traversal,
  MP4 decode, and the full F8 performance/lifecycle gate remain.

### Next safe step after authorization to resume

1. Read the unreviewed `sunlight` frames; recapture the modified legacy supports.
2. Run typecheck/tests and add the missing contact-triangle, pattern seam/pole,
   fixture/camera/beam-bound and preset/lifecycle checks. Verify actual HTTP/link
   behavior; shared pure validation is implemented but is not a full UI test.
3. Finish visual refinement and capture three Circuit seeds across required aspects
   and presets. APEXGP04 has three lead changes and a 0.10s finish margin; APEXGP09
   has two lead changes and a 0.308s margin; APEXGP12 has a 0.033s finish margin.
4. Build with the normal package scripts, export a real 1080p30 Standard/audio MP4,
   decode/extract it, then do the documented twenty-load and two-export lifecycle
   gate. Keep the user's development server available during independent QA.
5. Update the plan ledger honestly. **F0–F8 is substantially implemented but not
   accepted or complete.** No work on later camera/jungle/branch/broadcast milestones.

New focused modules: `shared/circuitGenerator.ts`, `shared/raceLink.ts`,
`client/scene/GrandPrixLayout.ts`, `GrandPrixKit.ts`, `GrandPrixCharacters.ts`,
`MarbleAppearance.ts`, `Marbles.ts`. Earlier untracked `GrandPrixWorld.ts` and
`TrackPresentation.ts` were extended. Orchestration/selection changes are in
`RaceScene.ts`, `World.ts`, `AttributionLayout.ts`, `App.tsx`, `RaceSetupPanel.tsx`,
`i18n.ts`, `capabilities.ts`, shared spec/generator/API/palette, and server/client
API paths. Tools: `capture-apex.mjs`, `measure-apex.ts`, `test-apex.ts`,
`freeze-apex.ts`, fixtures, and reusable exports in the existing browser benchmark.
Package scripts remain authoritative. All pre-existing beta .3 work is preserved.

### Earlier measurements from this session

User authorized F0–F8 only. Work remains local/uncommitted. The account usage
percentage is not exposed to the session; honor any user stop update immediately.

- F0: saved 11 expanded v3 generation/outcome fixtures, including all four
  optional-constraint combinations, legacy GP stress, jungle/glacier/desert/orbit.
  Real Edge baseline canvas frames and manifests are in ignored `artifacts/apex/`.
- F1/F2: three independent open Circuit templates, runtime-validated v3/v4
  dispatch, `g` links, server/local agreement by shared request validation, and
  visible GP → Circuit setup preselection. Explicit Random/legacy choices persist.
- Circuit tuning: 120/120 finish all eight; 120/120 in 38–82 s; 103/120 in 46–72 s.
  Length 212.4–231.6 m, maximum drop 18.665 m and sampled grade 0.126.
  Twelve batches of ten yield 47.3–52.6 s winners, mean score .710, no runaway
  winners. Raw candidates have mean score .459 and 76/120 runaways; curation matters.
  These are documented batches, not a claim of production curator throughput.
- Added pure GP terrain/pad/footprint contracts. Buildings/earthworks rendering
  is in progress. Circuit silhouette reviewed in an actual overhead canvas frame.
- Latest tests: **150/150 pass**. Typecheck passed before the pure layout slice;
  rerun at the next rendering checkpoint. Production build and encoded GP video
  remain. No human foreground full-motion or physical-phone review is claimed.
- Next: connected verges/terrain, pit complex, stands, start/finish kit, officials,
  patterned marble lifecycle, and camera framing; then visual/encoded acceptance.

Baseline work listed below is preserved. The prior pause is historical.

## Paused checkpoint — 2026-09-05 Grand Prix road, first short stage

**User requested an immediate graceful stop with approximately 4% usage left.**
Work is saved locally and uncommitted. Do not automatically resume until requested.

- Implemented an initial F3 slice ahead of F1/F2 to keep the stage small and purely
  cosmetic: GP now selects a flat 2.6 m asphalt ribbon with slab sides, low kerbs,
  white edge lines, and a painted chequered finish. GP's old torus furniture is
  omitted; proper start/finish gantries remain future work.
- New TrackPresentation.ts maps GP marbles onto the road, preserving the simulator's
  linear lateral collision spacing. Tube/channel placement retains the old formula.
- New GrandPrixWorld.ts builds the road. RaceScene integrates it and deduplicates
  shared track geometry/material disposal. shared/palette.ts adds the road style.
- Captured one expanded pre-road spec plus finish order/times in
  tools/fixtures/apex-gp-v3-baseline.json. This is partial F0, not the full matrix.
- tools/run-tests.ts checks unchanged baseline generation/outcomes, flat ribbon
  vertices, marble contact/lane bounds across all five grammars, and legacy poses.
- Verification: typecheck passes; **138/138 tests pass**; production build passes
  with the existing Tailwind sourcemap and Three.js bundle-size warnings.
- **No browser, full-motion, device, or MP4 visual review of this change yet.**
  Geometry tests check cross-sections but do not establish triangle-interior
  contact/sightline safety or clearance between widened nonlocal road sections.
- Terrain, elevation, sparse stands, robots, ongoing confetti, marble materials,
  camera targets, and generation remain at the previous implementation. The road
  is still suspended above the existing terrain. SIM_VERSION=1, GENERATOR_VERSION=3.
- Next smallest stage: inspect the new road in real frames (ANALYSISF1,
  grandprix/serpiente; then helice/acantilado and portrait), checking winding,
  kerb fit on bends, marble contact between samples, and widened-road clearance.
  Fix observed road issues before proceeding to F1/F2 gentle Circuit generation
  and then F4 ground/venue work. Do not mark F3 or the complete F0–F8 milestone done.

## Session direction — 2026-09-05 graphics plan

Step 1 analysis and Step 2 planning are complete. The implementation contract is
[APEX / CANOPY — execution plan](APEX_CANOPY_2026-09-05_EXECUTION_PLAN.md).
The user's intended next session is **Grand Prix first**, tasks **F0–F8**, including
the flat grounded road, gentler Circuit grammar, venue kit, and shared marble
baseline. Cinematic cameras, jungle, genuine bifurcations, and exported broadcast
information follow as separately scoped milestones in that document.

No application implementation was changed by the analysis/planning work. Analysis
verified typecheck, **133/133 tests**, and diff whitespace, and inspected sampled
Edge canvas frames, a marble close-up, and portrait framing. It did not perform a
new production build, complete human viewing pass, real-device QA, or MP4 export.
The plan records the measured baseline, compatibility requirements, visual targets,
task dependencies, acceptance gates, and an unchecked execution ledger.

Only the new plan and this checkpoint pointer are edited in Step 2. The previous
uncommitted beta .3 work remains the implementation baseline. The user's visual
improvement request takes precedence over the older “Next safe stage” deployment
recommendation below; deployment has not been requested.

**Date:** 2026-09-04
**Release candidate:** `v0.2.0-beta.1` (`Rolling Rivals beta`)
**Next milestone:** beta .3 (in development)
**Objective:** Prevent accidental surface-world terrain/scenery occlusion,
finish attribution, simulate the production deployment path, replace the
remaining local B1 performance estimates with measurements, and complete the
first fatigue-safe multi-genre audio pass.
**Status:** Attribution and local production verification are complete. Native
1080p30/60 and forced-SwiftShader B1 measurements are complete. The continuous
crowd-noise floor is removed and DnB/Kids/Rock are production-export verified.
Grand Prix and four additional procedural soundtrack profiles are implemented;
their automated contracts and encoded MP4 checks pass, while foreground visual
and subjective listening review remain.
Terrain and tilted ice-shard clearance are now enforced by pure layout
contracts; foreground visual review across more surface seeds, an actual
mid-range laptop, and real-device Safari/iPhone QA remain. Manual race setup is
implemented for world, track type, music, and optional custom billboards
whenever Auto Next Race is off.

## Beta .3 work in progress — optional custom billboards

- Trackside billboards are now off by default for automatic and manually
  configured races. The outro attribution card remains unchanged.
- Manual setup uses one accessible switch with progressive disclosure. Enabling
  it reveals custom text plus frame, board, and font color pickers; disabling it
  removes the controls and creates no sign geometry or scenery reservations.
- Billboard text is capped at 32 characters in both the input and shared-link
  parser. Empty text cannot start a configured race, whitespace is normalized,
  and invalid URL colors fall back to safe defaults.
- Billboard presentation is client-only data, outside `RaceSpec`, so it cannot
  change generation, physics, RNG consumption, timing, or race outcomes.
- Preview, offline export, WebGL context restoration, and share links all retain
  the same normalized text and colors.
- Files: `client/billboard.ts`, `client/ui/RaceSetupPanel.tsx`, `client/App.tsx`,
  `client/scene/RaceScene.ts`, `client/scene/World.ts`,
  `client/scene/Attribution.ts`, `client/i18n.ts`, and `tools/run-tests.ts`.
- Verification so far: `npm.cmd run check` passes; `npm.cmd test` passes,
  **128/128 checks**; `npm.cmd run build` passes with the known Tailwind
  sourcemap and Three.js chunk-size warnings. Native headless Edge 152 booted a
  custom-color billboard deep link with WebGL intact and retained every query
  value. The same seed without billboard parameters used two fewer geometries
  and one fewer texture, confirming the off state creates no sign resources.
  Foreground interaction review remains before this beta .3 slice is considered
  complete.

## Beta .3 work in progress — Grand Prix and expanded music

- `Grand Prix` is now a real tenth world and a selectable setup constraint. It
  uses the surface renderer with graded terrain, a dark open circuit channel,
  red/white kerbs, course-aligned instanced grandstands, race-day confetti, and
  robot pit-crew spectators.
- Grandstand placement uses the same pure track/camera-clearance and scenery
  exclusion contract as the other surface worlds. Its three instanced bleacher
  tiers add three scenery draw calls and no physics or simulation RNG.
- The generator version is 3 because the random cosmetic world roll gained an
  option. `SIM_VERSION` remains 1: explicit old specs replay unchanged and the
  selected world still cannot affect race outcomes.
- Arcade, Electronic, Epic Orchestral, and Latin Rhythms are now implemented
  beside DnB, Kids, and Rock. Each owns a distinct BPM/grid, harmony, rhythm,
  arrangement, and procedural voice vocabulary: chip pulse; synth lead/pads;
  strings/brass; or conga/marimba.
- All seven choices work in manual setup, the live mixer, persistence, shared
  links, deterministic random selection, and offline MP4 audio rendering.
- Verification: `npm.cmd run check` passes; `npm.cmd test` passes **133/133
  checks**; `npm.cmd run build` passes outside the restricted sandbox with the
  two known cosmetic warnings. All four new profiles passed real 1080p30 AAC
  export/decode and level checks. A Grand Prix encoded frame was inspected after
  retuning the stands. Foreground interaction and subjective listening remain.

## Version-control checkpoint

- Branch: `main`, based on tagged release commit `cb9fcc3`
  (`v0.2.0-beta.1`).
- Beta .3 billboard customization, Grand Prix, and expanded music are
  intentionally uncommitted; no push, deployment, or release was requested.
- Push through `git@github-personal:CVilla90/canicarrera.git`; the repo-local
  identity is the `CVilla90` noreply address. Stored GitHub CLI tokens are stale.

## Completed in this checkpoint

### Manual race setup

- New Race remains an immediate curated random action while Auto Next Race is
  enabled. With Auto Next Race disabled, both New Race entry points open one
  compact mobile-safe setup dialog instead.
- World and track type can each remain Random or independently constrain the
  curator. Music can select Random or any of the seven implemented profiles. A
  random soundtrack is resolved deterministically from the new
  race seed and the link stores that concrete result. Random generation within
  the chosen constraints is still curated; this is not a single unscored
  generator call.
- Grand Prix and all seven soundtrack profiles are implemented options. The old
  Coming Soon block was removed rather than leaving stale placeholder copy.
- Share links now record the resolved world, track type, and music alongside
  the seed. Reload validates those values and reconstructs the same configured
  presentation. Local generation fallback now honors world/track constraints
  instead of silently dropping them when the API is unavailable.

### Replaceable attribution copy

- `client/branding.ts` is the single edit point for the rendered brand, creator
  credit, and URL. The current URL is the public GitHub repository and can be
  replaced with the deployment URL without touching layout or canvas code.
- Trackside signs and the outro card read that same object. No personal name or
  destination is duplicated inside renderer methods.
- Trackside billboards now contain one clean, centred title only: `Rolling
  Rivals`. The former personal-name credit, `CANICARRERA` label, and URL are no
  longer drawn on billboard faces. The fuller outro card remains unchanged.

### Terrain and large-scenery clearance

- `client/scene/TerrainLayout.ts` now owns the exact world-space height function
  consumed by the Three.js terrain mesh. Procedural relief is clamped beneath
  the lowest nearby track branch instead of being added after the nominal
  eleven-metre offset.
- The clearance radius includes the complete 64×64 mesh-cell diagonal and
  spline sampling error. All corners of the rendered triangle below each dense
  track sample therefore remain at least 5.5 m below the course; interpolation
  between vertices cannot put a hidden peak through the chute.
- Folded tracks use the lowest nearby branch for the clamp, preventing terrain
  shaped for an upper branch from covering a lower pass at the same X/Z area.
- Tilted glacier shards now reserve their complete scaled height as a
  conservative plan footprint. A tall shard can no longer lean into the chase
  corridor after its base passed placement validation.
- This is cosmetic only: no race specification, physics, RNG stream, timing,
  or `SIM_VERSION` changed. Intentional crossings remain authored set pieces
  with explicit portals, lighting, and camera clearance.

### Pure billboard placement contract

- `client/scene/AttributionLayout.ts` selects up to three segment landmarks from
  `COSMETIC.billboards`, independently of every simulation stream.
- Signs remain 24 m from the grid, 18 m before the finish, and 24 m apart along
  the run. Each contract serialises position, an orthonormal upstream-facing
  basis, dimensions, a complete bounding radius, camera margin, and non-local
  track clearance.
- Authored mines, caves, and ruins take priority. Their spectator intervals are
  excluded before sign selection; billboard bounds are then reserved before
  ordinary scenery and characters are placed.
- A future folded grammar may honestly return fewer signs instead of forcing an
  unsafe placement. Across the current generator matrix, 539 of 540 layouts fit
  all three and one compact jungle helix fits two.

### Preview/export renderer

- `client/scene/Attribution.ts` draws a 2:1 canvas-textured face on a thin
  instanced scene box. Text uses local system fonts, so there is no font fetch
  that can race export or fail offline.
- A square camera-attached scene card fades in 0.9 s after the simulator ends,
  reaches full opacity after another 0.65 s, and remains title-safe on narrow
  aspect ratios. The dark scrim, card, sign faces, and all textures are Three.js
  objects rather than HTML.
- Both animations and visibility use simulation time. Realtime playback and
  frame-indexed export therefore consume the same scene state.
- Attribution geometry, materials, canvas textures, and camera children are all
  removed and disposed when a race is replaced or the scene is destroyed.
- The first browser pass exposed a square-texture/2:1-plane mismatch that
  stretched the sign and revealed too much gold backing. The corrected texture
  has native 2:1 dimensions and passed the repeated pixel/MP4 check.

### Fatigue-safe genre audio

- The tiring static source was the crowd implementation: one looping broadband-
  noise buffer remained audible for the full race. The score now emits finite,
  tension-driven crowd swells. Each lasts at most 2.7 s, stops its own source,
  and leaves at least 0.8 s of literal silence before the next swell.
- Drum and bass is now one explicit deterministic profile alongside children's
  music and rock. Profiles own tempo, grid, harmony, rhythm, arrangement, and
  voice recipes while sharing race energy, event SFX, exact duration, and the
  live/export scheduler.
- Kids uses a bright major toy-box vocabulary with bells and filtered plucks;
  Rock uses live-band drum patterns, picked bass, and filtered power chords. All
  sound remains procedural—no samples, remote assets, or Content ID material.
- The remembered mixer now includes a bilingual genre selector. Changing genre
  rebuilds only the cosmetic score and rejoins an in-progress race at simulation
  time. The chosen profile also travels through the offline MP4 path and export
  telemetry; it never touches simulation state or `SIM_VERSION`.

## Files intentionally touched

- `client/ui/RaceSetupPanel.tsx`, `client/App.tsx`, and `client/i18n.ts` — manual
  setup dialog, Auto Next gating, bilingual choices, honest placeholders, and
  reproducible configured links.
- `client/lib/api.ts` — parity between server curation constraints and the
  offline fallback.

- `client/branding.ts` — replaceable video attribution copy.
- `client/scene/AttributionLayout.ts` — renderer-free placement and outro timing.
- `client/scene/Attribution.ts` — canvas textures, scene meshes, camera card, and
  explicit disposal.
- `client/scene/World.ts` — set-piece → attribution → props ordering.
- `client/scene/TerrainLayout.ts`, `client/scene/World.ts`, and
  `client/scene/WorldLayout.ts` — final heightfield clearance and conservative
  tilted-prop bounds, plus the Grand Prix surface-world scenery consumer.
- `shared/spec.ts` and `shared/palette.ts` — generator version 3 and the Grand
  Prix world contract.
- `client/scene/RaceScene.ts` — renderer lifecycle, spectator reservations, and
  simulation-time updates.
- `shared/audio/score.ts`, `client/audio/synth.ts`, `client/audio/director.ts`,
  `client/App.tsx`, `client/ui/AudioPanel.tsx`,
  `client/export/exportRace.ts`, and `client/i18n.ts` — genre score/synthesis,
  finite crowd swells, four additional profiles, persistence, UI, live
  switching, and export selection.
- `tools/run-tests.ts` — attribution plus multi-genre determinism, duration,
  grid, voice, level, short/long-race, and finite-crowd regressions.
- `tools/run-browser-benchmark.mjs` and `package.json` — dependency-free B1
  harness for native, low-power-GPU, throttled, SwiftShader, and explicit genre
  runs. Low-power mode is implemented but was not run in this checkpoint.
- `README.md`, `docs/CURRENT_WORK.md`, `docs/DEVELOPMENT.md`, `HANDOFF.md`, and
  `PLAN.md` — durable behavior and restart point.

## Automated verification

- `npm.cmd run check` — pass.
- `npm.cmd test` — pass, **133/133 checks**.
- `npm.cmd run build` — pass for the production client/server with normal
  filesystem access. The restricted sandbox still cannot write Vite's
  `.vite-temp` config.
- `git diff --check` — pass.
- Live constrained API creation returned a 20-candidate curated Jungle/Helix
  race. A disposable headless Edge 152 deep-link boot retained
  `world=jungla`, `track=helice`, and `music=rock`, completed the capability
  probe, and kept its WebGL context. The manual setup dialog itself still needs
  the foreground/mobile interaction check listed below.

The attribution suite covers **600 layouts**: twelve seeds for all five track
grammars in all ten worlds. It validates 1,799 signs, byte-identical placement,
distinct seeded layouts, landmark/buffer rules, basis orientation, camera and
non-local-track bounds, set-piece priority, prop/spectator reservations, outro
timing, and unchanged race outcomes.

All **23,520/23,520** requested surface props remain after the combined
set-piece and billboard reservations. No prop enters a billboard bound; the
tightest measured extra margin is approximately 0.17 m.

The terrain suite covers **80 layouts and 63,145 dense samples** across all
four surface biomes and all five generator grammars. It checks the four actual
mesh-cell corners beneath every sample; the tightest measured ground clearance
is approximately 6.75 m against a 5.5 m contract.

Expected non-fatal build warnings remain: Tailwind sourcemap quality and the
large Three.js chunk.

## Browser and encoded-video verification

A production build ran in an isolated headless Edge QA target with seed
`ATTRQA01` (`glaciar`). The document reported `visible` and focused, the canvas was
1280×720, and the pure layout supplied three signs at S=184.879, 363.255, and
588.297. Canvas-only frames confirmed legible upstream-facing signs and the
fully visible outro card without relying on HTML overlays.

The actual UI export, with audio enabled, produced and downloaded:

- file `canicarrera-ATTRQA01-720p30-estandar.mp4`;
- 44,132,927 bytes; SHA-256
  `4BAA9E5A83349592568961CD2C2359A17E859E8A28CEB5D126BD137E74AB30EE`;
- H.264 High, YUV 4:2:0, 1280×720 at 30 fps;
- exactly 2,121 video frames and 70.700 s video duration;
- AAC-LC, 48 kHz stereo, 70.720 s duration; and
- approximately 12 s from starting the export to the finished browser result.

FFmpeg decoded both complete streams without errors. An encoded frame at 19.7 s
contains the same first billboard composition as the canvas preview and no HTML
HUD; a frame one second before EOF contains the complete outro card with the
configured brand, credit, and URL. Edge reported the 44,132,927-byte download as
`completed` before the disposable QA target and local server were closed.

## Production simulation and B1 continuation

The production build passed a local deployment simulation: `npm start` bound
`0.0.0.0:5000`; the shell, health API, seeded race create/fetch, client render
job create/fetch, and SPA fallback succeeded. HTML/fallback responses were
`no-store`; the hashed JS asset was immutable.

The new harness drove the real production UI in Edge 151 with seed `B1BENCH1`,
Standard visuals, and audio enabled. Every file was 65.813 s:

| Run | Frames | Export time | Bytes | UI estimate |
|---|---:|---:|---:|---:|
| RTX 3070 Ti Laptop, 1080p30 | 1,974 | 16.849 s | 64,649,968 | ~26 s |
| RTX 3070 Ti Laptop, 1080p60 | 3,948 | 21.276 s | 98,273,291 | ~47 s |
| Same GPU, 4× CPU throttle / 4 CPUs, 1080p30 | 1,974 | 22.687 s | 64,649,968 | ~26 s |
| Same GPU, 4× CPU throttle / 4 CPUs, 1080p60 | 3,948 | 34.872 s | 98,273,291 | ~43 s |

The throttled pair is an approximation, **not** a real mid-range-laptop result.
The harness can now request this laptop's low-power GPU, but that mode was left
unrun at this stop point and must not be reported as verified.

All four downloads are H.264 High, YUV 4:2:0, exact 1920×1080 at the requested
fps, with AAC-LC 48 kHz stereo. FFprobe counted every frame; FFmpeg decoded all
complete streams with exit 0 and no diagnostics. No context was lost, and the
collected JS heap after export remained below the pre-export sample.

Forced ANGLE SwiftShader was positively identified and measured **3.089 full-
pipeline fps** at the 1080p Standard baseline. That implies about **10.7 minutes
at 1080p30** and **21.3 minutes at 1080p60** for this seed, validating the low
end of the old 3–10 fps estimate. Retain the capture/encode pipeline figure;
the draw-only probe measures asynchronous command submission, not completion.

## Multi-genre browser and MP4 verification

The production UI in isolated, visible/focused Edge 151 selected and persisted
each new genre, then exported the same `AUDIOQA1` race at 1080p30 Standard with
sound enabled:

| Genre | Frames / A-V duration | UI export | Bytes | Peak |
|---|---|---:|---:|---:|
| Kids | 2,110 / 70.333 s video, 70.336 s audio | 14.024 s | 64,576,071 | −3.0 dBFS |
| Rock | 2,110 / 70.333 s video, 70.336 s audio | 21.215 s | 63,684,500 | −2.2 dBFS |

Both files are H.264 High, 1920×1080 at 30 fps, with AAC-LC 48 kHz stereo.
FFmpeg decoded both complete streams with exit 0 and no diagnostics. The full-
file SHA-256 values are
`A50F6B739CC3A7CA72040A4D4B6A6FA4A23D8EA2AA02D3975A09F39BF10B9533`
and `79DA69AE6323D3E8F631C3F329992D0D75A575FECAB2A44A0A451B1C020AE0EF`;
their extracted AAC streams also differ, proving two distinct encoded
soundtracks rather than a selector-only UI change.

### Beta .3 profile and Grand Prix verification

The production UI in isolated Edge 152 selected, persisted, and exported every
new profile with audio enabled at 1080p30 Standard. FFmpeg decoded every complete
video and AAC stream without diagnostics:

| Genre | Frames / file duration | UI export | Bytes | Mean / peak |
|---|---:|---:|---:|---:|
| Arcade | 1,809 / 60.31 s | 15.253 s | 42,282,528 | −17.3 / −2.6 dBFS |
| Electronic | 1,778 / 59.29 s | 17.507 s | 48,195,938 | −16.8 / −2.1 dBFS |
| Epic Orchestral | 2,447 / 81.57 s | 30.938 s | 85,438,209 | −24.9 / −3.4 dBFS |
| Latin Rhythms | 2,447 / 81.57 s | 31.295 s | 86,050,478 | −25.5 / −4.3 dBFS |

All files are H.264 High, YUV 4:2:0, 1920×1080 at 30 fps with AAC-LC 48 kHz
stereo. The final Latin run used seed `AUDIOQA4`, which resolved to Grand Prix;
an encoded mid-race frame confirmed the dark circuit, red/white kerbs, graded
terrain, and course-aligned stepped stands are visible without covering the
race. No browser run lost its WebGL context.

## Manual verification still required

- Exercise manual setup in a foreground browser at desktop and 320–390 px:
  Auto Next on must remain one-click random; Auto Next off must open setup;
  partial world/track constraints, music changes, Cancel/Escape, and copied-link
  reloads must behave as labelled. Confirm Grand Prix and all seven music
  profiles are selectable and reconstruct the requested presentation.

- Re-run representative desert, glacier, and jungle races in a foreground
  browser and inspect the complete course for terrain or large-scenery
  occlusion. The pure grid contract and a live WebGL boot passed, but this
  checkpoint did not claim a human viewing pass or encoded-frame terrain gate.
- Watch the sign approaches and outro during normal foreground playback in
  additional orbit and surface worlds; the encoded gate exercised one glacier.
- Repeat the 320/390 px, phone landscape, fullscreen/iPhone fallback,
  auto-next, and multi-race WebGL-memory matrix from `docs/DEVELOPMENT.md`.
- Run a sustained export on the iPhone that originally reported memory pressure.
- Confirm the square outro card remains comfortably title-safe on real portrait
  devices and the small URL remains legible after a social-platform transcode.
- Audition all seven profiles through phone speakers, headphones, and ordinary
  laptop speakers. Automated structure checks prove deterministic distinct
  arrangements and the encoded levels are safe, but they cannot judge fatigue,
  balance, or taste.
- Inspect Grand Prix through a complete foreground race; the encoded-frame gate
  passed, but grandstand scale/orientation and confetti density still need human
  review in motion.
- Switch genres during normal foreground playback and confirm the 80 ms rejoin
  feels clean on Safari/iPhone; the automated browser gate covered selection,
  persistence, and export rather than a human listening pass.

## Known risks and assumptions

- The configured destination is the public GitHub repository until a public app
  URL exists. Change only `client/branding.ts` when that destination or creator
  credit changes.
- Text rasterisation can vary slightly between system fonts, but placement,
  timing, and race results remain deterministic. No remote font is required.
- The billboard footprint is a conservative sphere around the complete board.
  Adding posts, lights, or sponsor dressing outside it requires a larger pure
  bound and corresponding tests in the same change.
- This is attribution, not sponsor inventory. No ad selection, tracking, or
  disclosure workflow was introduced.
- Every non-DnB profile is a first-pass procedural arrangement. Kids and Rock
  plus all four beta .3 profiles have decoded production exports. Tune all of
  them from real listening rather than waveform metrics alone; Orchestral and
  Latin are intentionally more dynamic and have lower whole-file mean levels.
- Server-side video rendering remains cancelled. Accounts and direct YouTube
  upload are parked until further notice; do not reintroduce them into the near-
  term milestone without an explicit product decision.

## Next safe stage

The next product-launch step is **W10: deploy to Replit**, then run the real
phone/Safari and sustained-iPhone export matrix against the intended hosting
path. Use a blank Repl plus a normal clone; do not use Replit's GitHub import
flow, which previously restructured the repository.

B1 is complete for this RTX laptop's 1080p30/60 path and forced SwiftShader. A
**real mid-range laptop** remains; the throttle pair is not a replacement.
The static-noise and seven-genre audio implementation plus decoded browser-
export verification are complete. The next audio step is subjective device
listening/tuning; commentary and the no-WebCodecs WASM encoder remain later
engineering work.

The surface-world terrain/large-prop clearance implementation is complete. The
remaining gate is foreground and encoded-frame visual review across desert,
glacier, jungle, and Grand Prix. Any future retained overlap must remain an
intentional,
lit, portal-defined tunnel/cave/passage with validated interior visibility.

Future race-excitement mechanics are now documented in `PLAN.md` §3.2: jumps,
bifurcating routes, water/dirt/ice/sand surface zones, speed boosts, and static
or moving obstacles. These are simulation changes rather than cosmetic props;
they require a new sim version, deterministic physics/events, generator and
curation work, camera/visibility validation, and preview/export regression
coverage. The recommended first slice is one safe jump or surface zone, not the
track-graph rewrite required for honest bifurcations.

The development server requested for visual review is currently expected at
`http://localhost:5173/`; verify its process before relying on that statement in
a later session.
