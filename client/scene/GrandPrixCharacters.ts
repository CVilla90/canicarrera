/** Feet-on-pad race personnel; batched rounded bodies, helmets, limbs and timed flag. */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, CylinderGeometry, Vector3, Color, DynamicDrawUsage, CanvasTexture, SRGBColorSpace,
} from 'three';
import { stream } from '@shared/rng.ts';
import type { GrandPrixLayout } from './GrandPrixLayout.ts';
import { GP_COLORS as C, padMatrix, GrandPrixKit } from './GrandPrixKit.ts';
import type { CrowdGaze, Watcher } from './WatchingCrowd.ts';

interface Person {base:Matrix4;watcher:Watcher;role:'crew'|'marshal';phase:number;flag:boolean;s:number}
export function buildGrandPrixCharacters(layout:GrandPrixLayout,seed:string,gaze:CrowdGaze) {
  const group=new Group();group.name='gp-personnel';
  const rng=stream(seed,'cosmetic:gp-personnel');
  const people:Person[]=[];
  const bodies=new GrandPrixKit(gaze);
  for(const pad of layout.pads) {
    if(pad.kind!=='garage'&&pad.kind!=='marshal') continue;
    const base=padMatrix(pad).multiply(new Matrix4().makeTranslation(pad.kind==='garage'?-pad.side*.95:0,.025,0));
    const phase=rng.range(0,6.28),flag=pad.id==='finish-official';
    people.push({base,role:pad.kind==='garage'?'crew':'marshal',phase,
      watcher:{foot:new Vector3().setFromMatrixPosition(base),facing:Math.atan2(pad.forward.x,pad.forward.z),phase},flag,s:pad.s});
  }
  const sphere=new SphereGeometry(1,12,8),limb=new CylinderGeometry(1,1,1,8);
  const material=new MeshStandardMaterial({roughness:.68,metalness:0,color:0xffffff,envMapIntensity:.18});
  // The flag marshal keeps still: the flag and its pole are separate pieces.
  const moving=gaze.watch(material.clone()),sleeve=limb.clone(),part=(p:Person)=>p.flag?'still' as const:'body' as const;
  gaze.seat(sleeve,people.flatMap(p=>[0,1].map(()=>({watcher:p.watcher,part:part(p)}))));
  gaze.seat(sphere,people.map(p=>({watcher:p.watcher,part:p.flag?'still' as const:'head' as const})));
  const arms=new InstancedMesh(sleeve,moving,people.length*2);arms.customDepthMaterial=gaze.depth;
  arms.instanceMatrix.setUsage(DynamicDrawUsage);arms.frustumCulled=false;arms.name='gp-official-arms';
  const helmets=new InstancedMesh(sphere,moving,people.length);helmets.customDepthMaterial=gaze.depth;
  const color=new Color(),local=new Matrix4(),q=new Quaternion(),position=new Vector3(),scale=new Vector3();
  for(const [i,p] of people.entries()) {
    const c=p.role==='crew'?C.teal:C.orange;
    // Footwear, two trouser legs, rounded torso, reflective vest strip and a face.
    bodies.part(p.watcher,part(p),()=>{for(const side of [-1,1]) {
      bodies.box(p.base,side*.12,.055,.055,.16,.11,.25,C.dark,true);
      bodies.add('cylinder',p.base,side*.12,.29,0,.075,.39,.075,C.dark);
    }
    bodies.box(p.base,0,.69,0,.43,.49,.27,c,true);
    bodies.box(p.base,0,.7,.145,.39,.065,.015,C.white);
    bodies.box(p.base,0,.86,.145,.045,.24,.015,C.white);});
    bodies.part(p.watcher,p.flag?'still':'head',()=>{
    bodies.sphere(p.base,0,1.06,0,.185,0xdca77a);
    bodies.box(p.base,0,1.075,.168,.2,.056,.018,C.dark,true);});
    local.compose(position.set(0,1.16,-.012),q.identity(),scale.set(.205,.13,.205));
    helmets.setMatrixAt(i,p.base.clone().multiply(local));helmets.setColorAt(i,color.set(C.white));
    for(let arm=0;arm<2;arm++) arms.setColorAt(i*2+arm,color.set(c));
  }
  group.add(bodies.finish(),arms,helmets);
  const flagPerson=people.find(p=>p.flag);
  const flagGeo=new BufferGeometry();
  const flagPos=new Float32Array(9*5*3),indices:number[]=[];
  for(let y=0;y<=4;y++) for(let x=0;x<=8;x++) {
    const i=y*9+x;
    if(x<8&&y<4) {const a=i;indices.push(a,a+1,a+9,a+1,a+10,a+9);}
  }
  // Each check owns its corners, so the crisp pattern does not interpolate to grey.
  const textureCanvas=document.createElement('canvas');textureCanvas.width=128;textureCanvas.height=64;
  const ctx=textureCanvas.getContext('2d')!;
  for(let y=0;y<4;y++) for(let x=0;x<8;x++) {ctx.fillStyle=(x+y)%2?'#24303b':'#f2f0e6';ctx.fillRect(x*16,y*16,16,16);}
  const uvs=new Float32Array(9*5*2);for(let y=0;y<=4;y++)for(let x=0;x<=8;x++)uvs.set([x/8,1-y/4],(y*9+x)*2);
  flagGeo.setAttribute('position',new BufferAttribute(flagPos,3).setUsage(DynamicDrawUsage));flagGeo.setAttribute('uv',new BufferAttribute(uvs,2));flagGeo.setIndex(indices);
  // Texture creation kept here because the animated flag is owned by this cast.
  const map=new CanvasTexture(textureCanvas);map.colorSpace=SRGBColorSpace;
  const flagMat=new MeshStandardMaterial({map,side:DoubleSide,roughness:.8});
  const flag=new Mesh(flagGeo,flagMat);flag.name='gp-chequered-flag';flag.frustumCulled=false;
  group.add(flag);
  const poleBase=flagPerson?.base.clone()||new Matrix4();
  if(flagPerson) {
    // Kit is already finalized above; use a separately owned pole mesh.
    const pole=new Mesh(limb,material);pole.position.set(.35,1.15,0);pole.scale.set(.025,1.75,.025);pole.applyMatrix4(poleBase);group.add(pole);
  }
  const update=(time:number,leaderS:number,hasFinish:boolean)=>{
    people.forEach((p,i)=>{
      const cheer=p.role==='crew'&&Math.abs(leaderS-p.s)<18;
      for(let a=0;a<2;a++) {
        const side=a?1:-1,angle=side*(cheer?.38+Math.sin(time*2.8+p.phase)*.15:.08+Math.sin(time*1.4+p.phase)*.035);
        q.setFromAxisAngle(new Vector3(0,0,1),angle);
        local.compose(position.set(side*.27,.69,0),q,scale.set(.065,.4,.065));
        arms.setMatrixAt(i*2+a,p.base.clone().multiply(local));
      }
    });arms.instanceMatrix.needsUpdate=true;
    flag.visible=!!flagPerson&&(hasFinish||leaderS>layout.finishS-7);
    if(flagPerson) {
      for(let y=0;y<=4;y++)for(let x=0;x<=8;x++) {
        const u=x/8,v=y/4;
        flagPos.set([.35+u*.9,1.94-v*.46+Math.sin(time*4-u*5)*u*.035,Math.sin(time*5-u*6+v)*u*.11],(y*9+x)*3);
      }
      flagGeo.attributes.position.needsUpdate=true;flagGeo.computeVertexNormals();
      flag.matrix.copy(flagPerson.base);flag.matrixAutoUpdate=false;
    }
  };
  return {group,flagMat,textureCanvas,update,dispose:()=>{arms.dispose();helmets.dispose();bodies.dispose();sphere.dispose();limb.dispose();sleeve.dispose();moving.dispose();material.dispose();flagGeo.dispose();flagMat.map?.dispose();flagMat.dispose();group.clear();}};
}
