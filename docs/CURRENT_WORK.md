# Current work checkpoint

Checkpoints from before December 2026 are in
[`history/CHECKPOINTS_2026-08_TO_10.md`](history/CHECKPOINTS_2026-08_TO_10.md).

## 2026-12-27 — repository put in order, then push and redeploy

Approved by the user: tidy the repository, push it, pull it on Replit and publish.

- The tests moved from `tools/` to `tests/`; `tools/` keeps captures, measurements and music.
- `PLAN.md` is in `docs/`. The handoff, finished plans, audits and checkpoints before December are
  in `docs/history/`, word for word. The original material is in `docs/reference/`.
- The README describes the app as it is now.
- No behavior changed: in `client/` and `shared/`, only the document paths in three comments.

**Next.** Listen to the new music, try the page on a real phone, and collect notes on the five worlds.

## 2026-12-26 — music, five living worlds, twelve rivals, patches and pit stops

Approved by the user in six stages; pushed and published on 2026-12-27. The Space and Dark Forest
maps were left alone on purpose; the user will say when they can change.

**Fixes.** `shared/brand.ts` is the only place with the public name, credit and address. Sound left
on starts with the first touch or key, and the button says so until then. Striped kerbs belong to
Grand Prix alone. The jungle passage goes through a real mountain.

**Music.** `tools/music` calculates seven pieces, one per world, each with a countdown, a loop in
three layers and a podium. The layers follow the tension of the race. Marbles sound like the
material they roll on. The old synthesiser is the reserve when the files cannot be loaded.

**Worlds.** Magma, Jungle, Desert, Glacier and Grand Prix have horizons, animals, landmarks,
weather and events drawn by the seed of each race. They are cosmetic and computed from race
time, so preview and video stay the same.

**Marbles.** Each of the twelve has its own surface, a title, a story shown to the winner in both
languages, and a slight way of driving.

**Patches, pits and sparks.** Two to four patches per race help or hinder a little; each kind has
its own switch in `shared/hazards.ts`. Grand Prix has one pit stop, with a bay for every marble.
Hard knocks throw a few sparks. New races use generators 10 and 11 (simulations 5 and 6); older
links keep their race.

**Evidence.** Typecheck, production build and **452/452 checks**. All 15 browser interface checks
pass on the production build. A real 1080p30 Low export of a Magma race through the menus gives
2,602 frames and 86.7 s of picture and sound. Patches in the five worlds, the pit lane, and the new
marbles on Low and Standard were inspected in pictures. Passages placed, 144 races before and after
the wider mountains: the same in Desert, two fewer in Glacier circuits.

Two test tools were out of date and were corrected: the interface check expected the race versions
of last week, and the export test waited less than the podium scene lasts.

**Known.** On Low, the horizon mountains of Glacier have a hard edge against the snow.

**Not verified:** a physical phone, frames per second in live play with the new worlds, a full High
export, close pictures of the sparks, and a person listening to the new music. A High export was
stopped by the outdated test tool with the graphics card at 85 C while other programs were using it.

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

The stakeholder's ideas were reviewed in `history/STAKEHOLDER_IDEAS_2026-12-25.md`. Main finding:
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
