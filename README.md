# Canicarrera

**Current release: `v0.2.0-beta.1` — Rolling Rivals beta.**

**Next milestone: beta .3 — feature work complete; device acceptance pending.**

**Three graphics tiers (2026-12-25, local branch `feature/graphics-tiers`):**
Low, Mid and High replace the old four presets, and the live race has its own
Auto/Low/Mid/High control, separate from the export's. Low is made for phones.
Mid adds sun shadows, glow, fuller scenery and moving water. High adds
photo-scanned surfaces (`client/public/textures/CREDITS.md`, all CC0), dense
instanced ground cover, soft shadows over the whole course, contact shading,
light shafts, lens blur and glass marbles that reflect the map. Race physics,
outcomes and old links are unchanged.

**Local graphics pass (2026-10-24):** The twelve reference Rolling Rivals now
provide a seeded eight-racer cast with their own emblems, colors and rolling
markings. Track and terrain materials, reflections and surface-world skies have
a small detail upgrade. Magma has a raised orange lava lake below the finish,
scattered ponds at local elevations, subtle surface movement and occasional tiny
bubbles/embers. Fire dragons, ember salamanders and basalt golems replace its
placeholder spectators. Light retains simpler shading and fewer effects.
Race physics and outcomes are unchanged.

**Development status (2026-10-12):** Setup offers Space, Jungle, Desert, Glacier,
Magma and Grand Prix, including selectable split/merge races. Jungle uses a
wider half-log with pale heartwood and dark bark; Magma uses a rock half-channel
over matte rocky terrain, with discrete orange lava flows, basalt boulders and
active/dormant craters. Its local art pass removes the all-over glowing veins
and softens volcanic effects. Space has a lit floor in a
glass tube among planets, a black hole, a galaxy and an asteroid belt. Warp speed, its portals and its camera zoom have been removed
from regular and split races at the user's request.
New races run about twenty seconds longer; accepted cinematic inserts last a
seeded two to three seconds longer while preserving the main chase view.
Graph physics, camera, world, soundtrack, links, export and recovery are
integrated. Human full-motion, audio and physical-device acceptance remain open. See
[`docs/TODO_AUDIT_2026-09-25.md`](docs/TODO_AUDIT_2026-09-25.md) for the exact
plan-versus-code status, and [`docs/CURRENT_WORK.md`](docs/CURRENT_WORK.md) for
the latest verified checkpoint.

*Canica* + *carrera* — a marble race **video generator**. Press one button, the
server invents a race worth watching, your machine renders it and hands you an
MP4.

The whole product turns on one decision: **the server invents, the client
draws.** Rendering 3D video needs a GPU and Replit Autoscale does not have one,
so the pixels are drawn by the user's own hardware via WebGL + WebCodecs. The
server's job is small and valuable — mint a seed, simulate ~20 candidate races,
score them, hand back the good one. See `PLAN.md` §2 for the numbers behind
that; the short version is three to five orders of magnitude on both cost and
wall-clock, in favour of the client.

## Run it

```bash
npm install
npm run dev     # vite on :5173 (proxying /api), api on :5000
```

Or the way it actually deploys:

```bash
npm run build
npm start       # one Node process on 0.0.0.0:5000 serving dist/ + /api
```

```bash
npm test        # determinism + generator + curation checks, no framework
npm run check   # tsc --noEmit
npm run measure:apex -- --contact  # CPU-only road contact/shadow measurements
```

## Contributing and continuation

This project keeps contributor guidance in vendor-neutral Markdown so a human or
any coding assistant can resume without private tool memory:

- `AGENTS.md` — project rules and read order.
- `docs/CURRENT_WORK.md` — latest completed checkpoint and next safe step.
- `docs/DEVELOPMENT.md` — durable architecture, behavior, and QA contracts.
- `HANDOFF.md` — detailed implementation history and measurements.

Always inspect the current worktree before editing; active checkpoints may be
uncommitted and can overlap older work.

## How it fits together

```
shared/     pure TypeScript. No DOM, no three.js, no renderer, no Web Audio.
  rng         xoshiro128**, streams keyed on seed + label
  vec3        minimal vector maths
  curve       centripetal Catmull-Rom + arc-length table
  track       segments -> control points -> geometry
  generator   seed -> RaceSpec
  sim         the simulator: fixed-step, 1-D along the track
  curate      simulate N candidates, score, pick the best
  spec        types + physics constants (these ARE the sim version)
  audio/score seed + sim events -> a timed soundtrack. Notes, not samples.

client/
  scene/      three.js. Reads the sim, draws it. Owns no race logic.
  audio/      Web Audio. Reads the score, plays it. Owns no arrangement.
  export/     capability probe, WebCodecs encoder, the offline render loop
  render/     quality presets, the post pipeline, the device memory budget
  ui/         React + Tailwind broadcast HUD

server/       Express. Curation, race registry, job API, telemetry.
```

The important line is between `shared/` and its consumers. The simulator has no
renderer inside it and the score has no synthesiser inside it, so three.js and
Web Audio are each just *one* consumer — which is what makes a future
high-quality path a second consumer rather than a rewrite.

The same split pays off twice over: because the score is renderer-free, live
playback and the offline export render it through the **same scheduler**, and
`npm test` can assert things about the music in node.

## Determinism

