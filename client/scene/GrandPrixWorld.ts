/** Grounded motorsport venue. Pure layout data owns placement; this module draws it. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, Vector3, CanvasTexture, RepeatWrapping, SRGBColorSpace,
  Color, SphereGeometry,
} from 'three';
import type { Track } from '@shared/track.ts';
import type { Palette } from '@shared/palette.ts';
import { ROAD_HALF_WIDTH, ROAD_THICKNESS, roadPoint, roadRibbonData } from './TrackPresentation.ts';
import { PHYSICS, type RaceSpec } from '@shared/spec.ts';
import { COUNTDOWN, createRaceSim } from '@shared/sim.ts';
import { CrowdGaze } from './WatchingCrowd.ts';
import { stream } from '@shared/rng.ts';
import { GrandPrixKit, GP_COLORS as C, padMatrix, trackMatrix } from './GrandPrixKit.ts';
import { grandPrixGroundHeight, GP_SUPPORT, type GrandPrixLayout, type GPSample, type GPPad } from './GrandPrixLayout.ts';
import { buildGrandPrixCharacters } from './GrandPrixCharacters.ts';

function grain(seed:string,color:number,size=128):CanvasTexture {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(size,size),rng=stream(seed,'cosmetic:gp-grain');
  const c=new Color(color),srgb=c.clone().convertLinearToSRGB();
  for(let i=0;i<size*size;i++) {
    const n=rng.range(.88,1.12);
    pixels.data.set([srgb.r*255*n,srgb.g*255*n,srgb.b*255*n,255],i*4);
  }
  ctx.putImageData(pixels,0,0);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.wrapS=map.wrapT=RepeatWrapping;map.anisotropy=8;
  return map;
}

function ribbon(track: Track, left: number, right: number, lift = 0, rightLift = lift) {
  const data = roadRibbonData(track, left, right, lift, rightLift);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function surface(color: number) {
  return new MeshStandardMaterial({ color, roughness: 0.9, metalness: 0,
    envMapIntensity: 0.2, side: DoubleSide });
}

/** Returned resources belong to RaceScene's deduplicated track teardown. */
export function buildGrandPrixRoad(track: Track, palette: Palette): Group {
  const group = new Group();
  group.name = 'grand-prix-road';
  const w = ROAD_HALF_WIDTH;
  const asphalt = surface(palette.trackColor);
  asphalt.map=grain('APEX-ASPHALT',0xffffff);asphalt.roughness=.92;
  const top = new Mesh(ribbon(track, -w, w), asphalt);
  top.name = 'asphalt';
  top.receiveShadow=true;
  group.add(top);
  group.add(new Mesh(ribbon(track, w, -w, -ROAD_THICKNESS), asphalt));
  group.add(new Mesh(ribbon(track, -w, -w, -ROAD_THICKNESS, 0), asphalt));
  group.add(new Mesh(ribbon(track, w, w, 0, -ROAD_THICKNESS), asphalt));
  const paint = surface(0xe9e7de);
  for (const side of [-1, 1]) {
    const centre = side * (w - 0.065);
    group.add(new Mesh(ribbon(track, centre - 0.022, centre + 0.022, 0.003), paint));
  }
  const matrix = new Matrix4();
  const right = new Vector3();
  const up = new Vector3();
  const forward = new Vector3();
  const position = new Vector3();
  const place = (s: number, lateral: number, lift: number): Matrix4 => {
    const frame = track.table.frameAt(s);
    right.set(frame.side.x, frame.side.y, frame.side.z).normalize();
    up.set(-frame.d.x, -frame.d.y, -frame.d.z).normalize();
    forward.crossVectors(right, up).normalize();
    up.crossVectors(forward, right).normalize();
    const p = roadPoint(frame, track.tubeRadius, lateral, lift);
    position.set(p.x, p.y, p.z);
    return matrix.makeBasis(right, up, forward).setPosition(position);
  };
  const count = Math.max(1, Math.ceil(track.total / .6));
  const step = track.total / count;
  const kerbGeo = new BoxGeometry(0.25, 0.04, step * 0.98);
  for (const [parity, color] of [palette.kerbA, palette.kerbB].entries()) {
    const kerbs = new InstancedMesh(kerbGeo, surface(color), Math.ceil(count / 2) * 2);
    kerbs.name = parity ? 'kerbs-white' : 'kerbs-red';
    let used = 0;
    for (let i = parity; i < count; i += 2) {
      const s=(i+.5)*step;
      const kind=track.landmarks.filter(l=>l.s<=s).slice(-1)[0]?.kind;
      if(kind==='ramp'||kind==='runout') continue;
      for (const side of [-1, 1]) {
        kerbs.setMatrixAt(used++, place((i + 0.5) * step, side * (w + 0.125), 0.02));
      }
    }
    kerbs.count = used;
    kerbs.instanceMatrix.needsUpdate = true;
    group.add(kerbs);
  }
  // Two rows centred on the actual simulation finish.
  const cell = 2 * w / 8;
  const finishGeo = new BoxGeometry(cell, 0.008, cell);
  for (const [parity, color] of [0xe9e7de, 0x202327].entries()) {
    const checks = new InstancedMesh(finishGeo, surface(color), 8);
    checks.name = 'finish-paint';
    let used = 0;
    for (let row = 0; row < 2; row++) {
      for (let column = 0; column < 8; column++) {
        if ((row + column) % 2 !== parity) continue;
        checks.setMatrixAt(used++, place(
          track.finishS + (row - 0.5) * cell, -w + (column + 0.5) * cell, 0.005,
        ));
      }
    }
    checks.instanceMatrix.needsUpdate = true;
    group.add(checks);
  }
  return group;
}

