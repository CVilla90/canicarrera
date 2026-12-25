/** Tests the rendered triangle surface, independently of its analytic frames. */
import { Triangle, Vector3 } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { PHYSICS, LEGACY_ARCHETYPE_NAMES } from '../shared/spec.ts';
import { Vec3 } from '../shared/vec3.ts';
import { marblePresentationPosition, roadContactPosition, roadRibbonData, ROAD_HALF_WIDTH, ROAD_CONTACT_GAP, writeRoadShadow, ROAD_SHADOW_VERTICES } from '../client/scene/TrackPresentation.ts';
import { marblePattern, patternValue } from '../client/scene/MarbleAppearance.ts';
import { RIVALS, rivalFor } from '../client/scene/RivalRoster.ts';
import { EMBLEM_PATHS } from '../client/scene/RivalEmblem.ts';

export function testApexPresentation(check:(name:string,condition:boolean,detail?:string)=>void) {
  console.log('\nAPEX rendered contact and marble patterns');
  const specs=[
    ...['APEXGP04','APEXGP09','APEXGP12'].map(seed=>generateSpec(seed,{palette:'grandprix',archetype:'circuito',generator:4})),
    ...LEGACY_ARCHETYPE_NAMES.map(archetype=>
      generateSpec('ANALYSISF1',{palette:'grandprix',archetype,generator:3})),
  ];
  let minGap=Infinity,maxGap=-Infinity,contacts=0,winding=true,spacing=true,shadows=true;
  let shadowFootprints=true,shadowUvs=true,shadowTriangles=0;
  const shadowPositions=new Float32Array(ROAD_SHADOW_VERTICES*3),shadowUV=new Float32Array(ROAD_SHADOW_VERTICES*2);
  const centre=new Vector3(),closest=new Vector3(),normal=new Vector3();
  for(const spec of specs) {
    let localMin=Infinity,localMax=-Infinity,minNormal=1;
    const track=buildTrack(spec.track),road=roadRibbonData(track,-ROAD_HALF_WIDTH,ROAD_HALF_WIDTH);
    const triangles:Triangle[]=[];
    for(let k=0;k<road.indices.length;k+=3) {
      const vertex=(n:number)=>new Vector3().fromArray(road.positions,road.indices[k+n]*3);
      const triangle=new Triangle(vertex(0),vertex(1),vertex(2));triangles.push(triangle);
      const frame=track.table.frameAt((Math.floor(k/6)+.5)*track.total/road.steps);
      const alignment=triangle.getNormal(normal).dot(new Vector3(-frame.d.x,-frame.d.y,-frame.d.z));
      minNormal=Math.min(minNormal,alignment);
      winding&&=triangle.getArea()>0&&alignment>0;
    }
    const extreme=Math.max(...spec.marbles.map(m=>Math.abs(m.lane*.55)+m.swayAmp));
    // Deliberately sample inside both halves of each quad, never just its vertices.
    for(let segment=0;segment<road.steps;segment++) for(const fraction of [.27,.73]) {
      const frame=track.table.frameAt((segment+fraction)*track.total/road.steps);
      for(const theta of [-extreme,-extreme/2,0,extreme/2,extreme]) {
        const p=roadContactPosition(track,(segment+fraction)*track.total/road.steps,
          theta*(track.tubeRadius-PHYSICS.marbleRadius-.05),PHYSICS.marbleRadius+ROAD_CONTACT_GAP);centre.set(p.x,p.y,p.z);
        const correction=p.clone().sub(marblePresentationPosition('road',frame,track.tubeRadius,theta));
        spacing&&=Math.abs(correction.dot(frame.side))<1e-10&&Math.abs(correction.dot(frame.t))<1e-10;
        let distance=Infinity;
        for(let t=Math.max(0,segment*2-2);t<Math.min(triangles.length,segment*2+4);t++) {
          triangles[t].closestPointToPoint(centre,closest);distance=Math.min(distance,centre.distanceTo(closest));
        }
        const gap=distance-PHYSICS.marbleRadius;
        localMin=Math.min(localMin,gap);localMax=Math.max(localMax,gap);
        minGap=Math.min(minGap,gap);maxGap=Math.max(maxGap,gap);contacts++;
        if(segment%8===0) {
          const shadowNormal=new Vec3();
          const shadow=roadContactPosition(track,(segment+fraction)*track.total/road.steps,
            theta*(track.tubeRadius-PHYSICS.marbleRadius-.05),.009,undefined,shadowNormal);
          centre.set(shadow.x,shadow.y,shadow.z);let shadowDistance=Infinity;
          for(let t=Math.max(0,segment*2-2);t<Math.min(triangles.length,segment*2+4);t++) {
            triangles[t].closestPointToPoint(centre,closest);shadowDistance=Math.min(shadowDistance,centre.distanceTo(closest));
          }
          shadows&&=Math.abs(shadowDistance-.009)<.00001&&Math.abs(shadowNormal.length()-1)<1e-10&&shadowNormal.dot(frame.d)<0;
          writeRoadShadow(track,(segment+fraction)*track.total/road.steps,theta*(track.tubeRadius-PHYSICS.marbleRadius-.05),shadowPositions,shadowUV);
          shadowUvs&&=shadowUV.every(Number.isFinite);
          for(let vertex=0;vertex<ROAD_SHADOW_VERTICES;vertex+=3) {
            const triangle=new Triangle(...[0,1,2].map(i=>new Vector3().fromArray(shadowPositions,(vertex+i)*3)) as [Vector3,Vector3,Vector3]);
            const source=triangles.slice(Math.max(0,segment*2-16),segment*2+18).find(t=>t.a.equals(triangle.a)&&t.b.equals(triangle.b)&&t.c.equals(triangle.c));
            // Equal vertices and winding prove the entire triangle, including
            // every alpha-visible texel, lies on its source road face.
            shadowFootprints&&=!!source&&triangle.getArea()>0;shadowTriangles++;
          }
        }
      }
    }
    console.log(`       ${spec.seed}/${spec.archetype}: gap ${(localMin*1000).toFixed(3)}–${(localMax*1000).toFixed(3)} mm; min normal ${minNormal.toFixed(5)}`);
  }
  check('indexed asphalt triangles face up without degenerate or folded faces',winding);
  check('marbles maintain 5 mm clearance over actual Circuit and legacy asphalt triangles',
    Math.abs(minGap-ROAD_CONTACT_GAP)<.00001&&Math.abs(maxGap-ROAD_CONTACT_GAP)<.00001,`gap ${minGap.toFixed(6)}–${maxGap.toFixed(6)} m`);
  check('triangle contact correction preserves lateral and longitudinal marble spacing',spacing);
  check('road-contact point solver supports small surface offsets with finite upward normals',shadows);
  check('entire contact-shadow footprint follows indexed asphalt faces with finite projected UVs',shadowFootprints&&shadowUvs,`${shadowTriangles} source-matched triangles`);
  console.log(`       ${contacts} contacts on ${specs.length} roads; gap ${(minGap*1000).toFixed(3)}–${(maxGap*1000).toFixed(3)} mm`);

  let seams=true,poles=true,bounded=true,coverage=true,deterministic=true;
  let minCoverage=1,maxCoverage=0;
  for(const seed of ['APEXGP04','APEXGP09','APEXGP12']) for(let id=0;id<8;id++) {
    const p=marblePattern(seed,id);
    deterministic&&=JSON.stringify(p)===JSON.stringify(marblePattern(seed,id));
    for(let row=0;row<=64;row++) {
      const theta=row/64*Math.PI,y=Math.cos(theta),r=Math.sin(theta),epsilon=1e-7;
      const a=patternValue(p,-Math.cos(epsilon)*r,y,Math.sin(epsilon)*r);
      const b=patternValue(p,-Math.cos(-epsilon)*r,y,Math.sin(-epsilon)*r);
      seams&&=Math.abs(a-b)<.00001;
    }
    for(const sign of [-1,1]) for(let column=0;column<64;column++) {
      const angle=column/64*Math.PI*2,epsilon=1e-7;
      poles&&=Math.abs(patternValue(p,epsilon*Math.cos(angle),sign*Math.sqrt(1-epsilon**2),epsilon*Math.sin(angle))-
        patternValue(p,0,sign,0))<.00001;
    }
    let marked=0;
    // Equal-area spherical samples prevent pole texels dominating the coverage.
    for(let i=0;i<2048;i++) {
      const y=1-2*(i+.5)/2048,angle=i*Math.PI*(3-Math.sqrt(5)),r=Math.sqrt(1-y*y);
      const value=patternValue(p,r*Math.cos(angle),y,r*Math.sin(angle));
      bounded&&=Number.isFinite(value)&&value>=0&&value<=1;marked+=Number(value>.5);
    }
    const ratio=marked/2048;minCoverage=Math.min(minCoverage,ratio);maxCoverage=Math.max(maxCoverage,ratio);
    coverage&&=ratio>.08&&ratio<.5;
  }
  check('all three marble pattern families are deterministic and bounded',deterministic&&bounded);
  check('marble patterns remain continuous across the longitude seam and both poles',seams&&poles);
  check('every showcase marble retains dominant hue and a visible marking area',coverage);
  console.log(`       24 patterns; marked surface ${(minCoverage*100).toFixed(1)}–${(maxCoverage*100).toFixed(1)}%`);

  const names=['Blaze','Frost','Clover','Shadow','Bolt','Violet','Ember','Surge','Pinkie','Pearl','Aurum','Nova'];
  check('the reference cast includes all twelve named rivals and complete emblem artwork',
    names.every(name=>RIVALS.some(r=>r.name===name))&&RIVALS.length===12&&RIVALS.every(r=>Boolean(EMBLEM_PATHS[r.emblem])));
  const reached=new Set<string>();let unique=true,stable=true,untouched=true;
  for(let i=0;i<30;i++) {
    const spec=generateSpec(`RIVAL${i}`),before=JSON.stringify(spec);
    const cast=spec.marbles.map(m=>rivalFor(spec.seed,m.id));
    cast.forEach(r=>reached.add(r.name));
    unique&&=new Set(cast.map(r=>r.name)).size===spec.marbles.length;
    stable&&=cast.every((r,row)=>r===rivalFor(spec.seed,spec.marbles[row].id));
    untouched&&=before===JSON.stringify(spec);
  }
  check('each race gets eight distinct repeatable rivals and every character can appear',unique&&stable&&reached.size===12);
  check('rival presentation leaves the expanded physics spec unchanged',untouched);
}
