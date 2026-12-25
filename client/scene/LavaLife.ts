/** Small, infrequent surface bubbles and embers; every pose uses absolute race time. */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh,
  Matrix4, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { stream } from '@shared/rng.ts';
import { lavaLakePositions, type LavaLake } from './LavaLakeLayout.ts';
import type { TerrainHeightfield } from './TerrainLayout.ts';

export function buildLavaLife(seed:string,basins:readonly LavaLake[],terrain:TerrainHeightfield,preset:string) {
  const group=new Group();group.name='magma-lava-life';
  const sites:{x:number;y:number;z:number;period:number;offset:number;radius:number}[]=[];
  basins.forEach((basin,index)=>{
    const rng=stream(seed,`cosmetic:magma:lava-life:${index}`),positions=lavaLakePositions(basin,terrain);
    for(let site=0;site<(index===0?3:1);site++)for(let attempt=0;attempt<40;attempt++) {
      if(!positions.length)break;
      const k=rng.int(positions.length/9)*9,x=(positions[k]+positions[k+3]+positions[k+6])/3,z=(positions[k+2]+positions[k+5]+positions[k+8])/3;
      if(terrain.meshHeightAt(x,z)>basin.level-.25)continue;
      sites.push({x,y:basin.level+.025,z,period:rng.range(19,33),offset:rng.range(0,19),radius:rng.range(.12,.23)});break;
    }
  });
  const bubbles=new InstancedMesh(new SphereGeometry(1,12,7),new MeshStandardMaterial({color:0xbb4218,
    emissive:0xe65d20,emissiveIntensity:.32,roughness:.45,metalness:.03,envMapIntensity:.2}),sites.length);
  bubbles.name='lava-tiny-bubbles';bubbles.frustumCulled=false;group.add(bubbles);
  const geometry=new BufferGeometry(),count=sites.length*3;
  for(const [name,size] of [['position',3],['aAlpha',1],['aSize',1]] as const)
    geometry.setAttribute(name,new BufferAttribute(new Float32Array(count*size),size).setUsage(DynamicDrawUsage));
  const sparks=new Points(geometry,new ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{uColor:{value:new Color(0xf59346)}},
    vertexShader:`attribute float aAlpha;attribute float aSize;varying float vAlpha;
      void main(){vAlpha=aAlpha;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(aSize*430./max(1.,-p.z),1.,7.);gl_Position=projectionMatrix*p;}`,
    fragmentShader:`uniform vec3 uColor;varying float vAlpha;
      void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(uColor,vAlpha*(1.-r)*(1.-r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sparks.name='lava-sparse-burst-embers';sparks.frustumCulled=false;group.add(sparks);
  group.userData.bubbleTimes=sites.map(s=>(s.period-s.offset)%s.period+.65);
  let tier=preset;
  const matrix=new Matrix4(),position=new Vector3(),scale=new Vector3(),quaternion=new Quaternion();
  const update=(time:number)=>{
    const p=geometry.getAttribute('position') as BufferAttribute,a=geometry.getAttribute('aAlpha') as BufferAttribute,s=geometry.getAttribute('aSize') as BufferAttribute;
    sites.forEach((site,index)=>{
      const age=((time+site.offset)%site.period+site.period)%site.period,enabled=tier!=='ligero'||index%2===0;
      const growing=enabled&&age<1.15,r=growing?site.radius*Math.sin(age/1.15*Math.PI*.7):0;
      position.set(site.x,site.y+r*.15,site.z);scale.set(r,r*.58,r);
      bubbles.setMatrixAt(index,matrix.compose(position,quaternion,scale));
      const burstAge=age-1.15;
      for(let j=0;j<3;j++) {
        const k=index*3+j,angle=index*2.39996+j*Math.PI*2/3;
        const alive=enabled&&burstAge>=0&&burstAge<.65;
        const t=alive?burstAge:0;
        p.setXYZ(k,site.x+Math.cos(angle)*t*.35,site.y+.08+t*(1.25+j*.12)-2.3*t*t,site.z+Math.sin(angle)*t*.35);
        a.setX(k,alive?(1-t/.65)*.55:0);s.setX(k,.035+j*.008);
      }
    });
    bubbles.instanceMatrix.needsUpdate=true;for(const attribute of [p,a,s])attribute.needsUpdate=true;
  };
  update(0);return {group,update,setPreset:(next:string)=>{tier=next;}};
}