function meshData(positions:number[],indices:number[],colors?:number[]):BufferGeometry {
  const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));g.setIndex(indices);
  if(colors)g.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));g.computeVertexNormals();return g;
}
const matte=(color:number)=>new MeshStandardMaterial({color,roughness:.93,metalness:0,envMapIntensity:.15});
const at=(p:GPSample,lateral:number,lift:number)=>new Vector3(p.centre.x,p.centre.y,p.centre.z)
  .addScaledVector(new Vector3(p.right.x,p.right.y,p.right.z),lateral)
  .addScaledVector(new Vector3(p.up.x,p.up.y,p.up.z),lift);

/** Exact height of the near-ground strip, also used by runoff and its barriers. */
export function vergePoint(layout:GrandPrixLayout,p:GPSample,lateral:number):Vector3 {
  const side=Math.sign(lateral),outerWidth=layout.circuit?7:4;
  const shoulder=at(p,side*2.4,-.065),outer=at(p,side*outerWidth,-.08);
  outer.y=grandPrixGroundHeight(layout.ground,outer.x,outer.z)+.014;
  return shoulder.lerp(outer,Math.max(0,Math.min(1,(Math.abs(lateral)-2.4)/(outerWidth-2.4))));
}

/** Hills out to the horizon. The graded earth used to stop on a visible straight edge. */
function buildFarLand(kit:GrandPrixKit,layout:GrandPrixLayout,material:MeshStandardMaterial):void {
  const g=layout.ground,edge:[number,number][]=[];
  for(let i=0;i<g.columns-1;i++)edge.push([i,0]);
  for(let j=0;j<g.rows-1;j++)edge.push([g.columns-1,j]);
  for(let i=g.columns-1;i>0;i--)edge.push([i,g.rows-1]);
  for(let j=g.rows-1;j>0;j--)edge.push([0,j]);
  const cx=g.minX+(g.columns-1)*g.step/2,cz=g.minZ+(g.rows-1)*g.step/2,rings=[0,.04,.12,.25,.45,.75,1.2,1.9,3];
  const positions:number[]=[],colors:number[]=[],indices:number[]=[],colour=new Color(),count=edge.length;
  const base=edge.reduce((sum,[i,j])=>sum+g.heights[j*g.columns+i],0)/count;
  rings.forEach((ring,k)=>edge.forEach(([i,j],n)=>{
    const ex=g.minX+i*g.step,ez=g.minZ+j*g.step,x=ex+(ex-cx)*ring,z=ez+(ez-cz)*ring,t=Math.min(1,ring/.5);
    const hills=(Math.sin(x*.013+1.3)*Math.cos(z*.011)+.5*Math.sin((x-z)*.021)+.75)*12;
    positions.push(x,g.heights[j*g.columns+i]*(1-t)+(base+hills)*t,z);
    colour.set(C.grass).multiplyScalar(.96+.03*Math.sin(x*.05));colors.push(colour.r,colour.g,colour.b);
    if(k) {const m=(n+1)%count,a=(k-1)*count;indices.push(a+n,a+m,a+count+n,a+m,a+count+m,a+count+n);}
  }));
  const geometry=meshData(positions,indices,colors);
  kit.mesh(geometry,material,'gp-graded-earth-far');
}

