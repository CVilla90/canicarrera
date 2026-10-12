/** Desert railway: a continuous racing bed, timber sleepers and steel rails. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide,
  Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping,
  SRGBColorSpace, Vector3,
} from 'three';
import type { Track } from '@shared/track.ts';
import { stream } from '@shared/rng.ts';
import { ROAD_HALF_WIDTH, roadRibbonData } from './TrackPresentation.ts';
import { RAILWAY, type RailwayLayout } from './RailwayLayout.ts';
import { GrandPrixKit } from './GrandPrixKit.ts';
import { GP_SUPPORT } from './GrandPrixLayout.ts';

function ribbon(track: Track, left: number, right: number, lift = 0, rightLift = lift) {
  const data = roadRibbonData(track, left, right, lift, rightLift);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function grain(seed: string, color: number, contrast: number): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!, pixels = context.createImageData(128, 128);
  const rng = stream(seed, 'cosmetic:desert:railway-grain');
  const tone = new Color(color).convertLinearToSRGB();
  for (let i = 0; i < 128 * 128; i++) {
    const n = rng.range(1 - contrast, 1 + contrast);
    pixels.data.set([tone.r * 255 * n, tone.g * 255 * n, tone.b * 255 * n, 255], i * 4);
  }
  context.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping; texture.anisotropy = 4;
  return texture;
}

/** Geometry, materials and maps are owned by RaceScene's track teardown. */
export function buildRailwayRoad(track: Track, seed: string): Group {
  const group = new Group(); group.name = 'desert-railway';
  const bed = new MeshStandardMaterial({ color: 0xb79168, roughness: .98,
    map: grain(seed, 0xffffff, .13), side: DoubleSide, envMapIntensity: .12 });
  const ballast = new MeshStandardMaterial({ color: 0x777166, roughness: 1,
    map: grain(`${seed}:ballast`, 0xffffff, .38), side: DoubleSide, envMapIntensity: .1 });
  const steel = new MeshStandardMaterial({ color: 0x6d777a, roughness: .38,
    metalness: .7, side: DoubleSide, envMapIntensity: .45 });
  const wood = new MeshStandardMaterial({ color: 0x513c2d, roughness: .96, envMapIntensity: .1 });
  const add = (name: string, left: number, right: number, material: MeshStandardMaterial,
    lift = 0, rightLift = lift) => {
    const mesh = new Mesh(ribbon(track, left, right, lift, rightLift), material);
    mesh.name = name; mesh.receiveShadow = true; group.add(mesh);
  };
  add('railway-running-bed', -ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, bed);
  add('railway-deck-bottom', RAILWAY.ballastHalfWidth, -RAILWAY.ballastHalfWidth, ballast, -.3);
  for (const side of [-1, 1]) {
    const inner = side * ROAD_HALF_WIDTH, outer = side * RAILWAY.ballastHalfWidth;
    add('railway-ballast-shoulder', inner, outer, ballast, 0, -.14);
    add('railway-ballast-edge', outer, outer, ballast, -.14, -.3);
    const rail = side * RAILWAY.railOffset;
    add('railway-rail-foot', rail - .085, rail + .085, steel, -.025);
    add('railway-rail-web', rail - .018, rail - .018, steel, -.025, .10);
    add('railway-rail-web', rail + .018, rail + .018, steel, .10, -.025);
    add('railway-rail-head', rail - RAILWAY.railHalfWidth, rail + RAILWAY.railHalfWidth, steel, RAILWAY.railTop);
    add('railway-rail-head-side', rail - RAILWAY.railHalfWidth, rail - RAILWAY.railHalfWidth, steel, .10, RAILWAY.railTop);
    add('railway-rail-head-side', rail + RAILWAY.railHalfWidth, rail + RAILWAY.railHalfWidth, steel, RAILWAY.railTop, .10);
  }
  const count = Math.ceil(track.total / RAILWAY.sleeperSpacing), spacing = track.total / count;
  const sleepers = new InstancedMesh(new BoxGeometry(RAILWAY.sleeperWidth, RAILWAY.sleeperHeight, .24), wood, count);
  sleepers.name = 'railway-timber-sleepers'; sleepers.receiveShadow = true;
  const matrix = new Matrix4(), right = new Vector3(), up = new Vector3(), forward = new Vector3();
  const tone = new Color(), rng = stream(seed, 'cosmetic:desert:railway-sleepers');
  for (let i = 0; i < count; i++) {
    const frame = track.table.frameAt((i + .5) * spacing);
    right.set(frame.side.x, frame.side.y, frame.side.z);
    up.set(-frame.d.x, -frame.d.y, -frame.d.z);
    forward.crossVectors(right, up).normalize(); up.crossVectors(forward, right).normalize();
    matrix.makeBasis(right, up, forward).setPosition(
      frame.p.x + frame.d.x * (track.tubeRadius + .10),
      frame.p.y + frame.d.y * (track.tubeRadius + .10),
      frame.p.z + frame.d.z * (track.tubeRadius + .10));
    sleepers.setMatrixAt(i, matrix);
    sleepers.setColorAt(i, tone.set(0xffffff).multiplyScalar(rng.range(.74, 1.16)));
  }
  sleepers.instanceMatrix.needsUpdate = true;
  if (sleepers.instanceColor) sleepers.instanceColor.needsUpdate = true;
  group.add(sleepers);
  return group;
}

/** Shared kit gives world teardown one deduplicated resource owner. */
export function buildRailwaySupports(layout: RailwayLayout): Group {
  const kit = new GrandPrixKit(); kit.group.name = 'railway-trestles';
  for (const { top, bottom, deck } of layout.supports) {
    kit.cylinder(new Matrix4(), top.x, (top.y + bottom.y) / 2, top.z,
      GP_SUPPORT.pierRadius, top.y - bottom.y, 0x514335);
    const direction = new Vector3(deck.x - top.x, 0, deck.z - top.z), length = direction.length();
    const right = direction.normalize();
    const axis = new Matrix4().makeBasis(right, new Vector3(0, 1, 0), right.clone().cross(new Vector3(0, 1, 0)));
    axis.setPosition((top.x + deck.x) / 2, top.y - GP_SUPPORT.beamHeight / 2, (top.z + deck.z) / 2);
    kit.box(axis, 0, 0, 0, length, GP_SUPPORT.beamHeight, GP_SUPPORT.beamWidth, 0x514335);
  }
  return kit.finish();
}
