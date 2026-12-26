/** Shared smooth geometry, integrated patterns and flat-road contact shadows. */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry,
  SRGBColorSpace, DoubleSide, DynamicDrawUsage, RepeatWrapping,
} from 'three';
import type { RaceSpec, MarbleSpec } from '@shared/spec.ts';
import { PHYSICS } from '@shared/spec.ts';
import type { TrackStyle } from '@shared/palette.ts';
import type { Track } from '@shared/track.ts';
import type { TrackGraph } from '@shared/trackGraph.ts';
import { graphRoadSurface } from '@shared/graphSurface.ts';
import type { RenderPreset } from '../render/presets.ts';
import { makeGlass, type MarbleProbes } from '../render/MarbleProbes.ts';
import { marblePattern, patternValue } from './MarbleAppearance.ts';
import { rivalFor } from './RivalRoster.ts';
import { drawRivalEmblem } from './RivalEmblem.ts';
import { writeRoadShadow, writeChannelShadow, CHANNEL_SHADOW_VERTICES, ROAD_SHADOW_VERTICES } from './TrackPresentation.ts';

interface MarbleMaps { color: CanvasTexture; surface: CanvasTexture }
function patternMap(seed:string,marble:MarbleSpec,width:number):MarbleMaps {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=width/2;
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(width,width/2);
  const relief=document.createElement('canvas');relief.width=width;relief.height=width/2;
  const reliefCtx=relief.getContext('2d')!,surfacePixels=reliefCtx.createImageData(width,width/2);
  const pattern=marblePattern(seed,marble.id);
  const rival=rivalFor(seed,marble.id),base=new Color(rival.base),accent=new Color(rival.accent),ink=new Color(rival.ink),color=new Color();
  const stamp=document.createElement('canvas');stamp.width=stamp.height=192;
  const stampCtx=stamp.getContext('2d')!;
  drawRivalEmblem(stampCtx,{...rival,ink:'#ffffff'},96,96,168);
  const mask=stampCtx.getImageData(0,0,192,192).data;
  for(let py=0;py<canvas.height;py++)for(let px=0;px<width;px++) {
    const phi=(px===width-1?0:px/(width-1))*Math.PI*2,theta=py/(canvas.height-1)*Math.PI;
    const x=-Math.cos(phi)*Math.sin(theta),y=Math.cos(theta),z=Math.sin(phi)*Math.sin(theta);
    const u=x*Math.cos(pattern.phase)+z*Math.sin(pattern.phase),v=z*Math.cos(pattern.phase)-x*Math.sin(pattern.phase);
    const flow=Math.sin(u*5.2+y*3.5+rival.flow*Math.sin(v*3.1-y*2.2));
    const ribbon=Math.pow(.5+.5*flow,8),mark=patternValue(pattern,x,y,z);
    // Different-scale swirls and an off-centre broken orbit make spin legible.
    const axis=.81*y+.44*x+.2*z,orbit=Math.abs(axis-.36);
    const pinstripe=(1-smooth(.012,.028,orbit))*smooth(-.45,-.2,v);
    const fleck=Math.pow(Math.max(0,Math.sin(x*73+y*51)*Math.sin(z*67-x*39)),22)*.08;
    color.copy(base).multiplyScalar(.73+.28*(.5+.5*flow)).lerp(accent,ribbon*.7+mark*.16+fleck);
    color.lerp(ink,pinstripe*.65);
    // Four spherical inlays: no floating decals, no extra draws, no UV seams.
    let emblem=0;
    for(let face=0;face<4;face++) {
      const angle=face*Math.PI/2,front=x*Math.sin(angle)+z*Math.cos(angle);
      if(front<.76)continue;
      const side=x*Math.cos(angle)-z*Math.sin(angle);
      const sx=(side/.63*.5+.5)*191,sy=(.5-y/.63*.5)*191;
      if(sx>=0&&sx<191&&sy>=0&&sy<191) {
        const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
        const alpha=(dx:number,dy:number)=>mask[((iy+dy)*192+ix+dx)*4+3]/255;
        const top=alpha(0,0)*(1-fx)+alpha(1,0)*fx,bottom=alpha(0,1)*(1-fx)+alpha(1,1)*fx;
        emblem=Math.max(emblem,top*(1-fy)+bottom*fy);
      }
    }
    color.lerp(ink,emblem*.96).convertLinearToSRGB();
    const offset=(py*width+px)*4;
    pixels.data.set([color.r*255,color.g*255,color.b*255,255],offset);
    // R = minute engraved relief, G = roughness. Linear data, shared by both maps.
    surfacePixels.data.set([128+emblem*34+pinstripe*13,185-ribbon*35-emblem*55,0,255],offset);
  }
  ctx.putImageData(pixels,0,0);
  reliefCtx.putImageData(surfacePixels,0,0);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.wrapS=RepeatWrapping;map.anisotropy=4;
  const surface=new CanvasTexture(relief);surface.wrapS=RepeatWrapping;surface.anisotropy=4;
  return {color:map,surface};
}
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

