/**
 * Surface worlds: sky, terrain, scenery, atmosphere.
 *
 * The original six palettes hang the chute in space with a star field behind
 * it, which is beautiful and costs almost nothing — but it is one location, not
 * a set of them. A biome is a bigger idea than a colour scheme: a jungle needs
 * a canopy under the track and pollen in the light, and recolouring a void
 * green just gives you a green void.
 *
 * Everything here is **cosmetic and deterministic**. Placement comes from
 * `COSMETIC.props` / `COSMETIC.motes`, which are their own RNG streams, so
 * adding a tree cannot shift a marble's luck by a single value — the rule
 * `shared/rng.ts` exists to protect. Nothing in this file is ever read by the
 * simulator.
 *
 * ## Cost
 *
 * Scenery is a single `InstancedMesh` per world (one draw call for 150 trees)
 * and motes are one `Points`. Terrain is one displaced plane. The whole world
 * is therefore roughly three extra draw calls, which is what makes it
 * affordable on the phone tier as well as on a desktop.
 */
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry as Geometry,
} from 'three';

import type { Palette } from '@shared/palette.ts';
import type { Track } from '@shared/track.ts';
import { COSMETIC, stream } from '@shared/rng.ts';
import { forestPoints, planForest } from '@shared/darkForest.ts';
import { buildPropLayout, type PropExclusionZone, type SceneryCourse } from './WorldLayout.ts';
import { buildDarkForestLayout, type DarkForest } from './DarkForestLayout.ts';
import { buildDarkForest, PLANNING, type DarkForestParts } from './DarkForestWorld.ts';
import { buildTerrainHeightfield, withTerrainHeight } from './TerrainLayout.ts';
import type { CoverSite, Sightline } from './GroundCoverLayout.ts';
import { buildJungleLayout } from './JungleLayout.ts';
import { buildJungleWorld } from './JungleWorld.ts';
import { buildWaterFeatureLayout, carvedWaterHeight, type WaterFeatureLayout } from './WaterFeatureLayout.ts';
import { buildWaterWorld } from './WaterWorld.ts';
import { buildMagmaLayout, type MagmaLayout } from './MagmaLayout.ts';
import { buildMagmaWorld, buildLavaLakeMesh, magmaMaterial } from './MagmaWorld.ts';
import { buildLavaLake, buildLavaPonds, lavaTerrain, type LavaLake } from './LavaLakeLayout.ts';
import { buildSpaceWorld, type SpaceWorld } from './SpaceWorld.ts';
import { skyMaterial } from '../render/sky.ts';
import { buildRailwayLayout } from './RailwayLayout.ts';
import { buildRailwaySupports } from './RailwayWorld.ts';
import { buildJunglePassage, mountainPlants } from './JunglePassage.ts';
import { buildTunnelMountainLayout, type TunnelMountainLayout } from './TunnelMountainLayout.ts';
import type { GrandPrixLayout } from './GrandPrixLayout.ts';
import {
  buildAttributionLayout,
  type AttributionLayout,
  type AttributionLayoutOptions,
} from './AttributionLayout.ts';
import {
  buildDesertMineTunnelLayout,
  buildGlacierIceCaveLayout,
  buildJungleRuinLayout,
  type DesertMineTunnelLayout,
  type GlacierIceCaveLayout,
  type LayoutVec3,
  type TunnelSetPieceLayout,
} from './SetPieceLayout.ts';

export interface WorldParts {
  group: Group;
  motes: { points: Points; drift: Vector3; span: number; initial: Float32Array } | null;
  setPiece: TunnelSetPieceLayout | null;
  attribution: AttributionLayout;
  setPreset?: (preset: string) => void;
  water: WaterFeatureLayout | null;
  magma?: MagmaLayout | null;
  lavaLake?: LavaLake | null;
  lavaPonds?: readonly LavaLake[];
  characterReservations?: readonly PropExclusionZone[];
  /** Where Mid and High may grow ground cover. */
  coverSite?: CoverSite;
  updateWater?: (time: number) => void;
  updateForest?: (time: number) => void;
  updateVolcanoes?: (time: number) => void;
  updateSpace?: (time: number, camera: Vector3, pack?: Vector3, party?: number) => void;
  /** Space paints its sky and planets once, and lights the race from its own sun. */
  space?: SpaceWorld;
  /** The Dark Forest, whose light and track follow its own layout. */
  dark?: { forest: DarkForest; parts: DarkForestParts };
}