function buildGround(kit:GrandPrixKit,layout:GrandPrixLayout):void {
  const g=layout.ground,positions:number[]=[],indices:number[]=[],colors:number[]=[];
  const colour=new Color();
  for(let j=0;j<g.rows;j++)for(let i=0;i<g.columns;i++) {
    const x=g.minX+i*g.step,z=g.minZ+j*g.step;
    positions.push(x,g.heights[j*g.columns+i],z);
    const tone=.96+.025*Math.sin(x*.22)+.024*Math.cos(z*.21);
    colour.set(C.grass).multiplyScalar(tone);colors.push(colour.r,colour.g,colour.b);
    if(i<g.columns-1&&j<g.rows-1) {const a=j*g.columns+i;indices.push(a,a+g.columns,a+1,a+1,a+g.columns,a+g.columns+1);}
  }
  const material=matte(0xffffff);material.vertexColors=true;
  buildFarLand(kit,layout,material);
  kit.mesh(meshData(positions,indices,colors),material,'gp-graded-earth').receiveShadow=true;
  for(const side of [-1,1]) {
    const vertices:number[]=[],faces:number[]=[];
    for(const [i,p] of layout.samples.entries()) {
      const inner=at(p,side*1.3,-.015);
      const shoulder=at(p,side*2.4,-.065);
      const outer=at(p,side*(layout.circuit?7:4),-.08);
      outer.y=grandPrixGroundHeight(g,outer.x,outer.z)+.014;
      for(const v of [inner,shoulder,outer]) vertices.push(v.x,v.y,v.z);
      if(i<layout.samples.length-1) {
        const a=i*3;
        for(let band=0;band<2;band++) {
          // At upper legacy crossings keep a thin supported shoulder, with no
          // earth wall draped through the lower course.
          if(band===1&&(p.bridge||layout.samples[i+1].bridge))continue;
          const q=a+band;faces.push(q,q+3,q+1,q+1,q+3,q+4);
        }
      }
    }
    const m=matte(C.grass);m.side=DoubleSide;
    kit.mesh(meshData(vertices,faces),m,'gp-connected-verge').receiveShadow=true;
  }
}

function buildGarage(kit:GrandPrixKit,pad:GPPad,index:number):void {
  const m=padMatrix(pad),side=pad.side;
  kit.box(m,0,-pad.foundation/2,0,pad.width,pad.foundation,pad.length,C.concrete);
  // Dark recessed opening, two end jambs and the back wall. Face toward pit lane.
  kit.box(m,side*.46,.91,0,2.15,1.82,2.99,0xc4c7bf,true);
  kit.box(m,-side*.63,.79,0,.035,1.47,2.42,C.dark);
  for(const z of [-1.38,1.38])kit.box(m,-side*.62,.83,z,.28,1.66,.2,C.white);
  // A partly raised shutter with broad ribs, a roof lip and the team-colour fascia.
  for(let rib=0;rib<4;rib++)kit.box(m,-side*.66,1.4+rib*.095,0,.06,.055,2.44,C.steel);
  kit.box(m,side*.23,1.89,0,2.94,.16,3.14,C.white,true);
  const teams=[C.red,C.teal,0xe5b943,0x5979b8,0xcc7850];
  kit.box(m,-side*1.21,1.78,0,.13,.33,3.15,teams[index%5]);
  const sign=m.clone().multiply(new Matrix4().makeTranslation(-side*1.285,1.79,0)).multiply(new Matrix4().makeRotationY(-side*Math.PI/2));
  kit.sign(sign,`0${index+1}`,1.1,.26,C.white,teams[index%5]);
  // An upper control-room window band, dark mullions and a sun visor.
  if(index===2) {
    kit.box(m,side*.45,2.26,0,1.74,.62,2.75,C.white,true);
    kit.box(m,-side*.44,2.28,0,.035,.38,2.42,C.glass);
    for(const z of [-.78,0,.78])kit.box(m,-side*.465,2.28,z,.055,.39,.055,C.dark);
    kit.box(m,side*.38,2.63,0,2.1,.1,2.95,C.dark,true);
  }
  // Tool trolley, two tyre stacks and a small hose reel; service area stays empty of racers.
  kit.box(m,-side*.89,.26,.95,.46,.49,.4,teams[index%5],true);
  kit.box(m,-side*.91,.52,.95,.51,.045,.45,C.dark);
  for(const z of [-.87,-.42])for(let tire=0;tire<3;tire++) {
    kit.cylinder(m,-side*.9,.08+tire*.13,z,.18,.12,C.dark);
    kit.cylinder(m,-side*.9,.145+tire*.13,z,.085,.012,C.steel);
  }
}

