# B0: single-curve contract audit

The present race is a **v1 single curve**. `RaceSpec.version` is 1, generator 3
reconstructs old links and generator 4 adds Circuit without changing physics.
The existing `RaceSim` must keep its current equations and frozen outcomes.
A branch race needs simulation version 2 and a distinct generator version; it
cannot be introduced by treating two physical routes as values of `marble.s`.

## Physical model and version boundary

`shared/track.ts` turns one ordered segment list into one `ArcTable` and one
`finishS`. `shared/sim.ts` then uses `s` as physical distance for slope,
integration, collision broadphase and overlap push, finish crossing, ranking,
tension, and curation metrics. Equal `s` is assumed to mean nearby marbles.
That assumption fails between the two branches. Keep the v1 class and fixtures
behind explicit dispatch. A v2 marble needs `edgeId`, `localS`, `routeId`, speed,
and an independently computed common progress coordinate. A route transition
must carry the remaining fraction of the fixed step into the next edge. The
exit merge needs world-position and lateral contact checks, with node-crossing
order sorted by crossing time and stable marble ID.

The smallest topology is approach → one split → two edges → one merge → shared
exit. Each edge must have a placed 3-D curve and a physical arc table. A bare
`TrackSpec` starts at the origin and cannot join existing nodes by itself.
Both route tables need identical endpoint positions and tangents; the route
lengths may differ. Ranking inside the split uses normalized route progress
over one common progress span. Collision distance always uses edge-local
distance or actual world positions. Cross-route metre gaps are undefined and
must be labelled as a split in the HUD.

## Consumers that require branch awareness

| Area | Current assumption | v2 replacement |
| --- | --- | --- |
| Integration and collisions (`shared/sim.ts`) | `slopeAt(m.s)`, one sorted `s` neighborhood | Active edge slope, node transitions, same-edge contacts and a physical merge neighborhood |
| Ranking and curation (`shared/sim.ts`, `shared/curate.ts`) | `s` orders everyone and supplies metre gaps/tension | Finish place, common progress, explicit cross-route gap state, route use and merge-order metrics |
| Sound (`shared/audio/score.ts`) | Sim events alone locate action in time | Stable route-entry/merge events from v2; no contact effects between separated routes |
| Presentation (`client/scene/PresentationTimeline.ts`, `ChaseCamera.ts`, `CameraDirector.ts`) | One `frameAt(s)` positions every marble and directs chase | Per-marble edge frame; preplanned split overview locked through merge and post-merge handoff |
| Mesh and contact (`client/scene/RaceScene.ts`, `TrackPresentation.ts`, `Marbles.ts`) | One continuous tube/channel/road and one contact surface | Draw approach/exit once, both branch surfaces, local edge contact/shadow without a ghost central route |
| HUD and video (`client/scene/RaceScene.ts`, `BroadcastOverlay.ts`, `client/ui/`) | Progress, section and battle gap derive from `s/finishS` | Common progress, explicit split/merge labels, no fictitious metre gap across branches |
| World placement (`WorldLayout.ts`, `TerrainLayout.ts`, `SetPieceLayout.ts`, `AttributionLayout.ts`, `GrandPrixLayout.ts`) | Clearance and landmarks sample one curve | Clearance/reservations against all placed edges; skip unsafe authored crossings |
| Requests and replay (`shared/raceLink.ts`, `shared/generator.ts`, `shared/api.ts`, `server/routes.ts`, `client/lib/api.ts`) | `g=3/4` and v1 specs only | New generator/version combination with strict validation; old links and frozen v1 specs route through v1 unchanged |

## Implementation order

1. Freeze v1 spec/summary fixtures and add a version-dispatched simulation
   interface that both server and client use. Reject unsupported spec versions.
2. Define a serializable placed graph and prove node joins, bounds, lengths,
   and both route choices with pure tests before rendering it.
3. Implement v2 local-edge integration, deterministic transition ordering,
   same-edge/merge contact, ranking and bounded finishes. Prove regular and
   ragged fixed-step schedules match, and preserve all v1 fixtures.
4. Generate bounded one-split tracks under a new generator version and curate
   their actual v2 outcomes. Then connect route-aware presentation, mesh,
   camera, audio, HUD, API and links.
5. Verify 200 fixed branch seeds, actual split/merge MP4, portrait framing,
   and old-link replay. Until those pass, do not expose a branch option in the UI.

The explicit dispatch prerequisite is implemented on 2026-10-09:
`createRaceSim()` routes v1 to the original `RaceSim` and rejects unsupported
versions. Batch simulation, client playback/restarts/backward seeking, and the
presentation trace use this boundary. All 11 frozen specs compare original and
dispatched traced outcomes.

The next internal foundation is in `shared/trackGraph.ts`, `splitGenerator.ts`
and `graphSim.ts`. It has four absolute placed Bezier edges, validated node and
cubic joins, identical endpoint contact frames, physical arc tables, common
ranking progress and undefined cross-edge metre gaps. Prototype short routes
and stable per-marble entry choices reconstruct independently of cosmetic RNG.
The isolated v2/g5 engine solves fractional crossings, sorts merge/finish events
by physical time then ID, and resolves actual-position contacts inside committed
edges. Corrections are bounded even at nearly perpendicular grazes. Essential
late finish events have reserved trace capacity.

This is internal B1 and B2/B3 groundwork, **not public branch support**. The
production factory still rejects v2, links/API remain g3/g4 and `RaceScene` is
still a single-curve renderer. The new engine needs route-aware presentation,
surfaces/world clearance, cameras, curation/audio, UI/API/link integration and
encoded/device acceptance before exposing generator 5. Do not cast a graph into
a v1 `Track` or feed normalized progress into a v1 consumer.

## Continuation: internal consumers, 2026-10-09

`GraphTrackPresentation` draws four physical edge surfaces with exact welded
endpoints and sphere contact against their Float32 triangles.
`GraphPresentationTimeline` stores bounded 120 Hz poses, interpolates fractional
physical node crossings, locks the leading battle's split overview and hands
back to chase after merge. Portrait framing reserves the encoded HUD. The
Vite-only `client/internal/fork-preview.html` is an acceptance fixture, not a
production entry. `buildGraphTerrainHeightfield` reserves all four edges.

`graphObservation` separates physical gaps from cross-route progress, counts
actual entry/merge order inversions and stable common-edge overtakes. Its metrics
and taste do not fabricate v1 metre gaps. `audio/graphScore` consumes the same
events and observation summary using all seven existing genres. The structural
score/broadcast interfaces now accept graph data without a fake v1 spec.

200 analytical timelines finish all racers; 143 reorder at merge. HUD-safe
framing meets the current 7 px minimum in 132/200 cases, so visual curation is
still required. Real desktop/portrait captures and an actual codec/audio fixture
export are in CURRENT_WORK. These do not complete public RaceScene/world/preset,
API/link/setup or recovery integration. Keep production v2/g5 disabled.
