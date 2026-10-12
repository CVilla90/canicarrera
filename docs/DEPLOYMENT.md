# Conservative Replit update

The existing app is https://canicarrera.replit.app and its IDE is
https://replit.com/@cavilla/canicarrera. Sync the verified GitHub `main` before
republishing; publishing the old Replit workspace would redeploy old code.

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