function buildStand(kit:GrandPrixKit,pad:GPPad,seed:string):void {
  const m=padMatrix(pad),side=pad.side,rng=stream(seed,`cosmetic:gp-crowd:${pad.id}`),mood=stream(seed,`cosmetic:gp-crowd-mood:${pad.id}`);
  // Seats face the track.
  const facing=Math.atan2(-side*pad.right.x,-side*pad.right.z);
  kit.box(m,0,-pad.foundation/2,0,pad.width,pad.foundation,pad.length,C.concrete);
  const tiers=pad.kind==='finish'?3:4;
  for(let row=0;row<tiers;row++) {
    const x=side*(-1.3+row*.73),y=.2+row*.4;
    kit.box(m,x,y/2,0,.71,y,pad.length-.3,C.concrete);
    for(const section of [-1,1]) {
      kit.box(m,x,y+.08,section*(pad.length/4+.14),.59,.1,pad.length/2-.46,row%2?C.white:C.red);
      kit.box(m,x+side*.23,y+.24,section*(pad.length/4+.14),.08,.3,pad.length/2-.46,row%2?C.white:C.red);
    }
    const seats=Math.floor((pad.length-.5)/.56);
    for(let seat=0;seat<seats;seat++) {
      const z=-pad.length/2+.45+seat*.56;
      if(Math.abs(z)<.4||rng.chance(.18))continue;
      const shirt=rng.pick([C.white,C.red,C.teal,0xe0bc6c,0x5576b3,0x444d58]);
      const skin=rng.pick([0xe3b38c,0xa66c48,0x805039]),watcher={foot:new Vector3(x,y,z).applyMatrix4(m),facing,phase:mood.range(0,6.28)};
      kit.part(watcher,'body',()=>kit.box(m,x,y+.31,z,.28,.33,.29,shirt,true));
      kit.part(watcher,'head',()=>kit.sphere(m,x,y+.57,z,.12,skin));
      // Arms stay hidden in the body until there is something to cheer.
      if(mood.chance(.6))kit.part(watcher,'arm',()=>{for(const hand of [-1,1])kit.box(m,x,y+.33,z+hand*.12,.07,.26,.07,skin);});
    }
  }
  const roofY=pad.kind==='finish'?2.65:3.1;
  // Roof posts sit behind the seating. An open front preserves the view from track.
  for(const z of [-pad.length/2+.2,0,pad.length/2-.2]) {
    kit.cylinder(m,side*1.48,roofY/2,z,.055,roofY,C.steel);
    kit.box(m,0,roofY-.08,z,3.44,.1,.1,C.steel);
  }
  kit.box(m,0,roofY,0,3.75,.12,pad.length-.02,C.white,true);
  kit.box(m,-side*1.83,roofY-.11,0,.07,.28,pad.length,C.red);
  // Front guardrail and stair aisle with contrasting nosings.
  kit.box(m,-side*1.58,.52,0,.045,.06,pad.length-.2,C.steel);
  for(let i=0;i<7;i++)kit.box(m,side*(-1.6+i*.48),.06+i*.23,0,.47,.12,.55,C.white);
}

