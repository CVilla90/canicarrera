/** All physical edge anchors for decoration. No graph-to-v1 Track adapter. */
import type { TrackGraph } from '@shared/trackGraph.ts';
import { clamp } from '@shared/vec3.ts';
import { buildGraphTerrainHeightfield, withTerrainHeight } from './TerrainLayout.ts';
import { buildWaterFeatureLayout, carvedWaterHeight } from './WaterFeatureLayout.ts';
import { buildJungleLayout } from './JungleLayout.ts';
import { buildMagmaLayout } from './MagmaLayout.ts';
import { buildLavaLake, buildLavaPonds, lavaTerrain } from './LavaLakeLayout.ts';
import { buildPropLayout, type PlanPoint, type SceneryCourse, type PropExclusionZone } from './WorldLayout.ts';
import type { Palette } from '@shared/palette.ts';
import { buildAttributionLayout } from './AttributionLayout.ts';

export function graphSceneryCourse(graph: TrackGraph): SceneryCourse {
  const edges = [...graph.edges.values()], clearancePlan: PlanPoint[] = [];
  for (const edge of edges) {
    const count = Math.max(1, Math.ceil(edge.length / 1.5));
    for (let i = 0; i <= count; i++) {
      const p = edge.table.frameAt(edge.length * i / count).p;
      clearancePlan.push({ x: p.x, z: p.z, ...(i === 0 ? { move: true } : {}) });
    }
  }
  const total = edges.reduce((sum, e) => sum + e.length, 0);
  const exitOffset=edges.slice(0,edges.indexOf(graph.exit)).reduce((sum,e)=>sum+e.length,0);
  return { total, finishS: exitOffset+graph.finishLocalS, clearancePlan,
    table: { frameAt: s => {
      let remaining = clamp(s, 0, total);
      for (const edge of edges) {
        if (remaining <= edge.length) return edge.table.frameAt(remaining);
        remaining -= edge.length;
      }
      return graph.exit.table.frameAt(graph.exit.length);
    } } };
}

export function buildGraphWorldLayout(graph: TrackGraph, palette: Palette, seed: string, billboards=false) {
  const course = graphSceneryCourse(graph), base = buildGraphTerrainHeightfield(graph, palette.groundRelief, palette.name === 'jungla' || palette.name === 'magma' ? 128 : undefined);
  const exitOffset=course.finishS-graph.finishLocalS;
  // A crossing belongs to the common exit. Both separate routes remain fully
  // reserved by the course's physical anchors, with no jump across a junction.
  const water=palette.name==='jungla'?buildWaterFeatureLayout(course,seed,base.heightAt,[{startS:0,endS:exitOffset+24}]):null;
  const lavaLake=palette.name==='magma'?buildLavaLake(course,seed,base):null;
  const lavaPonds=lavaLake?buildLavaPonds(course,seed,base,lavaLake):[];
  const lakeExclusions=lavaLake?[lavaLake,...lavaPonds].map(p=>p.propExclusion):[];
  const terrain=water?withTerrainHeight(base,carvedWaterHeight(base.heightAt,water,base.cellSize)):lavaLake?lavaTerrain(base,[lavaLake,...lavaPonds]):base;
  const volcanoes = palette.name === 'magma' ? buildMagmaLayout(course, seed, terrain.meshHeightAt,lakeExclusions) : null;
  const exclusions:PropExclusionZone[] = volcanoes?.volcanoes.map(v => ({ points: [{ x: v.x, z: v.z }], radius: v.radius })) ?? [];
  if(water)exclusions.push(water.propExclusion);
  exclusions.push(...lakeExclusions);
  const attribution=billboards ? buildAttributionLayout({...course,tubeRadius:graph.spec.halfWidth,
    landmarks:[45,100,exitOffset+50,exitOffset+110,course.finishS-50].map(s=>({s}))},seed,{propExclusions:exclusions}) : {billboards:[],propExclusions:[],spectatorExclusions:[]};
  const reservations=[...exclusions,...attribution.propExclusions];
  const plants = palette.name === 'jungla' ? buildJungleLayout(course, seed, terrain.meshHeightAt, reservations) : [];
  const props = palette.name === 'jungla' ? [] : buildPropLayout(palette, course, seed, terrain.meshHeightAt, { exclusions:reservations });
  return { terrain, course, water, lavaLake, lavaPonds, volcanoes, plants, props, attribution };
}
