# Stakeholder ideas, reviewed 2026-12-25

Source: the stakeholder's PDF "Canicarreras lista de ideas y comentarios", two
sheets, 32 numbered ideas plus one separate idea (a phone app). These are
suggestions to weigh, not requirements. Sheet 1 repeats the list from September;
sheet 2 is new. A = sheet 1, B = sheet 2. Nothing here is approved for
building except the items marked "approved", which were already under way.

Every status below was checked against the code on this date.

**Update, same day.** The user approved and these are now built: A13 and A11 (real overtaking),
A14 (finish line and podium), B17 (optional "Pick your marble"), A6 (corner logo), B4 (sharp sign),
B5 (floating platforms), B7 and B8 (spectators follow the marbles and celebrate). The tables below
describe the state before that. The rest is still not approved.

## The one that matters most: the race is decided at the grid

A13 says marbles that start at the back always lose. That is true, and measured:

| Races simulated | Winner started in the front row |
|---|---|
| Ordinary, 360 seeds | 360 of 360 |
| Picked by the server, 12 picks from 24 seeds each | 12 of 12 |
| Split race, 75 seeds | 71 of 75 |

The average finishing place by starting row is 1.8, 3.6, 5.4 and 7.2: almost the
starting order. Cause: `shared/sim.ts` gives each marble a fixed left or right
lane for the whole race, so a marble can never pass the one ahead of it in its
own lane. Only the two lanes compete with each other.

A11 (marbles climb over each other) has the same root. In 8 races, some pair
overlapped by more than 3% of its diameter in 29% of the sampled moments, and by
more than 20% in 8.5%.

Obstacles (A5, B10) and a wider track (B1) are asking for the same thing: real
overtaking. A wider picture alone would change nothing while lanes are fixed.

**Proposal:** a new simulation version where marbles move sideways, touch for
real, and can pass. Old links keep the old simulation, so their results stay
the same. This is the largest item here and the most valuable one.

## Already in

| Idea | State |
|---|---|
| A3, A4 marbles and names from the artist's sheet | 12 marbles with their own pattern, emblem and name (`RivalRoster.ts`) |
| A7 traffic light at the start | On the page and inside the video |
| A9 more kinds of track | Six shapes plus the split race; a flat Grand Prix road |
| A12 no percentage in the standings | Names only, with a thin position bar |
| B6 everything in English | A Spanish/English switch, also for the video. Marble names are English |
| B16 jungle trees, river, sun | Done with the three graphics tiers |
| A1 more backgrounds | Jungle, desert, snow, volcano, Grand Prix, space; mine and ice tunnels. Forest, river and cave are being built (Dark Forest, approved) |

## Partly in

| Idea | Missing |
|---|---|
| A5 obstacles, forks, jumps | Forks exist; obstacles and jumps do not |
| A14 finish line and prizes | Confetti and a winner card in the video; a waving flag in Grand Prix only. No black and white finish, no podium in the video |
| A2, B14 space: planets, black hole, exploding sun, aliens, ships | Basic versions exist. The full rework is approved and comes after Dark Forest |
| B8 spectators jump more | They do get more excited, but only when the pack is near |
| B11, B12, B13 more animals | Two kinds per map today. The penguin in the jungle is already gone |
| A8, B15 music | Volume can go to zero and effects stay. Adding their own song is not possible yet |

## Not in

| Idea | View |
|---|---|
| A6 logo in a corner for the first 10 s | Easy, good for the brand |
| A10, B9 choose 1, 2 or 4 minutes | Races last about 74 s now. Worth it after overtaking works: four minutes of a decided race is long. Long exports on phones need testing |
| A11 marbles overlap | See above |
| B2, B3 pits, fire, elimination and its notice | Fun, but it is another game mode: marbles are attached to the track today. Later, and only after the new simulation |
| B4 roadside sign looks pixelated from far away | True: the sign has no reduced versions for distance (`finishTexture` in `Attribution.ts`). Minutes of work |
| B5 floating platforms instead of posts | Easy; looks cleaner |
| B7 spectators turn to follow the marbles | Easy, and makes them feel alive |
| B17 "Pick your marble" intro, 3 to 4 s | Best small idea in the list: viewers choose a side before the race starts |
| B18 marbles fly off steep drops | Needs the new simulation to be honest; a purely visual hop is possible earlier |
| Phone app, paid skins and maps | Too early. The web page already works on phones. A small watermark is reasonable; stopping someone from filming a screen is not possible |
| A1 PUBG maps as backgrounds | No: they belong to another company |

## Suggested order

1. Quick wins together: B4 sharp sign, B7 and B8 livelier spectators, B5 floating
   platforms, A6 corner logo.
2. B17 "Pick your marble" intro and A14 podium with a proper finish line.
3. New simulation with real overtaking (A13, A11, A5, B1, B10).
4. Choice of length (A10, B9) and own music in the video (A8, B15).
5. A few animals per map (B11 to B13), where they fit the place.