function buildGantry(kit:GrandPrixKit,track:Track,s:number,finish:boolean):{group:Group;lamps:Mesh[]} {
  const m=trackMatrix(track,s),height=5.9;
  for(const x of [-2.18,2.18]) {
    kit.box(m,x,height/2,0,.16,height,.22,C.steel);
    kit.box(m,x,.14,0,.5,.28,.58,C.concrete,true);
  }
  kit.box(m,0,height+.17,0,4.55,.5,.42,C.dark,true);
  kit.box(m,0,height+.44,0,4.6,.075,.46,C.red);
  const face=m.clone().multiply(new Matrix4().makeTranslation(0,height+.19,-.218)).multiply(new Matrix4().makeRotationY(Math.PI));
  kit.sign(face,finish?'APEX  /  GP':'APEX',3.75,.33);
  const group=new Group(),lamps:Mesh[]=[];
  if(!finish) {
    kit.box(m,0,height-.39,0,2.6,.53,.32,C.dark,true);
    const sphere=new SphereGeometry(.14,16,10);
    for(let i=0;i<5;i++) {
      const mat=new MeshStandardMaterial({color:0x331b1e,emissive:0xff1e20,emissiveIntensity:0,roughness:.25});
      const lamp=kit.mesh(sphere,mat,'gp-start-lamp');lamp.applyMatrix4(m.clone().multiply(new Matrix4().makeTranslation((i-2)*.48,height-.39,-.19)));
      lamps.push(lamp);
    }
  } else {
    for(let row=0;row<2;row++)for(let col=0;col<16;col++)kit.box(m,(col-7.5)*.27,height-.2-row*.15,-.23,.27,.15,.018,(row+col)%2?C.dark:C.white);
  }
  return {group,lamps};
}

