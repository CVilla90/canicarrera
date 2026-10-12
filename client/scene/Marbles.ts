/** Shared smooth geometry, integrated patterns and flat-road contact shadows. */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry,
  SRGBColorSpace, DynamicDrawUsage, RepeatWrapping, type Texture,
} from 'three';
import type { RaceSpec, MarbleSpec } from '@shared/spec.ts';
import { PHYSICS } from '@shared/spec.ts';
import { hslToHex, type TrackStyle } from '@shared/palette.ts';
import type { Track } from '@shared/track.ts';
import type { TrackGraph } from '@shared/trackGraph.ts';
import { graphRoadSurface } from '@shared/graphSurface.ts';
import type { RenderPreset } from '../render/presets.ts';
import { marblePattern, patternValue } from './MarbleAppearance.ts';
import { writeRoadShadow, ROAD_SHADOW_VERTICES } from './TrackPresentation.ts';

function patternMap(seed:string,marble:MarbleSpec,width:number):CanvasTexture {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=width/2;
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(width,width/2);
  const pattern=marblePattern(seed,marble.id);
  const base=new Color(hslToHex(marble.hue,marble.sat,marble.light));
  const pearl=new Color(0xf3eee1),color=new Color();
  for(let py=0;py<canvas.height;py++)for(let px=0;px<width;px++) {
    const phi=px/(width-1)*Math.PI*2,theta=py/(canvas.height-1)*Math.PI;
    const x=-Math.cos(phi)*Math.sin(theta),y=Math.cos(theta),z=Math.sin(phi)*Math.sin(theta);
    const mark=patternValue(pattern,x,y,z);
    // A narrow, deeper-colour rim makes the inlaid ribbon read at race distance.
    const rim=mark>.015&&mark<.28?.72:1;
    color.copy(base).multiplyScalar(rim).lerp(pearl,mark*.9).convertLinearToSRGB();
    pixels.data.set([color.r*255,color.g*255,color.b*255,255],(py*width+px)*4);
  }
  ctx.putImageData(pixels,0,0);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.wrapS=RepeatWrapping;map.anisotropy=4;
  return map;
}

function softShadow():CanvasTexture {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!,gradient=ctx.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,'rgba(9,16,24,0.56)');gradient.addColorStop(.38,'rgba(9,16,24,0.30)');gradient.addColorStop(1,'rgba(9,16,24,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  return new CanvasTexture(canvas);
}