Seed in, identical race out — that is what makes a shared link work and what
lets the client replay what the server scored.

- One PRNG, seeded; no `Math.random` anywhere in sim or generation.
- Streams are derived from the **seed string plus a label**, never from a
  parent's mutable state, so adding a marble or drawing one extra confetti
  particle cannot shift another stream.
- Cosmetic randomness lives in its own streams and can never change a result.
- Fixed `dt`; sim time is `steps * dt`, never a clock. Realtime playback and
  offline export produce the same race — one just runs faster.

`npm test` asserts all of this 100 times per run.

## The seed

Seed text such as `hola-mundo`, `CANICARRERA` or `8F3A2C91` is normalised.
Branch layouts must also pass completion and phone-readability checks; if a
specific seed has no safe layout, the app asks for another seed. Race links use
`?c=<seed>` and include the resolved
world, track type, and music when present, so a manually configured race opens
with the same complete presentation rather than merely reusing its physics
seed. Optional custom billboard text and colors travel in the link as visual
presentation data; they never enter the race spec or change the result.

Links include the generator version. New races use g8, where marbles overtake,
and new split races use g9; both end on a podium. Seeded links without a version
retain g3 reconstruction, and explicit older links (g3 to g7) keep their original
races and their shorter ending. Historic orbital palette IDs remain valid for
replay; new creation presents a single Space world.

When Auto Next Race is enabled, New Race remains a one-click curated random
race. When it is disabled, New Race opens a compact setup panel for world,
track type, and soundtrack. **Choose map** opens that panel at any time. Grand Prix is a selectable F1-inspired surface
world, and all seven implemented soundtrack profiles can be selected directly.

## Video attribution and billboards

The exported pixels carry a scene-rendered outro card with the Canicarrera name,
creator credit, and public app URL (`canicarrera.replit.app`). No repository
address appears in the app or its exported pixels. It is a Three.js object rather than HTML,
so preview and MP4 agree. Change its copy in `client/branding.ts`.

Trackside billboards are off by default. Manual race setup can enable them with
up to 32 characters plus independent frame, board, and font colors. The choices
are reproduced in preview, MP4 export, context restoration, and shared links.
Defaults and validation live in `client/billboard.ts`.

## Deploy

Replit Autoscale target: **1 vCPU / 1 GiB, max 1 machine**, or the smallest
supported CPU/RAM pairing. A local one-core, two-user load check completed 24
requests with about 140 MiB sampled peak server memory; median response 1.6 s,
worst 9.4 s for simultaneous branch generation. This supports the target, but
is not a Replit CPU or cold-start measurement. Rendering/export stays on users'
GPUs. Machine limits must be set in Publishing; `.replit` comments do not apply
them. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the Agent-free sync and
single-redeploy procedure. Autoscale usage is billed separately; $1 is not a
verified total hosting-cost ceiling.

## Sound

Every race has a soundtrack, and it is **generated, not sampled**. The remembered
genre selector offers drum and bass, children's music, rock, arcade,
electronic, epic orchestral, and Latin rhythms. Each profile has its own tempo,
harmony, rhythm, arrangement, and synthesised voices. Sound effects come from
the simulator's event stream, while the crowd enters in short tension-driven
swells with real silent gaps instead of an always-on noise bed.

It is arranged *to* the race rather than played underneath it — every profile's
bar grid is anchored so its main section starts exactly on lights-out, and a bar
where the leaders are fighting receives the profile's highest energy. The whole
race is simulated before a note is scheduled, which is what makes that possible.

Nothing is a recording. That keeps the bundle small, means nothing can 404, and
avoids the real risk for a tool whose output is meant to be uploaded: a licensed
loop can still be in YouTube's Content ID database.

Sound is off by default in the preview (browsers require a gesture before making
noise, and so does good manners) and on by default in the exported file.

## Desert railway

The desert now uses a railway bed with steel rails, timber sleepers, gravel
shoulders and safely placed trestles. Selecting Desert in manual setup defaults
to the F1-inspired Circuit layout; an explicitly selected track type is retained.
Existing desert specs keep their course, timing and winners. The railway is
visual presentation, using the same flat-road marble contact as Grand Prix.

Mine passages are excavated through grounded rocky ridges; glacier caves pass
through ice mountains. Both have actual open entrances and reserve the terrain
around them. A passage is omitted when its mountain cannot fit safely.

The cinematic director can choose fixed high-speed pass-by shots in every world.
The camera stays still as the racers cross its view; all shot selection follows
the same geometry and portrait-framing checks as preview and MP4 export.

## Deferred work

Split/merge races are implemented and selectable through v2/g5, including
route-aware rendering, camera, audio, curation, links and MP4 export. The internal
fork fixtures remain separate from public generation. Human motion/audio review
and real-phone acceptance remain open; they cannot be established by desktop
automation.

Commentary and a client-side WASM encoder for browsers without WebCodecs remain
possible later engineering work. Server-side video rendering is cancelled: on
GPU-less Autoscale infrastructure it is slow and creates a per-video bill while
the client renderer produces the same pixels on the user's GPU. Accounts and
direct YouTube upload are parked until further notice.

See `HANDOFF.md` for the implementation history and `PLAN.md` §5 for the longer
roadmap.

The original single-file proof of concept is kept in `legacy/` for reference.
