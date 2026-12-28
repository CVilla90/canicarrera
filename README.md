# Canicarrera

*Canica* + *carrera*: a marble race **video generator**. Press one button, the server
invents a race worth watching, your own machine draws it and hands you an MP4.

Live at [canicarrera.replit.app](https://canicarrera.replit.app).

## What is in it

- **Seven worlds:** Space, Dark Forest, Jungle, Desert, Glacier, Magma and Grand Prix, each
  with its own horizon, animals, weather and events. The events are drawn by the seed of the
  race, so some things only show up now and then.
- **Twelve rivals**, eight in each race. Each one has its own surface, title, story and a slight
  way of driving.
- **Real racing:** marbles overtake, touch and split at forks. A few patches on the road help
  or hinder a little, and Grand Prix has a pit stop.
- **Sound made for it:** one theme per world, in layers that follow the tension of the race, and
  marbles that sound like what they roll on.
- **An ending:** finish arch, podium and the winner's story. An introduction, "Pick your
  marble", is optional.
- **Three graphics tiers**, Low, Mid and High, for the live race and for the video separately.
- **Links that replay the same race**, in Spanish and English, on desktop and phone.

The latest checkpoint, its evidence and what is still open are in
[`docs/CURRENT_WORK.md`](docs/CURRENT_WORK.md).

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

Checks, with no test framework:

```bash
npm run check   # types
npm test        # determinism, generators, layouts, sound, presentation
```

## How it fits together

The whole product turns on one decision: **the server invents, the client draws.** Drawing
3D video needs a GPU and Replit Autoscale does not have one, so the pixels are drawn by the
user's own hardware with WebGL and WebCodecs. The server's job is small: mint a seed,
simulate about 20 candidate races, score them and hand back the good one. The numbers behind
that are in [`docs/PLAN.md`](docs/PLAN.md) §2.

```
shared/     Pure TypeScript: generator, track, simulators, curation, cast, score.
            No DOM, no three.js, no Web Audio.
client/     The app.
  scene/      three.js: worlds, track, marbles, camera, podium. Owns no race logic.
  audio/      Web Audio: plays the themes and the marbles.
  render/     graphics tiers, post-processing, memory budgets for phones
  export/     WebCodecs encoder and the offline frame loop
  ui/         React + Tailwind
  public/     textures and music, with their credits
server/     Express: curation, race registry, telemetry, static files.
tests/      Every check that `npm test` runs, with frozen races in `fixtures/`.
tools/      Browser captures and benchmarks, measurements, and `music/` (Python).
docs/       Guides. `history/` keeps finished plans, `reference/` the original material.
legacy/     The first proof of concept, one HTML page.
```

The line that matters is between `shared/` and its users: the simulator knows nothing about
drawing and the score knows nothing about sound cards, so the live race and the exported
video are the same race, played by the same code.

## Same seed, same race

- One seeded random generator; no `Math.random` in the simulation or the generators.
- Each stream comes from the **seed plus a label**, so one more leaf or spark cannot move a marble.
- Decoration has its own streams and can never change a result.
- Fixed time step, never a clock.

Links use `?c=<seed>` and carry the world, track type, music and generator version. New races
use generators 10 and 11 (split tracks). Older links keep their old race, and tests compare
them with frozen results.

## Change the name, the credit or the address

Only in [`shared/brand.ts`](shared/brand.ts). Page title, logo, finish banner, end card and
file names all read it.

## Music and pictures

The music is calculated by the scripts in `tools/music`: nothing is a recording or somebody
else's sample, so a video can be uploaded without a copyright claim for its music. Surface
photos are CC0. Details: [music](client/public/music/CREDITS.md),
[textures](client/public/textures/CREDITS.md).

## Deploy

Replit Autoscale, 1 vCPU / 1 GiB, at most one machine. GitHub `main` is the source; Replit
pulls it and publishes. Steps and past deployments: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Contributing

Start with [`AGENTS.md`](AGENTS.md). It is written for people and coding assistants alike.

| Document | For |
|---|---|
| [`docs/CURRENT_WORK.md`](docs/CURRENT_WORK.md) | what was done last, what is checked and what is open |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) | rules of the code that must stay true |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | how it reaches the public page |
| [`docs/PLAN.md`](docs/PLAN.md) | product strategy and longer roadmap |
| [`docs/history/`](docs/history/README.md) | older checkpoints, plans and audits |