function softShadow():CanvasTexture {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!,gradient=ctx.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,'rgba(0,0,0,0.62)');gradient.addColorStop(.38,'rgba(0,0,0,0.33)');gradient.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  return new CanvasTexture(canvas);
}

export class MarbleSet {
  readonly group=new Group();
  readonly meshes:Mesh[];
  private geometry:SphereGeometry;
  private maps:MarbleMaps[]=[];
  private preset:RenderPreset;
  private shadow:Mesh|null=null;
  private grounded=true;
  private readonly shadowGeometry=new BufferGeometry();
  private readonly shadowMap=softShadow();
  private readonly shadowMaterial=new MeshBasicMaterial({map:this.shadowMap,transparent:true,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:DoubleSide});
  constructor(private readonly spec:Pick<RaceSpec, 'seed' | 'marbles'>,preset:RenderPreset,private readonly style:TrackStyle,
    private readonly probes?:MarbleProbes['uniforms']) {
    this.preset=preset;this.geometry=this.makeGeometry(preset);
    this.maps=spec.marbles.map(m=>patternMap(spec.seed,m,preset.id==='ligero'?256:512));
    this.meshes=spec.marbles.map((m,i)=>{
      const rival=rivalFor(spec.seed,m.id);
      const mesh=new Mesh(this.geometry,this.material(i,preset));mesh.name=`marble-${m.id}-${rival.name.toLowerCase()}`;
      mesh.userData.rival=rival;
      this.group.add(mesh);return mesh;
    });
    // Not in a glass tube: there is nothing for a shadow to fall on.
    if(style!=='tube') {
      const vertices=spec.marbles.length*(style==='road'?ROAD_SHADOW_VERTICES:CHANNEL_SHADOW_VERTICES);
      this.shadowGeometry.setAttribute('position',new BufferAttribute(new Float32Array(vertices*3),3).setUsage(DynamicDrawUsage));
      this.shadowGeometry.setAttribute('uv',new BufferAttribute(new Float32Array(vertices*2),2).setUsage(DynamicDrawUsage));
      this.shadow=new Mesh(this.shadowGeometry,this.shadowMaterial);
      this.shadow.frustumCulled=false;this.shadow.name='marble-contact-shadows';
      this.group.add(this.shadow);
    }
    this.syncShadow();
  }
  /** 0 dry, 1 dripping: water makes them darker, smoother and sharper in their reflections. */
  setWet(wet:number):void {
    if(Math.abs(wet-this.wet)<.004)return;this.wet=wet;
    for(const mesh of this.meshes){const m=mesh.material as MeshPhysicalMaterial,dry=m.userData.dry??={roughness:m.roughness,clearcoat:m.clearcoat,coat:m.clearcoatRoughness,env:m.envMapIntensity};
      m.roughness=dry.roughness*(1-.62*wet);m.color.setScalar(1-.16*wet);m.envMapIntensity=dry.env*(1+.55*wet);if(dry.clearcoat!==undefined){m.clearcoat=dry.clearcoat+(1-dry.clearcoat)*wet;m.clearcoatRoughness=dry.coat*(1-.8*wet);}}
  }
  private wet=0;
  /** Off the track, on a podium or in the introduction, there is no road to darken. */
  setGrounded(grounded:boolean):void {if(grounded===this.grounded)return;this.grounded=grounded;this.syncShadow();}
  /** Roads always show it. In a bowl it steps aside once High computes the real thing. */
  private syncShadow():void {if(this.shadow)this.shadow.visible=this.grounded&&(this.style==='road'||!this.preset.screenEffects);}
  private makeGeometry(p:RenderPreset):SphereGeometry {
    const [w,h]=p.id==='ligero'?[24,16]:p.id==='estandar'?[40,24]:[64,40];
    return new SphereGeometry(PHYSICS.marbleRadius,w,h);
  }
  private material(index:number,p:RenderPreset):MeshStandardMaterial {
    const rival=rivalFor(this.spec.seed,this.spec.marbles[index].id),maps=this.maps[index];
    const options={map:maps.color,color:0xffffff,metalness:p.env?rival.metalness:Math.min(.15,rival.metalness),
      roughness:p.glossyMarbles?.25:.36,roughnessMap:maps.surface,
      bumpMap:p.id==='ligero'?null:maps.surface,bumpScale:.0008,
      envMapIntensity:p.env?1.35:0};
    if(p.marbleReflections&&this.probes) {
      const glass=new MeshPhysicalMaterial({map:maps.color,metalness:rival.metalness*.55,roughness:.34,envMapIntensity:1.1,
        clearcoat:1,clearcoatRoughness:.025});
      makeGlass(glass,this.probes);return glass;
    }
    return p.id==='ligero'?new MeshStandardMaterial(options):new MeshPhysicalMaterial({...options,
      clearcoat:p.glossyMarbles?1:.85,clearcoatRoughness:p.glossyMarbles?.065:.11});
  }
  setPreset(preset:RenderPreset):void {
    if(preset.id===this.preset.id)return;
    const oldGeometry=this.geometry;this.geometry=this.makeGeometry(preset);
    const resize=(preset.id==='ligero')!==(this.preset.id==='ligero');
    if(resize) {
      this.disposeMaps();
      this.maps=this.spec.marbles.map(m=>patternMap(this.spec.seed,m,preset.id==='ligero'?256:512));
    }
    this.meshes.forEach((mesh,i)=>{(mesh.material as MeshStandardMaterial).dispose();mesh.material=this.material(i,preset);mesh.geometry=this.geometry;});
    const wet=this.wet;this.wet=0;this.setWet(wet);
    oldGeometry.dispose();this.preset=preset;this.syncShadow();
  }
  private disposeMaps():void {this.maps.forEach(m=>{m.color.dispose();m.surface.dispose();});}
  updateContacts(marbles: readonly {s:number;lateral:number}[],track:Track):void {
    if(!this.shadow?.visible)return;
    const positions=this.shadowGeometry.getAttribute('position') as BufferAttribute;
    const uvs=this.shadowGeometry.getAttribute('uv') as BufferAttribute;
    for(let id=0;id<marbles.length;id++) {
      const marble=marbles[id];
      if(this.style==='road')writeRoadShadow(track,marble.s,marble.lateral,positions.array as Float32Array,uvs.array as Float32Array,id*ROAD_SHADOW_VERTICES);
      else writeChannelShadow(track,marble.s,marble.lateral/(track.tubeRadius-PHYSICS.marbleRadius-.05),positions.array as Float32Array,uvs.array as Float32Array,id*CHANNEL_SHADOW_VERTICES);
    }
    positions.needsUpdate=true;uvs.needsUpdate=true;
  }
  updateGraphContacts(marbles: readonly { edgeId: string; localS: number; lateral: number }[], graph: TrackGraph): void {
    if (!this.shadow?.visible) return;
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
    this.disposeMaps();this.geometry.dispose();
    this.shadowGeometry.dispose();this.shadowMap.dispose();this.shadowMaterial.dispose();this.group.clear();
  }
}
