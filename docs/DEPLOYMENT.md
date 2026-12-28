# Conservative Replit update

The existing app is https://canicarrera.replit.app and its IDE is
https://replit.com/@cavilla/canicarrera. Sync the verified GitHub `main` before
republishing; publishing the old Replit workspace would redeploy old code.

## 2026-10-12 — published by the user; Replit preview changes reported

The user confirms the app has been published and supplied the Replit Agent's
handoff. The following records that report; the Replit file diffs, deployment
settings and billing were not independently inspected during this documentation
update. The handoff itself ended with a request to click Publish, and its quoted
status panel still said "published about 1 month ago"; the publication confirmation
comes from the user, not that stale status text.

The Agent reported syncing GitHub main at `6e57364`, then correcting a development
preview port conflict. Replit expected the frontend on port 5000, but Vite was
on 5173 and the Express API occupied 5000. Its development setup now serves Vite
on 5000 and the API on 5001, with `/api` working through Vite's proxy. It also
restored the Replit workspace-managed preview workflow that the Git sync removed
and added a short project note about that workflow. The exact workflow/note edits
were not included in the supplied handoff.

| Configuration | Local GitHub source at this checkpoint | Reported Replit development workspace |
| --- | --- | --- |
| Vite frontend | 5173 | 5000 |
| Express API | 5000 | 5001 |
| Preview API access | Vite proxies `/api` to the API | Proxy health check returned 200 |
| Preview workflow | Repository `.replit` runs `npm run dev` | Workspace-managed workflow restored |

The Agent identified `package.json` and `vite.config.ts` as local Replit changes
that should eventually be pushed to GitHub to survive future pulls. It explicitly
said it had not pushed them. This documentation task does not apply those changes,
commit or push them, or invoke another deployment. Inspect and reconcile the actual
Replit diffs before a future sync; do not assume GitHub contains this preview fix.

Reported checks: typecheck, all 344 tests and production build passed; the built
server responded successfully; `/api/health` returned 200 through the local Vite
proxy; the frontend entry module was served as JavaScript rather than failing to
load. Replit's preview browser reached the app's no-WebGL fallback because it had
no usable WebGL GPU. An external-domain curl encountered a Replit access-gate 403;
the successful local checks do not independently prove public-domain access.
Bundle-size and sourcemap warnings were described as non-blocking, consistent
with the already recorded local build warnings.

The Agent UI reported "Free — No credits used" for its approximately one-minute
run. This is a reported Agent charge result, not verification of deployment or
hosting charges. CPU/RAM, maximum machine count and cold-start behavior were not
specified in the handoff and remain unverified here.

Assessment: separating Vite and the API onto distinct ports makes sense for the
Replit development preview. Production should continue using `npm run build`
and `npm run start`, with one built Node process serving the frontend and API on
port 5000. The report does not establish a change to that production arrangement.
The preview's missing GPU explains the fallback without proving the live 3D race
or export works; real-browser/device acceptance remains separate.

## 2026-12-25 — pull and redeploy through the Replit MCP

The user asked for this update to go through the Replit MCP. Its only way to pull is one short
request to the Replit Agent, so that rule of October ("no paid Agent") does not cover this update.
Replit keeps its own `package.json` scripts, `vite.config.ts` ports and `.replit` workflow for the
preview. This push does not touch those three files, so a normal pull keeps them.

Done the same day. `main` moved from `6e57364` to `69e92d8`; the Agent merged it, kept the preview
settings, and reported a passing build and a clean tree. `publish_app` then finished with "success".
The public page serves the same bundle that was tested locally. Checked there: health, server-made
Space (0.8 s) and Dark Forest (3.2 s) races, the map menu and both maps at 390x844 and 1280x720.
Still open: a physical phone, Safari, an export from the public page, and the machine size.

## 2026-12-27 — five living worlds, music and twelve rivals published

Same way as on December 25, with the user's approval. `main` moved from `a91aaa5` to `867b519`. The
Agent merged it without conflicts, kept the preview settings, and reported types, build and a clean
tree. `publish_app` finished with "success" in about a minute. The public scripts, styles and one
music file are identical to the ones tested locally, and the public API makes a race in all seven worlds
(0.6 to 2.1 s). Looked at in desktop Chrome: an old Desert link and a new Magma race.
Still open: a physical phone, Safari, an export from the public page, and the machine size.

## Manual controls, no paid Agent

1. Open Replit's Git pane and pull `origin/main` from `CVilla90/canicarrera`.
   Inspect local changes first. If Replit reports conflicts or divergent history,
   stop and preserve those changes; do not force-pull or reset the workspace.
2. In Publishing → Adjust settings → Machine configuration, choose Autoscale,
   1 vCPU / 1 GiB and max 1 machine, if that CPU/RAM pairing is offered. Otherwise
   choose the smallest supported pairing. Review the displayed price.
3. Confirm the build is `npm run build`, the run is `npm run start`, and public
   port 80 maps to local port 5000. Republish once, after all settings are ready.
4. Open the public URL and check a Space race, copied race link and MP4 export.
   Continue the real-phone/Safari and human audio/motion acceptance from
   `docs/DEVELOPMENT.md`. Desktop screenshots cannot close those gates.

The connected Replit MCP provides read/search/status and publishing tools. Its
update and question tools invoke the Replit Agent; no Git pull, shell, file-write
or machine-size tool is available. Avoid those Agent tools under the user's
zero-Agent-cost constraint. MCP `publish_app` reuses existing deployment settings,
so use it only after the workspace revision and settings have been confirmed.
The user chose manual Replit controls if synchronization requires extra complexity.

## Resource evidence and costs

The production Node server only curates/specifies races and serves static files.
WebGL and MP4 encoding run on the user's GPU. A local production check on Node
22.22.2, pinned to one CPU core, completed 24 requests in pairs across unconstrained,
Space, Space/Jungle split, Magma and Grand Prix races. Median response was 1.6 s,
p95 8.7 s and maximum 9.4 s. Local memory samples peaked around 140 MiB. Evidence
is under `artifacts/acceptance/2026-10-12-server-*.json` (ignored local artifacts).
This supports starting with 1 GiB for 1–2 users; the laptop CPU is not a Replit
vCPU benchmark. Branch generation can make two simultaneous users wait several
seconds. Check cold-start behavior on Replit after the single planned redeploy.

CPU/RAM comments in `.replit` document the target, but do not apply machine limits.
Keeping max machines at one bounds scaling cost. It is not a dollar spending cap.
Replit hosting usage/requests/data transfer and any account fees are separate
from the user's stated $1 redeploy allowance; the MCP cannot inspect billing or
guarantee a $1 total. Check account credits and the displayed price before publish.

Official references: [machine settings](https://docs.replit.com/features/publishing/machine-configuration)
and [publishing costs](https://docs.replit.com/billing/deployment-pricing).