export class MarbleSet {
  readonly group=new Group();
  readonly meshes:Mesh[];
  private geometry:SphereGeometry;
  private maps:Texture[]=[];
  private preset:RenderPreset;
  private shadow:Mesh|null=null;
  private readonly shadowGeometry=new BufferGeometry();
  private readonly shadowMap=softShadow();
  private readonly shadowMaterial=new MeshBasicMaterial({map:this.shadowMap,transparent:true,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  constructor(private readonly spec:Pick<RaceSpec, 'seed' | 'marbles'>,preset:RenderPreset,style:TrackStyle) {
    this.preset=preset;this.geometry=this.makeGeometry(preset);
    this.maps=spec.marbles.map(m=>patternMap(spec.seed,m,preset.id==='ligero'?256:512));
    this.meshes=spec.marbles.map((m,i)=>{
      const mesh=new Mesh(this.geometry,this.material(i,preset));mesh.name=`marble-${m.id}-${marblePattern(spec.seed,m.id).family}`;
      this.group.add(mesh);return mesh;
    });
    if(style==='road') {
      const vertices=spec.marbles.length*ROAD_SHADOW_VERTICES;
      this.shadowGeometry.setAttribute('position',new BufferAttribute(new Float32Array(vertices*3),3).setUsage(DynamicDrawUsage));
      this.shadowGeometry.setAttribute('uv',new BufferAttribute(new Float32Array(vertices*2),2).setUsage(DynamicDrawUsage));
      this.shadow=new Mesh(this.shadowGeometry,this.shadowMaterial);
      this.shadow.frustumCulled=false;this.shadow.name='marble-contact-shadows';
      this.group.add(this.shadow);
    }
  }
  private makeGeometry(p:RenderPreset):SphereGeometry {
    const [w,h]=p.id==='ligero'?[24,16]:p.id==='estandar'?[40,24]:[64,40];
    return new SphereGeometry(PHYSICS.marbleRadius,w,h);
  }
  private material(index:number,p:RenderPreset):MeshStandardMaterial {
    const options={map:this.maps[index],color:0xffffff,metalness:.015,roughness:p.glossyMarbles?.12:.21,
      envMapIntensity:p.env?1.2:0};
    return p.id==='ligero'?new MeshStandardMaterial(options):new MeshPhysicalMaterial({...options,
      clearcoat:p.glossyMarbles?.9:.58,clearcoatRoughness:p.glossyMarbles?.075:.16});
  }
  setPreset(preset:RenderPreset):void {
    if(preset.id===this.preset.id)return;
    const oldGeometry=this.geometry;this.geometry=this.makeGeometry(preset);
    const resize=(preset.id==='ligero')!==(this.preset.id==='ligero');
    if(resize) {
      this.maps.forEach(t=>t.dispose());
      this.maps=this.spec.marbles.map(m=>patternMap(this.spec.seed,m,preset.id==='ligero'?256:512));
    }
    this.meshes.forEach((mesh,i)=>{(mesh.material as MeshStandardMaterial).dispose();mesh.material=this.material(i,preset);mesh.geometry=this.geometry;});
    oldGeometry.dispose();this.preset=preset;
  }
  updateContacts(marbles: readonly {s:number;lateral:number}[],track:Track):void {
    if(!this.shadow)return;
    const positions=this.shadowGeometry.getAttribute('position') as BufferAttribute;
    const uvs=this.shadowGeometry.getAttribute('uv') as BufferAttribute;
    for(let id=0;id<marbles.length;id++) {
      const marble=marbles[id];
      writeRoadShadow(track,marble.s,marble.lateral,positions.array as Float32Array,uvs.array as Float32Array,id*ROAD_SHADOW_VERTICES);
    }
    positions.needsUpdate=true;uvs.needsUpdate=true;
  }
  updateGraphContacts(marbles: readonly { edgeId: string; localS: number; lateral: number }[], graph: TrackGraph): void {
    if (!this.shadow) return;
    const positions = this.shadowGeometry.getAttribute('position') as BufferAttribute, uvs = this.shadowGeometry.getAttribute('uv') as BufferAttribute;
    marbles.forEach((marble, row) => {
      const edge = graph.edges.get(marble.edgeId)!, road = graphRoadSurface(graph, marble.edgeId), f = edge.table.frameAt(marble.localS);
      const centre = f.p.clone().addScaled(f.side, marble.lateral), segments = ROAD_SHADOW_VERTICES / 6;
      const segment = Math.min(road.steps - 1, Math.max(0, Math.floor(marble.localS / edge.length * road.steps)));
      const start = Math.min(Math.max(0, segment - segments / 2), Math.max(0, road.steps - segments));
      for (let i = 0; i < ROAD_SHADOW_VERTICES; i++) {
        const k = road.indices[Math.min(start * 6 + i, road.indices.length - 1)] * 3, out = row * ROAD_SHADOW_VERTICES + i;
        const x = road.positions[k], y = road.positions[k + 1], z = road.positions[k + 2]; positions.setXYZ(out, x, y, z);
        const dx = x - centre.x, dy = y - centre.y, dz = z - centre.z;
        uvs.setXY(out, .5 + (dx * f.side.x + dy * f.side.y + dz * f.side.z) / .93,
          .5 + (dx * f.t.x + dy * f.t.y + dz * f.t.z) / .93);
      }
    }); positions.needsUpdate = true; uvs.needsUpdate = true;
  }
  dispose():void {
    this.meshes.forEach(mesh=>(mesh.material as MeshStandardMaterial).dispose());
    this.maps.forEach(t=>t.dispose());this.geometry.dispose();
    this.shadowGeometry.dispose();this.shadowMap.dispose();this.shadowMaterial.dispose();this.group.clear();
  }
}