/** The Dark Forest on either kind of course. Built for planning; the scene sets the tier once shots are chosen. */
export function buildDarkWorld(course: SceneryCourse, palette: Palette, seed: string, signs: ((options: AttributionLayoutOptions) => AttributionLayout) | null, earliestCave?: number, views?: readonly Sightline[]): WorldParts {
  const group = new Group(); group.name = 'world';
  const plan = planForest(forestPoints(course.total, (s) => course.table.frameAt(s)), course.total, course.finishS, earliestCave);
  // Signs stand on the forest floor: not up in the crowns, and not where the cave wall is.
  const attribution = signs?.({ exclusions: [{ startS: 0, endS: plan.treetopEnd + 12 }, { startS: (plan.cave?.mouthS ?? course.total) - 34, endS: course.total }] }) ?? { billboards: [], propExclusions: [], spectatorExclusions: [] };
  const forest = buildDarkForestLayout(course, seed, { earliestCave, reserved: attribution.propExclusions, arcs: attribution.spectatorExclusions, views }), parts = buildDarkForest(forest, PLANNING);
  group.add(parts.group);
  const motes = moteField(palette, seed); if (motes) group.add(motes.points);
  // Only the part of the course under open air: nothing grows over the cave that anyone could see.
  const above = forest.points.filter((p) => p.s <= (forest.mouth?.s ?? course.total)).map(({ x, z }) => ({ x, z })), { mouth } = forest;
  const coverSite: CoverSite = { course: { ...course, clearancePlan: above }, groundAt: forest.terrain.meshHeightAt,
    exclusions: [...forest.exclusions, ...attribution.propExclusions, ...(mouth ? [{ points: [{ x: mouth.x + mouth.hx * 6, z: mouth.z + mouth.hz * 6 }], radius: 19 }] : [])] };
  return { group, motes, coverSite, setPiece: null, attribution, water: forest.water, setPreset: parts.setPreset, updateForest: parts.update, dark: { forest, parts },
    characterReservations: [...forest.exclusions, ...attribution.propExclusions] };
}

/**
 * How far around the barrel the open channel wraps, each side of the bottom.
 *
 * The simulator puts a marble at `lane * 0.55 + sin(t) * swayAmp` radians, so
 * the extreme is a little over 1 rad — about 60°. 1.95 rad (112°) each side
 * therefore leaves a comfortable margin of wall above the highest a marble ever
 * rides, while still opening 136° of roof. Narrow this below ~1.2 and marbles
 * will start appearing outside the geometry on the banked sections.
 */
export const CHANNEL_ARC = 1.95;

/**
 * An open U-channel instead of a sealed tube.
 *
 * Built by hand rather than with `TubeGeometry` because that always closes the
 * ring. Walking the track's own frames (`p`, `d`, `side`) and emitting only the
 * lower arc gives a running surface with a real edge — which is what a rim needs
 * to sit on, and what makes the thing read as a track rather than a pipe.
 */
