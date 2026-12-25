/** Full-world graph renderer. All terrain and decoration reserve every physical edge. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, Points,
  PointsMaterial, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { TrackGraph } from '@shared/trackGraph.ts';
import type { Palette } from '@shared/palette.ts';
import { stream, COSMETIC } from '@shared/rng.ts';
import { buildGraphWorldLayout } from './GraphWorldLayout.ts';
import { graphSceneryCourse } from './GraphWorldLayout.ts';
import { buildSpaceWorld } from './SpaceWorld.ts';
import { buildJungleWorld } from './JungleWorld.ts';
import { buildMagmaWorld, buildLavaLakeMesh, magmaMaterial } from './MagmaWorld.ts';
import { buildDarkWorld, type WorldParts } from './World.ts';
import { buildAttributionLayout } from './AttributionLayout.ts';
import type { Sightline } from './GroundCoverLayout.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWaterWorld } from './WaterWorld.ts';
import { skyMaterial } from '../render/sky.ts';

function graphGrandstandGeometry():BufferGeometry {
  const parts:BufferGeometry[]=[];
  for(let i=0;i<4;i++) {
    const box=new BoxGeometry(1,.22,.25).toNonIndexed();box.translate(0,-.39+i*.2,-.375+i*.25);
    const color=new Color(i%2?0xd5d9db:0x9b3138),data=new Float32Array(box.attributes.position.count*3);
    for(let j=0;j<box.attributes.position.count;j++)data.set([color.r,color.g,color.b],j*3);
    box.setAttribute('color',new BufferAttribute(data,3));parts.push(box);
  }
  const roof=new BoxGeometry(1,.06,1).toNonIndexed();roof.translate(0,.46,0);
  const colors=new Float32Array(roof.attributes.position.count*3);colors.fill(.18);roof.setAttribute('color',new BufferAttribute(colors,3));parts.push(roof);
  const geometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());return geometry;
}

export function buildGraphWorld(graph: TrackGraph, palette: Palette, seed: string, preset: string, billboards=false, views?: readonly Sightline[]): WorldParts {
  if (palette.name === 'selvaoscura') {
    const course = graphSceneryCourse(graph), exit = course.finishS - graph.finishLocalS;
    return buildDarkWorld(course, palette, seed, billboards ? (reserve) => buildAttributionLayout({ ...course, tubeRadius: graph.spec.halfWidth,
      landmarks: [45, 100, exit + 50, exit + 110, course.finishS - 50].map((s) => ({ s })) }, seed, reserve) : null, exit + 12, views);
  }
  const layout = buildGraphWorldLayout(graph, palette, seed, billboards), terrain = layout.terrain;
  const group = new Group(); group.name = 'graph-world';
  const sky = new Mesh(new SphereGeometry(Math.max(terrain.reach * 3, 500), 24, 16), skyMaterial(palette));
  sky.position.set(terrain.centre.x, terrain.centre.y, terrain.centre.z); sky.renderOrder = -1;
  if (palette.kind === 'surface') group.add(sky);
  else { sky.geometry.dispose(); (sky.material as ShaderMaterial).dispose(); }
  let forest: ReturnType<typeof buildJungleWorld> | null = null, volcanoes: ReturnType<typeof buildMagmaWorld> | null = null;
  let lava: ReturnType<typeof magmaMaterial> | null = null;
  const lake=layout.lavaLake?buildLavaLakeMesh(layout.lavaLake,terrain,layout.lavaPonds,seed,preset):null;
  if(lake)group.add(lake.group);
  const course=graphSceneryCourse(graph);
  const water=layout.water?buildWaterWorld(layout.water,terrain.meshHeightAt,{course,preset,reserved:layout.attribution.propExclusions}):null;
  if(water)group.add(water.group);
  const space = palette.kind === 'orbit' ? buildSpaceWorld(course, seed, preset) : null;
  if (space) group.add(space.group);
  if (palette.kind === 'surface' && palette.ground !== null) {
    const g = new PlaneGeometry(terrain.size, terrain.size, terrain.segments, terrain.segments), positions = g.getAttribute('position');
    for (let i = 0; i < positions.count; i++) positions.setZ(i,
      terrain.heightAt(terrain.centre.x + positions.getX(i), terrain.centre.z - positions.getY(i)) - terrain.centre.y);
    g.computeVertexNormals(); lava = palette.name === 'magma' ? magmaMaterial() : null;
    const ground = new Mesh(g, lava?.material ?? new MeshStandardMaterial({ color: palette.ground, roughness: 1 }));
    ground.name = 'graph-all-edge-terrain'; ground.rotation.x = -Math.PI / 2;
    ground.position.set(terrain.centre.x, terrain.centre.y, terrain.centre.z); group.add(ground);
    if (layout.plants.length) { forest = buildJungleWorld(layout.plants, preset); group.add(forest.group); }
    if (layout.volcanoes) { volcanoes = buildMagmaWorld(layout.volcanoes, preset, terrain.meshHeightAt); group.add(volcanoes.group); }
    if (layout.props.length) {
      const geometry = palette.props === 'grandstands' ? graphGrandstandGeometry() : palette.props === 'dunes' ? new SphereGeometry(1, 10, 6) :
        palette.props === 'shards' ? new OctahedronGeometry(1) : palette.props === 'basalt' ? new IcosahedronGeometry(1) : new ConeGeometry(1, 3.4, 7);
      const material = new MeshStandardMaterial({ color: palette.props==='grandstands'?0xffffff:palette.propColor,vertexColors:palette.props==='grandstands', roughness: 1 });
      const mesh = new InstancedMesh(geometry, material, layout.props.length); mesh.name = `graph-props-${palette.props}`;
      const matrix = new Matrix4(), q = new Quaternion();
      layout.props.forEach((p, i) => {
        q.setFromAxisAngle(new Vector3(p.axisX, p.axisY, p.axisZ), p.angle);
        mesh.setMatrixAt(i, matrix.compose(new Vector3(p.x, p.y, p.z), q, new Vector3(p.scaleX, p.scaleY, p.scaleZ)));
      }); mesh.instanceMatrix.needsUpdate = true; group.add(mesh);
    }
  }
  if (palette.kind === 'orbit') {
    const rng = stream(seed, COSMETIC.stars), positions = new Float32Array(palette.starCount * 3);
    for (let i = 0; i < palette.starCount; i++) {
      const u = rng.range(-1, 1), phi = rng.range(0, Math.PI * 2), r = rng.range(180, 420), sq = Math.sqrt(1 - u * u);
      positions.set([terrain.centre.x + r * sq * Math.cos(phi), terrain.centre.y + r * u * .7 + 40,
        terrain.centre.z + r * sq * Math.sin(phi)], i * 3);
    }
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(positions, 3));
    const stars = new Points(geo, new PointsMaterial({ color: palette.star, size: 1.1, transparent: true, opacity: .85, fog: false, depthWrite: false }));
    stars.name = 'graph-stars'; group.add(stars);
  }
  let motes: WorldParts['motes'] = null;
  if (palette.moteCount > 0) {
    const rng = stream(seed, COSMETIC.motes), initial = new Float32Array(palette.moteCount * 3);
    for (let i = 0; i < initial.length; i++) initial[i] = rng.range(-90, 90);
    const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(initial), 3));
    const points = new Points(geo, new PointsMaterial({ color: palette.moteColor, size: .12, transparent: true, opacity: .65, depthWrite: false, fog: false }));
    group.add(points); motes = { points, initial, span: 90,
      drift: palette.motes === 'snow' ? new Vector3(.6, -1.5, .2) : palette.motes === 'sand' ? new Vector3(6.5, -.4, 1.2) :
        palette.motes === 'ash' ? new Vector3(1.7, -.65, .5) : new Vector3(.3, .55, .2) };
  }
  const coverSite = palette.kind === 'surface' ? { course, groundAt: terrain.meshHeightAt, exclusions: [...layout.attribution.propExclusions,
    ...(layout.water ? [layout.water.bankExclusion] : []), ...(layout.lavaLake ? [layout.lavaLake, ...layout.lavaPonds].map(p => p.propExclusion) : []),
    ...(layout.volcanoes?.volcanoes.map(v => ({ points: [{ x: v.x, z: v.z }], radius: v.radius })) ?? [])] } : undefined;
  return { group, motes, coverSite, water: layout.water, lavaLake:layout.lavaLake, lavaPonds:layout.lavaPonds, updateWater:water?.update, setPiece: null,
    attribution: layout.attribution,
    characterReservations:[...layout.attribution.propExclusions,
      ...(layout.lavaLake?[layout.lavaLake,...layout.lavaPonds].map(p=>p.propExclusion):[]),
      ...(layout.volcanoes?.volcanoes.map(v=>({points:[{x:v.x,z:v.z}],radius:v.radius}))??[]),
      ...layout.props.map(p=>({points:[{x:p.x,z:p.z}],radius:p.radius}))],characterGroundAt:terrain.meshHeightAt,
    setPreset: next => { forest?.setPreset(next); volcanoes?.setPreset(next); space?.setPreset(next); water?.setPreset(next);lake?.setPreset(next); },
    updateSpace: space?.update,
    updateForest: time => forest?.update(time), updateVolcanoes: time => { lava?.update(time); volcanoes?.update(time); lake?.update(time); } };
}
