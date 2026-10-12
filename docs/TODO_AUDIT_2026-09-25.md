# APEX/CANOPY plan versus the working tree — updated 2026-10-12

This is a status map for `docs/APEX_CANOPY_2026-09-05_EXECUTION_PLAN.md`, checked
against source, tests, browser artifacts and the development ledger. The release
still identifies itself as beta.1 and the next milestone is beta.3. The working
tree contains earlier uncommitted development, so a modified or untracked file
does not by itself mean that work was completed during this checkpoint.

| Plan | Present state | Remaining acceptance or implementation |
| --- | --- | --- |
| F0–F7 Grand Prix | Circuit grammar/generator v4, road/earthworks, venue, marble contact/patterns and lifecycle exist; frozen outcomes and prior browser runs pass | Keep the existing worktree and v1 fixtures intact |
| F8 GP gate | Real 1080p MP4 and lifecycle evidence; sampled frames inspected | Full-motion visual review, subjective audio, physical-device check and any fixes it reveals |
| C0–C4 camera | 120 Hz bounded trace, swept visibility, cut-safe shutter; accepted inserts receive seeded 2–3-second extensions and chase retains its 75% budget | Broader human shot-quality review |
| C5 camera gate | Six-race and all-ten-world desktop/portrait matrices pass; static high-speed pass-by is enabled everywhere; decoded cut-boundary/keyframe comparisons pass | Human full-motion review; optional unsafe stations still fall back to chase |
| J0–J1 jungle | Layered clustered canopy/palm/midstory/detail; chunked instancing, stable preset subsets and absolute-time wind; deterministic clearance tests pass | Visual grading across full courses and phones |
| J2–J3 water | Connected river/fall/pool, carved banks and grounded instanced shore rocks/leaves; deterministic preset subsets; graph crossing stays on the common exit with actual triangle foundations | Human full-motion/phone readability and further art grading |
| J4–J5 reveal/gate | Actual thick log/gates and reserved spectators admit the longer waterfall reveal; final Light portrait 5.29s reveal inspected with both leaders framed | Human moving-scene/device acceptance |
| B0 branch audit/dispatch | Explicit PublicRaceSpec, v2/g5 factories, API/links/offline/setup/results/export; selectable branch option; eleven frozen v3 HTTP fixtures reproduce | Preserve variant boundaries and frozen legacy fixtures |
| B1–B6 split race | Physical road/contact, fractional node poses, shared server/client composition and 320px readability, all-edge worlds/terrain/presets/signs, truthful gaps, all seven audio profiles; public Rock MP4 fully decoded; fitted 200-case matrix accepts 187 complete/readable cases | Thirteen specific seeds reject clearly; human split readability/device acceptance |
| R0 broadcast | Countdown/top three/winner inside pixels for v1/v2; public split MP4 passes decode/audio/cut-reference comparisons | Human readability review |
| R1–R3 finish | Terrain passages, public branch recovery, GPU plateau, both overlays, export failure recovery and durable checkpoint; final 104-load/416-switch gate passes | Physical-device/human review |
| Added desert railway | Flat ballast bed, steel rails, sleepers and safe trestles; Circuit setup default; actual decoded MP4 | Visual polish across more seeds |
| Added terrain passages | Adaptive grounded shoulders preserve full bore/foundation gates; g4 desert 36/120 and glacier 101/120, g6 49/120 and 115/120; compact mountain traversal inspected | Legitimate omissions remain; human review |
| Added Jungle/Magma/Space | Wider pale/dark half-log, volcanic lava/smoke/ash/sparks and basalt half-channel; one public Space world with transparent tube, planets, rings, neutron jets, feeding black hole, galaxies/comets/visitors; warp streaks/portals/camera zoom removed on 2026-10-12 | Human art/motion grading and phone budgets |
| Added duration | New g6 races target twenty extra seconds; public g5 adds time on common exit; legacy g3/g4 reconstruction unchanged | Broader gameplay/taste feedback |

Current automated verification: `npm.cmd run check`, 345/345 `npm.cmd test`,
`npm.cmd run build`, and `git diff --check` pass. These establish source and
sampled-regression health. Public branches are integrated; human visual/device
acceptance remains open. Exact MP4/lifecycle evidence is in CURRENT_WORK.

The user's instruction to work through all pending items supersedes historical
stage stops in the execution plan. This document deliberately leaves incomplete
items open; it is not an approval or release checklist.

## Active implementation batch and remaining acceptance

The previously pending shore/mountain, graph world/curation, public dispatch and
public MP4/recovery implementation sequence is now implemented and automatically
verified. The expanded production recovery rerun passes after correcting a
lazy-upload warm-up comparison in its harness. Both full g6 Space and public g5
Space branch videos pass decode/warp-reference checks. These source changes do
not publish a release.

| Order | Next work | Purpose |
| --- | --- | --- |
| 1 | Human full-motion/art/audio review on desktop and actual phones | Validate subjective pace, cosmic/volcanic effects, sound and readable marbles |
| 2 | Address actual QA findings; sync and redeploy verified GitHub main | Deployment now authorized; no paid Agent. Actual resource settings and sync need manual Replit controls (see DEPLOYMENT.md) |

Human full-motion/audio and physical-phone checks remain release acceptance
work. They require actual viewing/listening/devices and cannot be inferred from
automated screenshots, tests or this laptop's measurements.

## Other roadmap items outside the active APEX/CANOPY build

`PLAN.md` is a wider product strategy, not one implementation checklist. Its
Replit deployment checklist remains unchecked, even though `.replit` already
specifies a production build/start and the server binds `0.0.0.0:5000`. Autoscale
machine settings, a cold-start smoke test and publishing cannot be verified
from this local worktree. The server-render Path B and accounts/upload were
explicitly cancelled or parked in the plan; they are not active bugs.

The still-proposed work includes optional commentary clips; deeper user controls
and persistent named marbles; a data/ratings admin view; a visual track editor
and AI-assisted track specs; shorts output; scheduled races and tournaments.
Those are future roadmap features, not implemented beta.3 acceptance gates.
They would each need a scoped product decision and, for deployment/account
features, the relevant external service configuration. The active source and
acceptance work above should finish before they are described as shipped.