export function buildChannelGeometry(track: Track, radius: number, tubular: number): BufferGeometry {
  const radial = 14;
  const vertices = new Float32Array((tubular + 1) * (radial + 1) * 3);
  const normals = new Float32Array((tubular + 1) * (radial + 1) * 3);
  const uvs = new Float32Array((tubular + 1) * (radial + 1) * 2);
  const indices: number[] = [];

  let v = 0;
  let n = 0;
  let t = 0;
  for (let i = 0; i <= tubular; i++) {
    const s = (i / tubular) * track.total;
    const frame = track.table.frameAt(s);
    for (let j = 0; j <= radial; j++) {
      const theta = -CHANNEL_ARC + (j / radial) * (2 * CHANNEL_ARC);
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      // Outward from the axis: down-vector component plus side component.
      const ox = frame.d.x * cos + frame.side.x * sin;
      const oy = frame.d.y * cos + frame.side.y * sin;
      const oz = frame.d.z * cos + frame.side.z * sin;

      vertices[v++] = frame.p.x + ox * radius;
      vertices[v++] = frame.p.y + oy * radius;
      vertices[v++] = frame.p.z + oz * radius;
      // Facing INTO the channel, where the camera and the marbles are.
      normals[n++] = -ox;
      normals[n++] = -oy;
      normals[n++] = -oz;
      uvs[t++] = i / tubular;
      uvs[t++] = j / radial;
    }
  }

  const stride = radial + 1;
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(vertices, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Geometry per scenery kind. Kept deliberately crude — these are silhouettes. */
function propGeometry(palette: Palette): Geometry | null {
  switch (palette.props) {
    case 'trees':
      // A cone reads as a conifer/palm canopy at distance, which is all these
      // ever are — the camera is inside a tube looking along it.
      return new ConeGeometry(1, 3.4, 7);
    case 'dunes':
      // A squashed hemisphere. Real dunes are long and low; a sphere scaled
      // hard on Y and rotated gives that for one geometry.
      return new SphereGeometry(1, 10, 6);
    case 'shards':
      return new OctahedronGeometry(1, 0);
    case 'basalt':
      return new IcosahedronGeometry(1, 0);
    case 'grandstands':
      // Long, low blocks read as distant grandstands while keeping the world
      // to the same single instanced draw call as every other surface biome.
      return new BoxGeometry(1, 1, 1);
    default:
      return null;
  }
}

function moteSize(palette: Palette): number {
  switch (palette.motes) {
    case 'snow':
      return 0.16;
    case 'sand':
      return 0.09;
    case 'spores':
      return 0.11;
    case 'confetti':
      return 0.13;
    default:
      return 0.1;
  }
}

/** Where the motes go, per second. Sand blows sideways; snow falls. */
function moteDrift(palette: Palette): Vector3 {
  switch (palette.motes) {
    case 'ash':
      return new Vector3(1.7, -.65, .5);
    case 'snow':
      return new Vector3(0.6, -1.5, 0.2);
    case 'sand':
      return new Vector3(6.5, -0.4, 1.2);
    case 'spores':
      return new Vector3(0.3, 0.55, 0.2);
    case 'confetti':
      return new Vector3(1.8, -0.65, 0.55);
    default:
      return new Vector3();
  }
}

function moteField(palette: Palette, seed: string): WorldParts['motes'] {
  if (palette.motes === 'none' || palette.moteCount <= 0) return null;
  const rng = stream(seed, COSMETIC.motes);
  const span = 90;
  const count = palette.moteCount;
  const array = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    array[3 * i] = rng.range(-span, span);
    array[3 * i + 1] = rng.range(-span, span);
    array[3 * i + 2] = rng.range(-span, span);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(array, 3));
  const points = new Points(
    geo,
    new PointsMaterial({
      color: palette.moteColor,
      size: moteSize(palette),
      transparent: true,
      opacity: palette.motes === 'sand' ? 0.45 : 0.8,
      depthWrite: false,
      // Motes must NOT be fogged out: they are the nearest thing in the
      // frame and the whole point is that they pass the camera.
      fog: false,
    }),
  );
  return { points, drift: moteDrift(palette), span, initial: array.slice() };
}

const vector = (value: LayoutVec3): Vector3 => new Vector3(value.x, value.y, value.z);

/**
 * Turns the pure mine contract into a deliberately simple vertical slice.
 *
 * Two open faceted cylinders provide separate outside and inside surfaces. This
 * lives inside a ground-founded ridge with open portal faces. The portals and
 * timber frames explain the excavation from both directions. Everything is static except
 * for ordinary Three.js lights, so preview and offline export see identical
 * geometry at every simulation time.
 */
function buildTunnelMountain(layout: TunnelMountainLayout, kind: TunnelSetPieceLayout['kind']): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(layout.positions), 3));
  geometry.setIndex(layout.indices);
  geometry.computeVertexNormals();
  const glacier = kind === 'glacier-ice-cave', jungle = kind === 'jungle-ruin';
  const mountain = new Mesh(geometry, new MeshStandardMaterial({
    color: glacier ? 0xc4dbe8 : jungle ? 0x4f6b3a : 0xb98650,
    roughness: glacier ? 0.82 : 1,
    metalness: 0,
    flatShading: true,
    side: DoubleSide,
  }));
  mountain.name = glacier ? 'glacier-mountain-with-passage' : jungle ? 'jungle-mountain-with-passage' : 'desert-ridge-with-passage';
  return mountain;
}