/** Earthworks and motorsport landmarks own a bounded, independently disposed kit. */
export function buildGrandPrixVenue(track:Track,spec:RaceSpec,layout:GrandPrixLayout) {
  const gaze=new CrowdGaze(),kit=new GrandPrixKit(gaze);kit.group.name='grand-prix-venue';
  buildGround(kit,layout);
  let garage=0;
  for(const pad of layout.pads) {
    if(pad.kind==='garage')buildGarage(kit,pad,garage++);
    else if(pad.kind==='stand'||pad.kind==='finish')buildStand(kit,pad,spec.seed);
    else if(pad.kind==='board') {
      const m=padMatrix(pad);
      kit.box(m,0,-pad.foundation/2,0,pad.width,pad.foundation,pad.length,C.concrete);
      kit.cylinder(m,0,.57,0,.035,1.15,C.steel);
      const face=m.clone().multiply(new Matrix4().makeTranslation(0,1.13,-.08)).multiply(new Matrix4().makeRotationY(Math.PI));
      kit.sign(face,pad.id.slice(-1).padStart(2,'0'),.74,.64,C.white,C.dark);
      kit.box(m,0,1.13,0,.78,.68,.12,C.dark,true);
    } else {
      const m=padMatrix(pad);
      kit.box(m,0,-pad.foundation/2,0,pad.width,pad.foundation,pad.length,C.concrete);
      if(pad.id!=='finish-official') {
        for(const z of [-.75,.75])kit.cylinder(m,pad.side*.75,1.04,z,.04,2.08,C.steel);
        kit.box(m,.25*pad.side,2.08,0,1.8,.1,2.15,C.white,true);
        kit.box(m,pad.side*.85,.53,0,.08,1.06,1.75,C.orange);
      }
    }
  }
  // A continuous sloping service apron and lane, linked to the road frames.
  if(garage) {
    const pos:number[]=[],faces:number[]=[];
    const section=layout.samples.filter(p=>p.s>=layout.pitStart&&p.s<=layout.pitEnd);
    for(const [i,p] of section.entries()) {
      for(const x of [layout.pitSide*1.56,layout.pitSide*7.2]) {const q=at(p,x,-.04);pos.push(q.x,q.y,q.z);}
      if(i<section.length-1) {const a=i*2;faces.push(a,a+2,a+1,a+1,a+2,a+3);}
    }
    const m=matte(0x727a79);m.side=DoubleSide;kit.mesh(meshData(pos,faces),m,'gp-service-apron').receiveShadow=true;
    for(let s=layout.pitStart+.3;s<layout.pitEnd;s+=.6) {
      const base=trackMatrix(track,s);
      kit.box(base,layout.pitSide*1.73,.18,0,.16,.36,.605,C.white);
      kit.box(base,layout.pitSide*1.73,.37,0,.18,.035,.605,C.red);
      if(Math.floor(s*2)%3!==0)kit.box(base,layout.pitSide*3.35,.012,0,.035,.012,.36,C.white);
    }
    // Painted entrance and exit chevrons distinguish the unoccupied service lane.
    for(const s of [4.1,22.8])for(let i=0;i<3;i++) {
      const base=trackMatrix(track,s+i*.45);
      kit.box(base,layout.pitSide*2.65,.008,0,.65,.012,.045,C.white);
    }
  }
  // Grid brackets follow the exact place where this race's own simulator puts each marble.
  const grid=createRaceSim(spec,track);
  for(const marble of grid.marbles) {
    const x=grid.theta(marble.id)*(track.tubeRadius-PHYSICS.marbleRadius-.05),base=trackMatrix(track,marble.s);
    for(const side of [-1,1])kit.box(base,x+side*.37,.01,.15,.033,.012,.39,C.white);
    kit.box(base,x,.01,.34,.76,.012,.032,C.white);
  }
  const start=buildGantry(kit,track,layout.startS,false);
  buildGantry(kit,track,track.finishS,true);
  // Outside-corner gravel and short protective barriers; quiet open straights.
  for(const side of [-1,1]) {
    const positions:number[]=[],indices:number[]=[];
    for(const run of layout.runoff.filter(r=>r.side===side)) {
      const points=layout.samples.filter(p=>p.s>=run.startS&&p.s<=run.endS);
      const offset=positions.length/3;
      points.forEach((p,i)=>{
        const taper=Math.min(1,(p.s-run.startS)/3,(run.endS-p.s)/3);
        for(const x of [side*2.4,side*(2.4+run.width*Math.max(0,taper))]) {
          const q=vergePoint(layout,p,x);positions.push(q.x,q.y+.03,q.z);
        }
        if(i<points.length-1) {const a=offset+i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
      });
      for(let i=5;i<points.length-5;i+=8) {
        const p=points[i],x=side*(2.4+run.width+.45),base=trackMatrix(track,p.s);
        if(layout.pads.some(pad=>Math.abs(pad.s-p.s)<pad.length/2+2))continue;
        const q=at(p,x,0),lift=(vergePoint(layout,p,x).y-q.y)/p.up.y;
        for(let rail=0;rail<2;rail++)kit.box(base,x,lift+.17+rail*.17,0,.12,.12,2.04,C.steel);
        kit.box(base,x,lift+.19,0,.09,.48,.09,C.steel);
      }
    }
    const m=matte(C.gravel);m.side=DoubleSide;
    m.map=grain('APEX-GRAVEL',0xffffff);kit.ownTexture(m.map);
    // World-metre UVs keep gravel grain at one scale across different corners.
    const geo=meshData(positions,indices),uvs:number[]=[];
    for(let i=0;i<positions.length;i+=3)uvs.push(positions[i],positions[i+2]);
    geo.setAttribute('uv',new BufferAttribute(new Float32Array(uvs),2));
    kit.mesh(geo,m,'gp-corner-runoff').receiveShadow=true;
  }
  // Legacy elevated shoulders get visible engineering supports, never a global raised ground plane.
  for(const support of layout.supports) {
    const {top,bottom,deck}=support;
    kit.cylinder(new Matrix4(),top.x,(bottom.y+top.y)/2,top.z,GP_SUPPORT.pierRadius,top.y-bottom.y,C.concrete);
    const direction=new Vector3(deck.x-top.x,0,deck.z-top.z),length=direction.length();
    const axis=new Matrix4().makeBasis(direction.clone().normalize(),new Vector3(0,1,0),direction.clone().normalize().cross(new Vector3(0,1,0)));
    axis.setPosition((top.x+deck.x)/2,top.y-GP_SUPPORT.beamHeight/2,(top.z+deck.z)/2);
    kit.box(axis,0,0,0,length,GP_SUPPORT.beamHeight,GP_SUPPORT.beamWidth,C.concrete);
  }
  const cast=buildGrandPrixCharacters(layout,spec.seed,gaze);
  kit.group.add(cast.group);
  const group=kit.finish();
  return {group,layout,update:(time:number,leaderS:number,hasFinish:boolean,pack:Vector3,party=0)=>{
    const lit=time<COUNTDOWN?Math.min(5,Math.floor(time/(COUNTDOWN/6))):0;
    start.lamps.forEach((lamp,i)=>{const m=lamp.material as MeshStandardMaterial;m.color.set(i<lit?0xff322d:0x241b1b);m.emissiveIntensity=i<lit?1.2:0;});
    cast.update(time,leaderS,hasFinish);gaze.update(time,pack,party);
  },dispose:()=>{cast.dispose();kit.dispose();gaze.dispose();}};
}
