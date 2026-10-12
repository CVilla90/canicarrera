/** Space theatre, entirely procedural. Animation is a pure function of sim time. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial,
  SphereGeometry, TorusGeometry, Vector3, CylinderGeometry } from 'three';
import { stream } from '@shared/rng.ts';
import type { SceneryCourse } from './WorldLayout.ts';
import { buildSpaceLayout, type SpaceLayout } from './SpaceLayout.ts';

const VERTEX = `varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
function glowMaterial(kind: 'galaxy' | 'disc' | 'halo', hue: number): ShaderMaterial {
  return new ShaderMaterial({ transparent:true, depthWrite:false, side:DoubleSide, blending:AdditiveBlending, fog:false,
    uniforms:{uTime:{value:0},uColor:{value:new Color().setHSL(hue,.72,.6)}}, vertexShader:VERTEX,
    fragmentShader:`varying vec2 vUV; uniform float uTime; uniform vec3 uColor;
      void main(){vec2 p=(vUV-.5)*2.;float r=length(p);float a=atan(p.y,p.x);
      float glow=${kind==='galaxy' ? 'exp(-r*4.)*.3 + pow(.5+.5*sin(a*3.-r*15.),5.)*exp(-r*3.)*.65' : kind==='disc' ? 'exp(-pow((r-.63)*7.,2.))*(.65+.35*sin(a*12.-uTime*1.1+r*22.))' : 'exp(-r*r*6.)'};
      glow*=1.-smoothstep(.85,1.,r);gl_FragColor=vec4(uColor*glow*1.7,glow*.75);}` });
}

function planetMaterial(hue: number): MeshStandardMaterial {
  const material=new MeshStandardMaterial({color:new Color().setHSL(hue,.5,.47),roughness:.91});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vPlanet;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPlanet=normalize(position);');
    shader.fragmentShader='varying vec3 vPlanet;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float band=sin(vPlanet.y*32.+sin(vPlanet.x*9.)*2.+sin(vPlanet.z*13.));
      float cloud=sin(vPlanet.x*23.+vPlanet.z*19.)*sin(vPlanet.y*17.-vPlanet.z*13.);
      diffuseColor.rgb *= .7+.25*band;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.81,.86),smoothstep(.4,.8,cloud)*.46);
    `);
  }; material.customProgramCacheKey=()=> 'space-planet-bands-v1'; return material;
}

export function buildSpaceWorld(course: SceneryCourse, seed: string, preset='estandar'): {
  group:Group; layout:SpaceLayout; update:(time:number,camera:Vector3)=>void; setPreset:(value:string)=>void;
} {
  const group=new Group(); group.name='space-world'; const layout=buildSpaceLayout(course,seed);
  const rng=stream(seed,'cosmetic/space-theatre-v1'), animated: {group:Group; phase:number; speed:number}[]=[], billboards:Mesh[]=[], shaders:ShaderMaterial[]=[];
  const sphere=new SphereGeometry(1,28,18);
  for (const body of layout.bodies) {
    const system=new Group();system.name=`space-${body.kind}`;system.position.set(body.x,body.y,body.z);group.add(system);
    const orb=new Mesh(sphere,body.kind==='black-hole'?new MeshBasicMaterial({color:0x010104}):body.kind==='neutron'
      ?new MeshBasicMaterial({color:0xbceaff}):planetMaterial(body.hue)); orb.scale.setScalar(body.radius);system.add(orb);
    if(body.kind==='planet'||body.kind==='ringed') {
      animated.push({group:system,phase:body.phase,speed:.017});
      if(body.kind==='ringed') {
        const rings=new Mesh(new TorusGeometry(body.radius*1.65,body.radius*.13,3,70),new MeshBasicMaterial({color:new Color().setHSL(body.hue+.13,.4,.6),transparent:true,opacity:.6,side:DoubleSide}));
        rings.rotation.x=1.1;rings.rotation.y=.3;system.add(rings);
      }
    }
    if(body.kind==='black-hole') {
      const mat=glowMaterial('disc',.08);shaders.push(mat);
      const disc=new Mesh(new PlaneGeometry(body.radius*6,body.radius*6),mat);disc.rotation.x=-.75;system.add(disc);
      const ring=new Mesh(new TorusGeometry(body.radius*1.08,.2,5,80),new MeshBasicMaterial({color:0xffc670}));ring.rotation.copy(disc.rotation);system.add(ring);
      const star=new Mesh(sphere,new MeshBasicMaterial({color:0xffad4a}));star.position.set(43,8,0);star.scale.setScalar(7);system.add(star);
      const tailGeo=new BufferGeometry(),tail=new Float32Array(120*6);tailGeo.setAttribute('position',new BufferAttribute(tail,3));
      const feed=new LineSegments(tailGeo,new LineBasicMaterial({color:0xff9c40,transparent:true,opacity:.65,blending:AdditiveBlending,depthWrite:false}));feed.name='star-accretion-stream';system.add(feed);
      feed.userData.update=(time:number)=>{
        for(let i=0;i<120;i++)for(let j=0;j<2;j++){
          const u=(i/120+time*.035+j*.004)%1, r=43*(1-u)+body.radius*1.05*u, angle=u*u*4.8;
          const k=i*6+j*3;tail[k]=r*Math.cos(angle);tail[k+1]=8*(1-u)+Math.sin(angle)*1.5;tail[k+2]=r*Math.sin(angle)*.7;
        } tailGeo.attributes.position.needsUpdate=true;
      };feed.frustumCulled=false;
    }
    if(body.kind==='neutron') {
      const jetMat=new MeshBasicMaterial({color:0x69beff,transparent:true,opacity:.22,blending:AdditiveBlending,depthWrite:false});
      for(const side of [-1,1]) { const jet=new Mesh(new CylinderGeometry(.3,5,45,9,1,true),jetMat);jet.position.y=side*26;jet.rotation.z=side<0?Math.PI:0;system.add(jet); }
      animated.push({group:system,phase:body.phase,speed:.7});
    }
  }
  // Distant galaxies are placed beyond the course extent, with no near-plane
  // particles or opaque backdrop over the racers. Billboards face the viewer.
  const mid=course.table.frameAt(course.total*.5).p;
  const galaxies=new Group();galaxies.name='distant-galaxies';group.add(galaxies);
  for(let i=0;i<9;i++) {
    const angle=rng.range(0,Math.PI*2),reach=course.total+450;
    const material=glowMaterial('galaxy',rng.range(.55,.85));shaders.push(material);
    const galaxy=new Mesh(new PlaneGeometry(rng.range(130,250),rng.range(80,150)),material);
    galaxy.position.set(mid.x+Math.cos(angle)*reach,mid.y+rng.range(50,450),mid.z+Math.sin(angle)*reach);
    galaxies.add(galaxy);billboards.push(galaxy);
  }
  // Several comets use one line draw; each tail has a bright head and long wake.
  const cometGeo=new BufferGeometry(),cometPos=new Float32Array(8*6),cometColors=new Float32Array(8*6);
  for(let i=0;i<8;i++)cometColors.set([.7,.9,1,.05,.08,.2],i*6);
  cometGeo.setAttribute('position',new BufferAttribute(cometPos,3));cometGeo.setAttribute('color',new BufferAttribute(cometColors,3));
  const comets=new LineSegments(cometGeo,new LineBasicMaterial({vertexColors:true,transparent:true,opacity:.8,blending:AdditiveBlending,depthWrite:false}));comets.name='comets';comets.frustumCulled=false;group.add(comets);
  const cometPhases=Array.from({length:8},()=>rng.range(0,800));

  // Small inhabited outposts sit outside the tube; shared meshes limit draw cost.
  const visitors=new Group();visitors.name='ships-astronauts-aliens';group.add(visitors);
  const suit=new MeshStandardMaterial({color:0xd5deeb,roughness:.65}),visor=new MeshStandardMaterial({color:0x172636,metalness:.4,roughness:.24}),alienMat=new MeshStandardMaterial({color:0x7dad74,roughness:.9});
  for(let i=0;i<4;i++) {
    const f=course.table.frameAt(course.finishS*(.16+i*.21)),outpost=new Group();outpost.position.set(f.p.x+f.side.x*18,f.p.y+10,f.p.z+f.side.z*18);
    let clear=true;
    for(let s=0;s<=course.total;s+=3) { const p=course.table.frameAt(s).p;if(Math.hypot(p.x-outpost.position.x,p.y-outpost.position.y,p.z-outpost.position.z)<11){clear=false;break;} }
    if(!clear)continue;visitors.add(outpost);
    const ship=new Mesh(sphere,new MeshStandardMaterial({color:0x627994,metalness:.45,roughness:.35}));ship.scale.set(3,.65,1.8);outpost.add(ship);
    const dome=new Mesh(sphere,visor);dome.position.y=.6;dome.scale.set(1.3,.8,1);outpost.add(dome);
    const humanoid=new Group();humanoid.position.set(4,1,0);outpost.add(humanoid);
    const head=new Mesh(sphere,i%2?alienMat:suit);head.scale.set(.38,.46,.35);head.position.y=1;humanoid.add(head);
    const torso=new Mesh(new CylinderGeometry(.23,.3,.7,8),i%2?alienMat:suit);torso.position.y=.35;humanoid.add(torso);
    if(i%2===0) { const helmet=new Mesh(sphere,visor);helmet.scale.set(.24,.21,.13);helmet.position.set(0,1,.3);humanoid.add(helmet); }
    for(const side of [-1,1]) { const leg=new Mesh(new CylinderGeometry(.09,.09,.5,6),suit);leg.position.set(side*.16,-.2,0);humanoid.add(leg);
      const arm=new Mesh(new CylinderGeometry(.08,.08,.6,6),i%2?alienMat:suit);arm.position.set(side*.4,.5,0);arm.rotation.z=side*.7;humanoid.add(arm); }
    animated.push({group:outpost,phase:i,speed:.025});
  }

  const setPreset=(value:string)=>{galaxies.children.forEach((m,i)=>m.visible=i<(value==='ligero'?4:9));visitors.visible=value!=='ligero';};
  const update=(time:number,camera:Vector3)=>{
    for(const item of animated) {item.group.rotation.y=item.phase+time*item.speed;}
    for(const material of shaders)material.uniforms.uTime.value=time;
    billboards.forEach(mesh=>mesh.lookAt(camera));
    group.traverse(object=>{if(typeof object.userData.update==='function')object.userData.update(time);});
    for(let i=0;i<8;i++) {const phase=(time*6+cometPhases[i])%800-400,k=i*6;
      cometPos.set([mid.x+phase,mid.y+110+i*35,mid.z+180+i*22,mid.x+phase-35,mid.y+113+i*35,mid.z+181+i*22],k);}
    cometGeo.attributes.position.needsUpdate=true;
  };
  setPreset(preset);return {group,layout,update,setPreset};
}