function buildDesertMineTunnel(layout: DesertMineTunnelLayout): Group {
  const group = new Group();
  group.name = 'desert-mine-tunnel';

  const axis = vector(layout.axis).normalize();
  const centre = vector(layout.centre);
  const shellLength = vector(layout.exit.p).distanceTo(vector(layout.entrance.p));
  const cylinderRotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);

  const lining = new Mesh(
    new CylinderGeometry(
      layout.interiorRadius,
      layout.interiorRadius,
      shellLength + 0.12,
      11,
      1,
      true,
    ),
    new MeshStandardMaterial({
      color: 0x241813,
      roughness: 0.96,
      metalness: 0,
      side: BackSide,
    }),
  );
  lining.name = 'mine-interior-lining';
  lining.position.copy(centre);
  lining.quaternion.copy(cylinderRotation);
  group.add(lining);

  // A pair of heavy iron rims makes both transitions legible at race speed.
  const portalGeometry = new TorusGeometry(layout.interiorRadius + 0.02, 0.42, 8, 28);
  const portalMaterial = new MeshStandardMaterial({
    color: 0x6c4227,
    roughness: 0.86,
    metalness: 0.12,
  });
  const portalForward = new Vector3(0, 0, 1);
  for (const [name, portal] of [
    ['mine-entrance', layout.entrance],
    ['mine-exit', layout.exit],
  ] as const) {
    const rim = new Mesh(portalGeometry, portalMaterial);
    rim.name = name;
    rim.position.copy(vector(portal.p));
    rim.quaternion.setFromUnitVectors(portalForward, vector(portal.t).normalize());
    group.add(rim);
  }

  // Wall-hugging ribs instead of square roof beams. A chase camera rides as
  // high as 4.4 m above the chute; a rectangular cross-beam at that height
  // slices the entire broadcast frame in half. The inner edge of these ribs is
  // outside the explicit 5.5 m camera envelope.
  const timberGeometry = new TorusGeometry(layout.interiorRadius - 0.35, 0.22, 6, 20);
  const timbers = new InstancedMesh(
    timberGeometry,
    new MeshStandardMaterial({ color: 0x5b351f, roughness: 0.93, metalness: 0 }),
    layout.supports.length,
  );
  timbers.name = 'mine-timber-supports';
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const portalAxis = new Vector3(0, 0, 1);
  for (let i = 0; i < layout.supports.length; i++) {
    const support = layout.supports[i];
    quaternion.setFromUnitVectors(portalAxis, vector(support.t).normalize());
    timbers.setMatrixAt(
      i,
      matrix.compose(vector(support.p), quaternion, new Vector3(1, 1, 1)),
    );
  }
  timbers.count = layout.supports.length;
  timbers.instanceMatrix.needsUpdate = true;
  group.add(timbers);

  for (let i = 0; i < layout.lamps.length; i++) {
    const lamp = layout.lamps[i];
    const bulb = new Mesh(
      new SphereGeometry(0.18, 8, 6),
      new MeshBasicMaterial({ color: lamp.color }),
    );
    bulb.name = `mine-lamp-${i + 1}`;
    bulb.position.copy(vector(lamp.position));
    group.add(bulb);

    const light = new PointLight(lamp.color, lamp.intensity, lamp.distance, 2);
    light.position.copy(bulb.position);
    group.add(light);
  }

  return group;
}

/**
 * Glacier dressing for the shared tunnel contract.
 *
 * The shell, lining and ridges stay outside the same authored camera envelope
 * as the mine. Icicle transforms come entirely from the pure layout, including
 * a conservative radius around each cone, so this renderer never gets to
 * invent an untested obstruction.
 */
