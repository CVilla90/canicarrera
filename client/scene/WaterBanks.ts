/** Two stable instanced draws: rounded berm stones and low leafy river banks. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { WaterBank } from './WaterBankLayout.ts';
export function buildWaterBanks(layout:readonly WaterBank[],preset:string) {
  const group=new Group();group.name='water-shore-dressing';const matrix=new Matrix4(),q=new Quaternion(),position=new Vector3(),scale=new Vector3();
  const stones=new InstancedMesh(new IcosahedronGeometry(1,1),new MeshStandardMaterial({color:0x6f7253,roughness:1}),layout.length);
  stones.name='grounded-bank-stones';group.add(stones);
  const vertices:number[]=[],indices:number[]=[];
  for(let i=0;i<7;i++) {
    const angle=i*Math.PI*2/7,height=.75+(i%3)*.16,dx=Math.cos(angle),dz=Math.sin(angle),n=vertices.length/3;
    vertices.push(0,0,0,dx*.48-dz*.13,height*.7,dz*.48+dx*.13,dx*.78,height,dz*.78,dx*.48+dz*.13,height*.7,dz*.48-dx*.13);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const leafGeo=new BufferGeometry();leafGeo.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3));leafGeo.setIndex(indices);leafGeo.computeVertexNormals();
  const time={value:0},leafMat=new MeshStandardMaterial({color:0x578b3f,roughness:1,side:DoubleSide});
  leafMat.onBeforeCompile=shader=>{shader.uniforms.uBankTime=time;shader.vertexShader='uniform float uBankTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    transformed.x+=sin(uBankTime*1.2+instanceMatrix[3].x*.3)*position.y*.07;
    transformed.z+=cos(uBankTime*.9+instanceMatrix[3].z*.3)*position.y*.05;`);};
  leafMat.customProgramCacheKey=()=> 'jungle-bank-wind-v1';
  const leaves=new InstancedMesh(leafGeo,leafMat,layout.length);leaves.name='river-bank-leaves';group.add(leaves);
  // A common immutable ordering gives every tier a prefix with the same poses.
  const ordered=layout.slice().sort((a,b)=>(a.id%3)-(b.id%3)||a.id-b.id);
  ordered.forEach((bank,i)=>{
    q.setFromAxisAngle(new Vector3(0,1,0),bank.rotation);position.set(bank.x,bank.y+bank.height*.5,bank.z);scale.set(bank.radius,bank.height*.5,bank.radius);
    stones.setMatrixAt(i,matrix.compose(position,q,scale));stones.setColorAt(i,new Color().setHSL(.12+(i%3)*.015,.2,.42));
    position.set(bank.x,bank.y+bank.height*.9,bank.z);scale.setScalar(bank.plantScale);leaves.setMatrixAt(i,matrix.compose(position,q,scale));
  });stones.instanceMatrix.needsUpdate=true;leaves.instanceMatrix.needsUpdate=true;
  if(layout.length){stones.computeBoundingSphere();leaves.computeBoundingSphere();}
  const setPreset=(id:string)=>{stones.count=Math.ceil(layout.length*(id==='ligero'?.7:1));leaves.count=Math.ceil(layout.length*(id==='ligero'?.5:id==='estandar'?.85:1));};
  setPreset(preset);return {group,setPreset,update:(t:number)=>{time.value=t;}};
}
