/** Shared smooth geometry, integrated patterns and flat-road contact shadows. */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry,
  SRGBColorSpace, DoubleSide, DynamicDrawUsage, RepeatWrapping,
} from 'three';
import type { RaceSpec } from '@shared/spec.ts';
import { PHYSICS } from '@shared/spec.ts';
import type { TrackStyle } from '@shared/palette.ts';
import type { Track } from '@shared/track.ts';
import type { TrackGraph } from '@shared/trackGraph.ts';
import { graphRoadSurface } from '@shared/graphSurface.ts';
import type { RenderPreset } from '../render/presets.ts';
import { makeGlass, type MarbleProbes } from '../render/MarbleProbes.ts';
import type { RivalName } from '@shared/cast.ts';
import { skinOf, texel } from './MarbleSkins.ts';
import { rivalFor, rivalNamed } from './RivalRoster.ts';
import { drawRivalEmblem } from './RivalEmblem.ts';
import { writeRoadShadow, writeChannelShadow, CHANNEL_SHADOW_VERTICES, ROAD_SHADOW_VERTICES } from './TrackPresentation.ts';

interface MarbleMaps { color: CanvasTexture; surface: CanvasTexture; light: CanvasTexture | null }
/** Painted once for each rival and size: a rival looks the same in every race. */
const PAINTED = new Map<string, { color: Uint8ClampedArray; surface: Uint8ClampedArray; light: Uint8ClampedArray | null }>();
function paintSkin(name: RivalName, width: number) {
  const key = `${name}:${width}`, had = PAINTED.get(key); if (had) return had;
  const height = width / 2, skin = skinOf(name), t = texel(), color = new Uint8ClampedArray(width * height * 4), surface = new Uint8ClampedArray(width * height * 4), light = skin.glow ? new Uint8ClampedArray(width * height * 4) : null;
  const size = width > 512 ? 512 : 192, last = size - 1, stamp = document.createElement('canvas'); stamp.width = stamp.height = size; const ink = stamp.getContext('2d')!;
  drawRivalEmblem(ink, { ...rivalNamed(name), ink: '#ffffff' }, size / 2, size / 2, size * .875); const mask = ink.getImageData(0, 0, size, size).data;
  const around = Array.from({ length: width }, (_, px) => { const phi = (px === width - 1 ? 0 : px / (width - 1)) * Math.PI * 2; return [-Math.cos(phi), Math.sin(phi)]; });
  for (let py = 0; py < height; py++) for (let px = 0, theta = py / (height - 1) * Math.PI, y = Math.cos(theta), level = Math.sin(theta); px < width; px++) {
    const x = around[px][0] * level, z = around[px][1] * level, ax = Math.abs(x), az = Math.abs(z);
    // Four spherical inlays, one on each side: no floating decals, no extra draws, no UV seams.
    let emblem = 0;
    if (ax > .76 || az > .76) {
      const side = ax > az ? (x > 0 ? -z : z) : (z > 0 ? x : -x), sx = (side / .6 * .5 + .5) * last, sy = (.5 - y / .6 * .5) * last;
      if (sx >= 0 && sx < last && sy >= 0 && sy < last) {
        const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy, k = (iy * size + ix) * 4 + 3, down = size * 4;
        emblem = ((mask[k] * (1 - fx) + mask[k + 4] * fx) * (1 - fy) + (mask[k + down] * (1 - fx) + mask[k + down + 4] * fx) * fy) / 255;
      }
    }
    skin.paint(x, y, z, emblem, t); const o = (py * width + px) * 4;
    t.color.convertLinearToSRGB(); color[o] = t.color.r * 255; color[o + 1] = t.color.g * 255; color[o + 2] = t.color.b * 255; color[o + 3] = 255;
    // R = engraved relief, G = roughness. Linear data, shared by both maps.
    surface[o] = t.relief * 255; surface[o + 1] = t.rough * 255; surface[o + 3] = 255;
    if (light) { t.light.convertLinearToSRGB(); light[o] = t.light.r * 255; light[o + 1] = t.light.g * 255; light[o + 2] = t.light.b * 255; light[o + 3] = 255; }
  }
  const made = { color, surface, light }; PAINTED.set(key, made); return made;
}
function mapsOf(name: RivalName, width: number): MarbleMaps {
  const painted = paintSkin(name, width), texture = (data: Uint8ClampedArray, srgb: boolean): CanvasTexture => {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = width / 2; const ctx = canvas.getContext('2d')!, image = ctx.createImageData(width, width / 2); image.data.set(data); ctx.putImageData(image, 0, 0);
    const map = new CanvasTexture(canvas); if (srgb) map.colorSpace = SRGBColorSpace; map.wrapS = RepeatWrapping; map.anisotropy = 4; return map;
  };
  return { color: texture(painted.color, true), surface: texture(painted.surface, false), light: painted.light && texture(painted.light, true) };
}
/** Pixels around a marble. Close-ups of a film ask for more. */
export const MARBLE_PIXELS = { ligero: 256, normal: 512 };
const pixelsOf = (preset: RenderPreset): number => preset.id === 'ligero' ? MARBLE_PIXELS.ligero : MARBLE_PIXELS.normal;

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
    this.maps=spec.marbles.map(m=>mapsOf(rivalFor(spec,m.id).name,pixelsOf(preset)));
    this.meshes=spec.marbles.map((m,i)=>{
      const rival=rivalFor(spec,m.id);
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
    const skin=skinOf(rivalFor(this.spec,this.spec.marbles[index].id).name),maps=this.maps[index],coat=skin.clearcoat??1;
    // Roughness comes from the skin's own map, softened on phones without reflections.
    const options={map:maps.color,roughnessMap:maps.surface,roughness:p.env?1:1.15,bumpMap:p.id==='ligero'?null:maps.surface,bumpScale:.0011*(skin.bump??1),
      metalness:p.env?skin.metalness:Math.min(.15,skin.metalness),envMapIntensity:p.env?1.2:0,...(maps.light?{emissive:0xffffff,emissiveMap:maps.light,emissiveIntensity:skin.glow}:{})};
    if(p.id==='ligero')return new MeshStandardMaterial(options);
    const material=new MeshPhysicalMaterial({...options,clearcoat:p.glossyMarbles?coat:coat*.85,clearcoatRoughness:p.marbleReflections&&this.probes?.025:p.glossyMarbles?.065:.11,
      iridescence:skin.iridescence??0,iridescenceIOR:1.7,iridescenceThicknessRange:[220,480]});
    if(p.marbleReflections&&this.probes)makeGlass(material,this.probes,Boolean(skin.clear));
    return material;
  }
  setPreset(preset:RenderPreset):void {
    if(preset.id===this.preset.id)return;
    const oldGeometry=this.geometry;this.geometry=this.makeGeometry(preset);
    const resize=(preset.id==='ligero')!==(this.preset.id==='ligero');
    if(resize) {
      this.disposeMaps();
      this.maps=this.spec.marbles.map(m=>mapsOf(rivalFor(this.spec,m.id).name,pixelsOf(preset)));
    }
    this.meshes.forEach((mesh,i)=>{(mesh.material as MeshStandardMaterial).dispose();mesh.material=this.material(i,preset);mesh.geometry=this.geometry;});
    const wet=this.wet;this.wet=0;this.setWet(wet);
    oldGeometry.dispose();this.preset=preset;this.syncShadow();
  }
  private disposeMaps():void {this.maps.forEach(m=>{m.color.dispose();m.surface.dispose();m.light?.dispose();});}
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