function buildGlacierIceCave(layout: GlacierIceCaveLayout): Group {
  const group = new Group();
  group.name = 'glacier-ice-cave';

  const axis = vector(layout.axis).normalize();
  const centre = vector(layout.centre);
  const shellLength = vector(layout.exit.p).distanceTo(vector(layout.entrance.p));
  const cylinderRotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);

  const lining = new Mesh(
    new CylinderGeometry(
      layout.interiorRadius,
      layout.interiorRadius,
      shellLength + 0.12,
      12,
      2,
      true,
    ),
    new MeshStandardMaterial({
      color: 0x7fc7e4,
      emissive: 0x163f5b,
      emissiveIntensity: 0.42,
      roughness: 0.34,
      metalness: 0.08,
      flatShading: true,
      side: BackSide,
    }),
  );
  lining.name = 'ice-cave-inner-lining';
  lining.position.copy(centre);
  lining.quaternion.copy(cylinderRotation);
  group.add(lining);

  const portalGeometry = new TorusGeometry(layout.interiorRadius + 0.04, 0.5, 7, 28);
  const portalMaterial = new MeshStandardMaterial({
    color: 0xd5f8ff,
    emissive: 0x2a718e,
    emissiveIntensity: 0.5,
    roughness: 0.27,
    metalness: 0.08,
  });
  const portalForward = new Vector3(0, 0, 1);
  for (const [name, portal] of [
    ['ice-cave-entrance', layout.entrance],
    ['ice-cave-exit', layout.exit],
  ] as const) {
    const rim = new Mesh(portalGeometry, portalMaterial);
    rim.name = name;
    rim.position.copy(vector(portal.p));
    rim.quaternion.setFromUnitVectors(portalForward, vector(portal.t).normalize());
    group.add(rim);
  }

  const ridgeGeometry = new TorusGeometry(layout.interiorRadius - 0.34, 0.2, 6, 20);
  const ridges = new InstancedMesh(
    ridgeGeometry,
    new MeshStandardMaterial({
      color: 0xb8eaff,
      emissive: 0x245a73,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.06,
      flatShading: true,
    }),
    layout.ridges.length,
  );
  ridges.name = 'ice-cave-crystal-ridges';
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  for (let i = 0; i < layout.ridges.length; i++) {
    const ridge = layout.ridges[i];
    quaternion.setFromUnitVectors(portalForward, vector(ridge.t).normalize());
    ridges.setMatrixAt(
      i,
      matrix.compose(vector(ridge.p), quaternion, new Vector3(1, 1, 1)),
    );
  }
  ridges.count = layout.ridges.length;
  ridges.instanceMatrix.needsUpdate = true;
  group.add(ridges);

  const icicleGeometry = new ConeGeometry(1, 1, 7);
  const icicles = new InstancedMesh(
    icicleGeometry,
    new MeshStandardMaterial({
      color: 0xd9f7ff,
      emissive: 0x245d78,
      emissiveIntensity: 0.34,
      roughness: 0.24,
      metalness: 0.04,
      flatShading: true,
    }),
    layout.icicles.length,
  );
  icicles.name = 'ice-cave-icicles';
  const coneAxis = new Vector3(0, 1, 0);
  const root = new Vector3();
  const tip = new Vector3();
  const direction = new Vector3();
  const midpoint = new Vector3();
  for (let i = 0; i < layout.icicles.length; i++) {
    const icicle = layout.icicles[i];
    root.copy(vector(icicle.root));
    tip.copy(vector(icicle.tip));
    direction.subVectors(tip, root).normalize();
    midpoint.addVectors(root, tip).multiplyScalar(0.5);
    quaternion.setFromUnitVectors(coneAxis, direction);
    icicles.setMatrixAt(
      i,
      matrix.compose(
        midpoint,
        quaternion,
        new Vector3(icicle.radius, icicle.length, icicle.radius),
      ),
    );
  }
  icicles.count = layout.icicles.length;
  icicles.instanceMatrix.needsUpdate = true;
  group.add(icicles);

  for (let i = 0; i < layout.glows.length; i++) {
    const glow = layout.glows[i];
    const crystal = new Mesh(
      new OctahedronGeometry(0.24, 0),
      new MeshBasicMaterial({ color: glow.color }),
    );
    crystal.name = `ice-cave-glow-${i + 1}`;
    crystal.position.copy(vector(glow.position));
    group.add(crystal);

    const light = new PointLight(glow.color, glow.intensity, glow.distance, 2);
    light.position.copy(crystal.position);
    group.add(light);
  }

  return group;
}

/**
 * Builds everything that is not the track, the marbles or the lights.
 *
 * Returns a group to add to the scene plus a handle on the motes, which are the
 * only part that animates.
 */
