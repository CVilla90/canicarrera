/** Small instanced construction kit. One owner for every geometry/material/texture. */
import {
  BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace,
  Vector3, type BufferGeometry, type Material, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { GPPoint, GPPad } from './GrandPrixLayout.ts';
import type { Track } from '@shared/track.ts';
import { surfaceFrame } from './TrackPresentation.ts';
import type { CrowdGaze, Watcher, WatcherPart } from './WatchingCrowd.ts';

export const GP_COLORS = {
  asphalt:0x34383d, white:0xe9e7de, red:0xd6333c, grass:0x63784a,
  gravel:0xb6ad91, concrete:0xa7aaa5, steel:0x606b73, dark:0x252f38,
  orange:0xe87525, glass:0x638b9a, teal:0x258e91,
};
const v=(p:GPPoint)=>new Vector3(p.x,p.y,p.z);
export function trackMatrix(track:Track,s:number,lateral=0,lift=0):Matrix4 {
  const f=surfaceFrame(track,s),position=v(f.centre).addScaledVector(v(f.right),lateral).addScaledVector(v(f.up),lift);
  return new Matrix4().makeBasis(v(f.right),v(f.up),v(f.forward)).setPosition(position);
}
export function padMatrix(pad:GPPad):Matrix4 {
  return new Matrix4().makeBasis(v(pad.right),new Vector3(0,1,0),v(pad.forward)).setPosition(v(pad.centre));
}
type Shape='box'|'bevel'|'cylinder'|'sphere';
interface Instance {matrix:Matrix4;color:number;watcher?:Watcher;part?:WatcherPart}

export class GrandPrixKit {
  readonly group=new Group();
  private readonly geometries=new Set<BufferGeometry>();
  private readonly materials=new Set<Material>();
  private readonly textures=new Set<Texture>();
  private readonly buckets=new Map<string,Instance[]>();
  private person:{watcher:Watcher;part:WatcherPart}|null=null;
  /** Without a gaze nobody in this kit moves. */
  constructor(private readonly gaze:CrowdGaze|null=null) {}
  /** Everything added inside `build` belongs to this person and follows the race with them. */
  part(watcher:Watcher,part:WatcherPart,build:()=>void):void {this.person=this.gaze?{watcher,part}:null;build();this.person=null;}
  private readonly local=new Matrix4();
  private readonly q=new Quaternion();
  private readonly p=new Vector3();
  private readonly size=new Vector3();

  add(shape:Shape,base:Matrix4,x:number,y:number,z:number,w:number,h:number,d:number,color:number,rotateZ=0):void {
    const bucket=this.person?`${shape}:people`:shape,array=this.buckets.get(bucket)||[];
    this.q.setFromAxisAngle(new Vector3(0,0,1),rotateZ);
    this.local.compose(this.p.set(x,y,z),this.q,this.size.set(w,h,d));
    array.push({matrix:base.clone().multiply(this.local),color,...this.person});this.buckets.set(bucket,array);
  }
  box(base:Matrix4,x:number,y:number,z:number,w:number,h:number,d:number,color:number,bevel=false):void {
    this.add(bevel?'bevel':'box',base,x,y,z,w,h,d,color);
  }
  cylinder(base:Matrix4,x:number,y:number,z:number,r:number,h:number,color:number):void {
    this.add('cylinder',base,x,y,z,r,h,r,color);
  }
  sphere(base:Matrix4,x:number,y:number,z:number,r:number,color:number):void {
    this.add('sphere',base,x,y,z,r,r,r,color);
  }
  mesh(geometry:BufferGeometry,material:Material,name:string):Mesh {
    const mesh=new Mesh(geometry,material);mesh.name=name;
    this.geometries.add(geometry);this.materials.add(material);this.group.add(mesh);return mesh;
  }
  ownTexture(texture:Texture):void {this.textures.add(texture);}

  /** Repeated architectural labels, drawn once and shared by aspect/text/color. */
  private readonly signs=new Map<string,{geometry:PlaneGeometry;material:MeshStandardMaterial}>();
  sign(base:Matrix4,text:string,width:number,height:number,color=GP_COLORS.white,background=GP_COLORS.dark):void {
    const key=[text,width,height,color,background].join(':');
    let asset=this.signs.get(key);
    if(!asset) {
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=Math.max(64,Math.round(512*height/width));
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle=`#${background.toString(16).padStart(6,'0')}`;ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle=`#${color.toString(16).padStart(6,'0')}`;
      ctx.font=`italic 900 ${Math.round(canvas.height*.66)}px Arial, sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(text,canvas.width/2,canvas.height*.54,canvas.width*.9);
      const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;this.ownTexture(map);
      asset={geometry:new PlaneGeometry(width,height),material:new MeshStandardMaterial({map,roughness:.8,metalness:0})};
      this.signs.set(key,asset);
    }
    const mesh=this.mesh(asset.geometry,asset.material,`venue-sign-${text}`);
    mesh.applyMatrix4(base);
  }
  finish():Group {
    const shapes:Record<Shape,()=>BufferGeometry>={
      box:()=>new BoxGeometry(1,1,1),
      bevel:()=>new RoundedBoxGeometry(1,1,1,1,.06),
      cylinder:()=>new CylinderGeometry(1,1,1,10),
      sphere:()=>new SphereGeometry(1,12,8),
    };
    const material=new MeshStandardMaterial({color:0xffffff,roughness:.76,metalness:.04,envMapIntensity:.22});
    this.materials.add(material);
    const color=new Color(),alive=this.gaze?.watch(material.clone());if(alive)this.materials.add(alive);
    for(const [bucket,instances] of this.buckets) {
      const people=bucket.endsWith(':people'),geometry=shapes[bucket.split(':')[0] as Shape]();this.geometries.add(geometry);
      const mesh=new InstancedMesh(geometry,people?alive!:material,instances.length);mesh.name=`gp-${bucket.replace(':','-')}-instances`;
      if(people) {this.gaze!.seat(geometry,instances.map(i=>({watcher:i.watcher!,part:i.part!})));mesh.customDepthMaterial=this.gaze!.depth;}
      mesh.castShadow=true;mesh.receiveShadow=true;
      instances.forEach((instance,i)=>{mesh.setMatrixAt(i,instance.matrix);mesh.setColorAt(i,color.set(instance.color));});
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();this.group.add(mesh);
    }
    this.buckets.clear();return this.group;
  }
  dispose():void {
    // Instance matrix/color buffers belong to the mesh, not its geometry.
    this.group.traverse(object=>{if(object instanceof InstancedMesh)object.dispose();});
    this.geometries.forEach(g=>g.dispose());this.materials.forEach(m=>m.dispose());this.textures.forEach(t=>t.dispose());
    this.group.clear();this.signs.clear();this.geometries.clear();this.materials.clear();this.textures.clear();
  }
}
