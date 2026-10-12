/** Vite-only acceptance fixture. Not a production build entry or selectable race. */
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer } from 'three';
import { generateSpec } from '@shared/generator.ts';
import { generateSplitTrack } from '@shared/splitGenerator.ts';
import { PHYSICS } from '@shared/spec.ts';
import { hslToHex } from '@shared/palette.ts';
import { GraphPresentationTimeline, graphPresentationSample } from '../scene/GraphPresentationTimeline.ts';
import { buildGraphRoad, graphRoadSurface } from '../scene/GraphTrackPresentation.ts';
import { marblePattern, patternValue } from '../scene/MarbleAppearance.ts';
import { buildGraphTerrainHeightfield } from '../scene/TerrainLayout.ts';
import { buildBroadcastOverlay } from '../scene/BroadcastOverlay.ts';
import { graphPhysicalGap } from '@shared/trackGraph.ts';
import { buildGraphScore } from '@shared/audio/graphScore.ts';
import { STRINGS } from '../i18n.ts';
import { exportForkFixture } from './export-fork.ts';

const seed = new URL(location.href).searchParams.get('seed') ?? 'FORK001';
const base = generateSpec(seed);
const spec = { version: 2 as const, generator: 5 as const, seed, simSeed: seed, track: generateSplitTrack(seed), marbles: base.marbles };
const started = performance.now(), timeline = new GraphPresentationTimeline(spec), buildMs = performance.now() - started;
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); document.body.append(renderer.domElement);
const scene = new Scene(); scene.background = new Color(0x15212c);
scene.add(new AmbientLight(0xc6ddff, 2));
const light = new DirectionalLight(0xfff1d8, 3); light.position.set(90, 140, 90); scene.add(light);
const camera = new PerspectiveCamera(55, 1, .1, 1000), road = buildGraphRoad(timeline.graph); scene.add(road.group);
const overlay = buildBroadcastOverlay(spec); camera.add(overlay.group); scene.add(camera);
const disposables: { dispose(): void }[] = [];
// Thin paint follows each real surface. There is no road through the gap.
for (const edge of timeline.graph.edges.values()) {
  const data = graphRoadSurface(timeline.graph, edge.spec.id);
  for (const side of [0, 1]) {
    const positions = new Float32Array((data.steps + 1) * 6);
    for (let i = 0; i <= data.steps; i++) {
      const frame = edge.table.frameAt(i * edge.length / data.steps);
      for (let j = 0; j < 2; j++) {
        const p = frame.p.clone().addScaled(frame.side, (side ? 1 : -1) * (timeline.graph.spec.halfWidth - .05 - j * .055)).addScaled(frame.d, -.012);
        positions.set([p.x, p.y, p.z], i * 6 + j * 3);
      }
    }
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(data.indices, 1)); geometry.computeVertexNormals();
    const material = new MeshStandardMaterial({ color: edge === timeline.graph.branches[0] ? 0x51c4ed : edge === timeline.graph.branches[1] ? 0xf5a24c : 0xeeeecc, side: DoubleSide });
    scene.add(new Mesh(geometry, material)); disposables.push(geometry, material);
  }
}
const marbles = spec.marbles.map(m => {
  const geometry = new SphereGeometry(PHYSICS.marbleRadius, 32, 20), colors = new Float32Array(geometry.attributes.position.count * 3);
  const hue = new Color(hslToHex(m.hue, m.sat, m.light)), pearl = new Color(0xf3eee1), v = new Vector3(), color = new Color();
  const pattern = marblePattern(seed, m.id);
  for (let i = 0; i < geometry.attributes.position.count; i++) {
    v.fromBufferAttribute(geometry.attributes.position, i).normalize();
    color.copy(hue).lerp(pearl, patternValue(pattern, v.x, v.y, v.z) * .9); color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .26, metalness: .2 });
  const mesh = new Mesh(geometry, material); scene.add(mesh); disposables.push(geometry, material); return mesh;
});
const terrain = buildGraphTerrainHeightfield(timeline.graph, 8);
const groundGeometry = new PlaneGeometry(terrain.size, terrain.size, terrain.segments, terrain.segments);
const groundPositions = groundGeometry.attributes.position;
for (let i = 0; i < groundPositions.count; i++) {
  const x = terrain.centre.x + groundPositions.getX(i), z = terrain.centre.z - groundPositions.getY(i);
  groundPositions.setZ(i, terrain.heightAt(x, z) - terrain.centre.y);
}
groundGeometry.computeVertexNormals();
const groundMaterial = new MeshStandardMaterial({ color: 0x426052, roughness: 1 });
const ground = new Mesh(groundGeometry, groundMaterial); ground.rotation.x = -Math.PI / 2;
ground.position.set(terrain.centre.x, terrain.centre.y, terrain.centre.z);
scene.add(ground); disposables.push(groundGeometry, groundMaterial);
const sample = graphPresentationSample(spec);
function draw(time: number) {
  timeline.sample(time, camera.aspect, sample);
  sample.marbles.forEach((pose, row) => { marbles[row].position.copy(pose.position); marbles[row].quaternion.copy(pose.quaternion); });
  camera.position.copy(sample.camera.position); camera.quaternion.copy(sample.camera.quaternion); camera.fov = sample.fov; camera.updateProjectionMatrix();
  const ordered = sample.standings.map(id => sample.marbles.find(m => m.id === id)!);
  const gap = graphPhysicalGap(timeline.graph, ordered[0], ordered[1]);
  const caption = gap === null ? STRINGS.es['hud.splitGap'] : `${STRINGS.es['hud.gap']} ${Math.max(0, gap).toFixed(1)} m`;
  overlay.resize(camera.aspect, camera.fov); overlay.update(sample.time, sample, timeline, true, caption);
  renderer.render(scene, camera); return sample;
}
function resize(width = innerWidth, height = innerHeight) { renderer.setSize(width, height); camera.aspect = width / height; draw(sample.time); }
resize();
const score = buildGraphScore(spec, timeline.summary, { genre: 'rock' });
const preview = { spec, timeline, score, renderer, scene, camera, buildMs, draw, resize,
  exportVideo: async () => {
    const time = sample.time;
    try {
      const result = await exportForkFixture(timeline, score, renderer, resize, draw);
      const url = URL.createObjectURL(result.blob), link = document.createElement('a');
      link.href = url; link.download = `internal-${seed}-1080p30.mp4`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { references: result.references, coverage: result.coverage, frames: result.totalFrames,
        elapsedMs: result.elapsedMs, bytes: result.blob.size };
    } finally { draw(time); }
  },
  dispose: () => { removeEventListener('resize', onResize); road.dispose(); overlay.dispose(); camera.remove(overlay.group);
    disposables.forEach(d => d.dispose()); scene.clear(); renderer.dispose(); renderer.domElement.remove(); } };
function onResize() { resize(); }
addEventListener('resize', onResize);
Object.assign(window, { __forkPreview: preview });
draw(timeline.splitShot!.start + (timeline.splitShot!.end - timeline.splitShot!.start) / 2);