export function buildWorld(
  palette: Palette,
  track: Track,
  seed: string,
  options: { billboards?: boolean; grandPrix?:GrandPrixLayout; preset?: string } = {},
): WorldParts {
  if (palette.name === 'selvaoscura') return buildDarkWorld(track, palette, seed, options.billboards ? (reserve) => buildAttributionLayout(track, seed, reserve) : null);
  const group = new Group();
  group.name = 'world';
  const baseTerrain = palette.kind === 'surface'
    ? buildTerrainHeightfield(track, palette.groundRelief, palette.name === 'jungla' || palette.name === 'magma' ? 128 : undefined)
    : null;
  const lavaLake = palette.name === 'magma' && baseTerrain ? buildLavaLake(track,seed,baseTerrain) : null;
  const lavaPonds = lavaLake && baseTerrain ? buildLavaPonds(track,seed,baseTerrain,lavaLake) : [];
  const terrain = lavaLake && baseTerrain ? lavaTerrain(baseTerrain,[lavaLake,...lavaPonds]) : baseTerrain;
  // Authored crossings take priority. Attribution is then selected around
  // those intervals and, in turn, reserves its bounds before props or the cast
  // are placed. That ordering keeps every overlap intentional.
  let setPiece: TunnelSetPieceLayout | null =
    palette.kind !== 'surface'
      ? null
      : palette.name === 'desierto'
        ? buildDesertMineTunnelLayout(track, seed, terrain!.meshHeightAt)
        : palette.name === 'glaciar'
          ? buildGlacierIceCaveLayout(track, seed, terrain!.meshHeightAt)
          : palette.name === 'jungla'
            ? buildJungleRuinLayout(track, seed, terrain!.meshHeightAt)
            : null;
  const mountain = setPiece ? buildTunnelMountainLayout(track, setPiece, terrain!.meshHeightAt) : null;
  if (setPiece) {
    // A tunnel is only rendered as a passage through actual terrain. The
    // broader footprint also reserves scenery and billboards.
    setPiece = mountain ? {...setPiece, propExclusion: mountain.propExclusion} : null;
  }
  const water = palette.name === 'jungla' && terrain
    ? buildWaterFeatureLayout(track, seed, terrain.heightAt,
        setPiece ? [setPiece.spectatorExclusion] : [])
    : null;
  const railway = palette.name === 'desierto' && terrain
    ? buildRailwayLayout(track, terrain.heightAt, setPiece ? [setPiece.spectatorExclusion] : [])
    : null;
  const lakeExclusions = lavaLake ? [lavaLake,...lavaPonds].map(p=>p.propExclusion) : [];
  const magma = palette.name === 'magma' && terrain ? buildMagmaLayout(track, seed, terrain.meshHeightAt, lakeExclusions) : null;
  const volcanoExclusions = [...(magma?.volcanoes.map(v => ({ points: [{ x: v.x, z: v.z }], radius: v.radius })) ?? []),...lakeExclusions];
  const attribution: AttributionLayout = options.billboards
    ? buildAttributionLayout(track, seed, {
        exclusions: [...(setPiece ? [setPiece.spectatorExclusion] : []), ...(water ? [water.arcExclusion] : []), ...(options.grandPrix?.arcExclusions ?? [])],
        propExclusions: [...(setPiece ? [setPiece.propExclusion] : []), ...(water ? [water.propExclusion] : []), ...(railway?.propExclusions ?? []), ...volcanoExclusions, ...(options.grandPrix?.propExclusions ?? [])],
      })
    : { billboards: [], propExclusions: [], spectatorExclusions: [] };
  const characterReservations:PropExclusionZone[]=[...volcanoExclusions,...attribution.propExclusions];
  if (palette.kind !== 'surface') {
    const space = buildSpaceWorld(track, seed, palette);
    group.add(space.group);
    return { group, motes: null, setPiece: null, attribution, water: null, updateSpace: space.update, setPreset: space.setPreset, space };
  }

  // TerrainLayout owns both the world extent and the complete height function.
  // Keeping that contract renderer-free lets Node prove the actual mesh grid
  // remains below every branch of the course before Three.js draws it.
  const surfaceTerrain = terrain!;
  const centre = new Vector3(surfaceTerrain.centre.x, surfaceTerrain.centre.y, surfaceTerrain.centre.z);
  const { reach } = surfaceTerrain;

  // ---- sky dome
  const sky = new Mesh(
    new SphereGeometry(Math.max(reach * 3, 400), 24, 16),
    skyMaterial(palette),
  );
  sky.position.copy(centre);
  // Drawn first and never depth-tested against, so it can never occlude the
  // race no matter how the camera swings.
  sky.renderOrder = -1;
  group.add(sky);

  // GP has its own connected verges, graded terrain and reserved venue kit.
  // Other surface worlds retain their existing lower-terrain clearance contract.
  if(options.grandPrix) return {group,motes:null,setPiece:null,attribution,water:null};

  // ---- terrain
  //
  const groundHeightAt = water ? carvedWaterHeight(surfaceTerrain.heightAt, water, surfaceTerrain.cellSize) : surfaceTerrain.heightAt;

  let setPreset: WorldParts['setPreset'];
  let waterPreset:((preset:string)=>void)|undefined;
  let updateWater: WorldParts['updateWater'];
  let updateForest: WorldParts['updateForest'];
  let updateVolcanoes: WorldParts['updateVolcanoes'];
  if (palette.ground !== null) {
    const { segments, size } = surfaceTerrain;
    const groundGeo = new PlaneGeometry(size, size, segments, segments);
    const position = groundGeo.attributes.position as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      // Plane lies in XY and is rotated -90° about X, so local +Y becomes world
      // -Z and the local Z we write becomes world height.
      const lx = position.getX(i);
      const ly = position.getY(i);
      const wx = centre.x + lx;
      const wz = centre.z - ly;
      position.setZ(i, groundHeightAt(wx, wz) - centre.y);
    }
    groundGeo.computeVertexNormals();

    const lavaFloor = magma ? magmaMaterial() : null;
    const ground = new Mesh(
      groundGeo,
      lavaFloor?.material ?? new MeshStandardMaterial({ color: palette.ground, roughness: 0.95, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'terrain-ground';
    ground.position.set(centre.x, centre.y, centre.z);
    group.add(ground);
    if (magma && lavaFloor) {
      const volcanoes = buildMagmaWorld(magma, options.preset ?? 'estandar', surfaceTerrain.meshHeightAt);
      group.add(volcanoes.group);
      const lake = lavaLake ? buildLavaLakeMesh(lavaLake,surfaceTerrain,lavaPonds,seed,options.preset) : null;
      if(lake)group.add(lake.group);
      setPreset=next=>{volcanoes.setPreset(next);lake?.setPreset(next);};
      updateVolcanoes = time => { lavaFloor.update(time); volcanoes.update(time); lake?.update(time); };
    }

    if (railway) group.add(buildRailwaySupports(railway));

    if (mountain && setPiece) group.add(buildTunnelMountain(mountain, setPiece.kind));

    if (setPiece?.kind === 'desert-mine') group.add(buildDesertMineTunnel(setPiece));
    if (setPiece?.kind === 'glacier-ice-cave') group.add(buildGlacierIceCave(setPiece));
    if (setPiece?.kind === 'jungle-ruin') group.add(buildJunglePassage(setPiece));

    if (water) {
      const renderedWater = buildWaterWorld(water, groundHeightAt,{course:track,preset:options.preset,reserved:[...attribution.propExclusions,...(setPiece?[setPiece.propExclusion]:[])]});
      group.add(renderedWater.group);
      updateWater = renderedWater.update;
      waterPreset = renderedWater.setPreset;
    }

    if (palette.name === 'jungla') {
      const plants = buildJungleLayout(track, seed, groundHeightAt, [
        ...(setPiece ? [setPiece.propExclusion] : []),
        ...(water ? [water.propExclusion] : []),
        ...attribution.propExclusions,
      ], [
        ...(setPiece ? [setPiece.propExclusion] : []),
        ...(water ? [water.bankExclusion] : []),
        ...attribution.propExclusions,
      ]);
      if (mountain) plants.push(...mountainPlants(mountain, seed, plants.length));
      const forest = buildJungleWorld(plants, options.preset ?? 'estandar');
      group.add(forest.group);
      setPreset = preset => {forest.setPreset(preset);waterPreset?.(preset);};
      updateForest = forest.update;
    }

    // ---- scenery
    const propGeo = propGeometry(palette);
    if (propGeo && palette.propCount > 0 && palette.name !== 'jungla') {
      const placements = buildPropLayout(palette, track, seed, groundHeightAt, {
        exclusions: [
          ...(setPiece ? [setPiece.propExclusion] : []),
          ...(water ? [water.propExclusion] : []),
          ...(railway?.propExclusions ?? []),
          ...volcanoExclusions,
          ...attribution.propExclusions,
        ],
      });
      if(palette.name==='magma')for(const p of placements)characterReservations.push({points:[{x:p.x,z:p.z}],radius:p.radius});
      const matrix = new Matrix4();
      const pos = new Vector3();
      const quat = new Quaternion();
      const scale = new Vector3();
      const axis = new Vector3();
      const tiers = palette.props === 'grandstands' ? 3 : 1;
      const localOffset = new Vector3();
      for (let tier = 0; tier < tiers; tier++) {
        const mesh = new InstancedMesh(
          propGeo,
          new MeshStandardMaterial({
            // Instance colours are multiplied by the base material colour.
            // Grand Prix needs white here or its red/white seating collapses
            // into near-black silhouettes after tone mapping.
            color: palette.props === 'grandstands' ? 0xffffff : palette.propColor,
            roughness: 0.9,
            metalness: 0,
          }),
          palette.propCount,
        );
        for (let i = 0; i < placements.length; i++) {
          const placement = placements[i];
          axis.set(placement.axisX, placement.axisY, placement.axisZ);
          quat.setFromAxisAngle(axis, placement.angle);
          if (palette.props === 'grandstands') {
            const tierHeight = placement.scaleY / tiers;
            const groundY = placement.y - placement.scaleY * 0.5;
            pos.set(placement.x, groundY + (tier + 0.5) * tierHeight, placement.z);
            // Recede each higher row in local depth so the silhouette reads as
            // stepped seating from either course direction.
            localOffset
              .set(0, 0, (tier - 1) * placement.scaleZ * 0.18)
              .applyQuaternion(quat);
            pos.add(localOffset);
            scale.set(
              placement.scaleX,
              tierHeight,
              placement.scaleZ * (1 - tier * 0.2),
            );
            mesh.setColorAt(
              i,
              new Color([0x202830, 0xe1262f, 0xe7e7e2][(i + tier) % 3]),
            );
          } else {
            pos.set(placement.x, placement.y, placement.z);
            scale.set(placement.scaleX, placement.scaleY, placement.scaleZ);
          }
          mesh.setMatrixAt(i, matrix.compose(pos, quat, scale));
        }
        mesh.name = `scenery-${palette.props}`;
        // Rejection is allowed to leave fewer instances than the world's budget.
        // Uninitialised matrices must never render at the origin, on the grid.
        mesh.count = placements.length;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        group.add(mesh);
      }
    }
  }

  // ---- atmosphere
  const motes = moteField(palette, seed); if (motes) group.add(motes.points);

  const coverSite: CoverSite = { course: track,
    groundAt: water ? withTerrainHeight(surfaceTerrain, groundHeightAt).meshHeightAt : surfaceTerrain.meshHeightAt,
    exclusions: [...(setPiece ? [setPiece.propExclusion] : []), ...(water ? [water.bankExclusion] : []), ...(railway?.propExclusions ?? []),
      ...volcanoExclusions, ...attribution.propExclusions] };
  return { group, motes, setPiece, attribution, setPreset, coverSite, water, magma, lavaLake, lavaPonds, updateWater, updateForest, updateVolcanoes,
    characterReservations };
}

/**
 * Drifts the motes and keeps them wrapped around the camera.
 *
 * The field is a box that follows the camera and wraps on all three axes, so a
 * few hundred particles look like weather across a 400-metre course. Wrapping
 * on the *drift* axis is what makes it seamless — snow leaving the bottom
 * re-enters at the top.
 */
export function updateMotes(motes: NonNullable<WorldParts['motes']>, time: number, camera: Vector3): void {
  const attr = motes.points.geometry.attributes.position as BufferAttribute;
  const array = attr.array as Float32Array;
  const { drift, span } = motes;
  const twice = span * 2;

  for (let i = 0; i < array.length; i += 3) {
    array[i] = motes.initial[i] + drift.x * time;
    array[i + 1] = motes.initial[i + 1] + drift.y * time;
    array[i + 2] = motes.initial[i + 2] + drift.z * time;

    // Wrap into the box centred on the camera. `((v % t) + t) % t` rather than
    // a conditional, so a large dt (a stalled tab, a slow export frame) cannot
    // leave a particle outside the box.
    for (let axis = 0; axis < 3; axis++) {
      const c = axis === 0 ? camera.x : axis === 1 ? camera.y : camera.z;
      const rel = array[i + axis] - c + span;
      array[i + axis] = c - span + ((rel % twice) + twice) % twice;
    }
  }
  attr.needsUpdate = true;
}
