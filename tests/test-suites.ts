/** The independent module suites, in the order `npm test` runs them. */
import { testApex } from './test-apex.ts';
import { testOvertaking } from './test-overtaking.ts';
import { testCeremony } from './test-ceremony.ts';
import { testThemes } from './test-themes.ts';
import { testRailway } from './test-railway.ts';
import { testLogMagma } from './test-log-magma.ts';
import { testMagmaMascots } from './test-magma-mascots.ts';
import { testWaterfallCamera } from './test-waterfall-camera.ts';
import { testTrackGraph } from './test-track-graph.ts';
import { testGraphSim } from './test-graph-sim.ts';
import { testGraphPresentation } from './test-graph-presentation.ts';
import { testGraphObservation } from './test-graph-observation.ts';
import { testGraphIntegration } from './test-graph-integration.ts';
import { testSpace } from './test-space.ts';
import { testPublicGraph } from './test-public-graph.ts';
import { testTunnelMountain } from './test-tunnel-mountain.ts';
import { testPresentation } from './test-presentation.ts';
import { testJungle } from './test-jungle.ts';
import { testDarkForest } from './test-dark-forest.ts';
import { testGraphicsTiers } from './test-graphics-tiers.ts';
import { testRivals } from './test-rivals.ts';
import { testLife } from './test-life.ts';
import { testExportLifecycle } from './test-export-lifecycle.ts';

export type Check = (name: string, condition: boolean, detail?: string) => void;
export const SUITES: readonly { name: string; run: (check: Check) => void | Promise<void> }[] = [
  { name: 'apex', run: testApex },
  { name: 'overtaking', run: testOvertaking },
  { name: 'ceremony', run: testCeremony },
  { name: 'themes', run: testThemes },
  { name: 'railway', run: testRailway },
  { name: 'magma-mascots', run: testMagmaMascots },
  { name: 'rivals', run: testRivals },
  { name: 'life', run: testLife },
  { name: 'log-magma', run: testLogMagma },
  { name: 'waterfall-camera', run: testWaterfallCamera },
  { name: 'track-graph', run: testTrackGraph },
  { name: 'graph-sim', run: testGraphSim },
  { name: 'graph-presentation', run: testGraphPresentation },
  { name: 'graph-observation', run: testGraphObservation },
  { name: 'graph-integration', run: testGraphIntegration },
  { name: 'space', run: testSpace },
  { name: 'public-graph', run: testPublicGraph },
  { name: 'tunnel-mountain', run: testTunnelMountain },
  { name: 'presentation', run: testPresentation },
  { name: 'jungle', run: testJungle },
  { name: 'dark-forest', run: testDarkForest },
  { name: 'graphics-tiers', run: testGraphicsTiers },
  { name: 'export-lifecycle', run: testExportLifecycle },
];
