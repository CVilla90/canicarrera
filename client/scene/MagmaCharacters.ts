/** Original volcanic spectators. Static parts are merged by material for phones. */
import { BufferAttribute, Color, ConeGeometry, Group, IcosahedronGeometry, Mesh, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Workshop, Built } from './Characters.ts';

/** Includes max character scale, cheering sway, horns and the complete plinth. */
export const MAGMA_MASCOT_RADIUS=2.65;
type Kind='dragon'|'salamandra'|'golem';
type Face=(shop:Workshop,radius:number)=>Group;
type Part={shape:'orb'|'cone';p:[number,number,number];s:[number,number,number];color:number;rx?:number;rz?:number};
const orb=(p:Part['p'],s:Part['s'],color:number):Part=>({shape:'orb',p,s,color});
const cone=(p:Part['p'],s:Part['s'],color:number,rz=0,rx=0):Part=>({shape:'cone',p,s,color,rz,rx});

function solid(shop:Workshop,key:string,parts:Part[],glow=false):Mesh {
  const geometry=shop.geo(`magma-mascot:${key}`,()=>{
    const pieces:BufferGeometry[]=parts.map(part=>{
      const source=part.shape==='orb'?(key.startsWith('golem')?new IcosahedronGeometry(1,1):new SphereGeometry(1,16,10)):new ConeGeometry(1,2,8);
      const g=source.index?source.toNonIndexed():source;
      if(g!==source)source.dispose();
      g.scale(...part.s);g.rotateX(part.rx??0);g.rotateZ(part.rz??0);g.translate(...part.p);
      const tint=new Color(part.color),colors=new Float32Array(g.attributes.position.count*3);
      const normal=g.getAttribute('normal'),p=new Vector3();
      for(let i=0;i<normal.count;i++){
        p.fromBufferAttribute(normal,i);
        const shade=.88+.12*Math.max(0,p.y);
        colors.set([tint.r*shade,tint.g*shade,tint.b*shade],i*3);
      }
      g.setAttribute('color',new BufferAttribute(colors,3));return g;
    });
    const merged=mergeGeometries(pieces)!;pieces.forEach(g=>g.dispose());return merged;
  });
  const material=shop.mat(0xffffff,{vertexColors:true,rough:glow?.55:.72,emissive:glow?.11:.025});
  return new Mesh(geometry,material);
}

function dragon(shop:Workshop,face:Face):Built {
  const group=new Group(),copper=0xa43d25,belly=0xe9bc75,coal=0x4a3032;
  const body:Part[]=[],mane:Part[]=[];
  // A long tail coiled beneath an upright S-shaped neck, rather than a winged lizard.
  for(let i=0;i<16;i++) {
    const a=i/15*Math.PI*2.65,r=.95-i*.035,size=.13+i*.009;
    body.push(orb([Math.sin(a)*r,.22+i*.025,Math.cos(a)*r-.16],[size,size*.8,size],i%3?copper:coal));
  }
  for(let i=0;i<9;i++) {
    const y=.52+i*.24,x=Math.sin(i*.6)*.22;
    body.push(orb([x,y,0],[.28-i*.006,.29,.25],i%3?copper:0xb84a2c));
    body.push(orb([x,y-.04,.21],[.2,.13,.07],belly));
    mane.push(cone([x,y+.08,-.25],[.11,.23,.1],i%2?0xf18b2e:0xc84d24,0,-.55));
  }
  group.add(solid(shop,'dragon-body',body),solid(shop,'dragon-spines',mane,true));
  const head=new Group();head.position.set(-.1,2.7,.04);
  head.add(solid(shop,'dragon-head',[
    orb([0,0,0],[.47,.39,.49],copper),orb([0,-.1,.42],[.39,.19,.43],0xb45534),
    orb([0,-.24,.38],[.34,.09,.38],belly),
    orb([-.16,.01,.76],[.045,.025,.025],coal),orb([.16,.01,.76],[.045,.025,.025],coal),
    cone([-.33,.47,-.05],[.13,.3,.13],0xe7c691,.35,-.3),cone([.33,.47,-.05],[.13,.3,.13],0xe7c691,-.35,-.3),
    cone([-.42,.76,-.18],[.085,.22,.085],0xf2d9ae,-.2,-.55),cone([.42,.76,-.18],[.085,.22,.085],0xf2d9ae,.2,-.55),
  ]));
  const features=face(shop,.43);features.position.set(0,.15,.18);head.add(features);
  const flames:Part[]=[];
  for(let i=0;i<7;i++)flames.push(cone([(i-3)*.105,.4+Math.sin(i*.9)*.1,-.35],[.13,.26+i%2*.1,.09],i%2?0xf6a940:0xcf4b23,(i-3)*-.14,-.4));
  head.add(solid(shop,'dragon-mane',flames,true));group.add(head);
  const arms:Group[]=[];
  for(const side of [-1,1]) {
    const arm=new Group();arm.position.set(side*.32,1.7,.12);
    arm.add(solid(shop,`dragon-arm-${side}`,[orb([side*.2,-.1,.08],[.25,.12,.13],copper),orb([side*.38,-.18,.15],[.13,.1,.15],belly)]));
    group.add(arm);arms.push(arm);
  }
  return {group,head,armL:arms[0],armR:arms[1],glow:null,style:'sway'};
}

function salamander(shop:Workshop,face:Face):Built {
  const group=new Group(),dark=0x393039,orange=0xeb7b27,body:Part[]=[orb([0,.4,-.15],[.48,.31,.78],dark),orb([0,.24,.08],[.38,.12,.55],0xd9a06b)];
  for(let i=0;i<7;i++)body.push(orb([Math.sin(i*.45)*.18,.3-i*.025,-.75-i*.13],[.2-i*.021,.14-i*.014,.22],i%2?0x85402b:dark));
  for(const side of [-1,1])for(const z of [-.55,.25])body.push(orb([side*.52,.14,z],[.27,.12,.2],dark));
  for(let i=0;i<8;i++)body.push(orb([Math.sin(i*2.4)*.3,.65-Math.abs(Math.sin(i*2.4))*.08,-.6+i*.13],[.09,.028,.1],i%2?orange:0xffb342));
  group.add(solid(shop,'salamander-body',body));
  const head=new Group();head.position.set(0,.66,.57);
  head.add(solid(shop,'salamander-head',[orb([0,0,0],[.53,.35,.45],dark),orb([0,-.17,.2],[.43,.1,.3],0xd99565),
    orb([-.34,.22,.03],[.1,.09,.07],orange),orb([.34,.22,.03],[.1,.09,.07],orange)]));
  const features=face(shop,.42);features.position.set(0,.1,.08);head.add(features);group.add(head);
  return {group,head,armL:null,armR:null,glow:null,style:'sway'};
}

function golem(shop:Workshop,face:Face):Built {
  const group=new Group(),rock=0x59515a,light=0x79707a,ember=0xe17731;
  group.add(solid(shop,'golem-body',[
    orb([0,1.0,0],[.68,.77,.46],rock),orb([-.36,.19,.12],[.3,.21,.4],light),orb([.36,.19,.12],[.3,.21,.4],light),
    orb([0,1.18,.46],[.2,.2,.025],ember),cone([-.35,1.6,-.12],[.24,.27,.23],light,.35),cone([.35,1.6,-.12],[.24,.27,.23],light,-.35),
  ]));
  const head=new Group();head.position.y=2.02;
  head.add(solid(shop,'golem-head',[orb([0,0,0],[.49,.42,.44],light),cone([-.25,.36,-.04],[.18,.2,.17],rock,.25),cone([.25,.36,-.04],[.18,.2,.17],rock,-.25)]));
  const features=face(shop,.4);features.position.z=.08;head.add(features);group.add(head);
  const arms:Group[]=[];
  for(const side of [-1,1]) {
    const arm=new Group();arm.position.set(side*.65,1.42,0);
    arm.add(solid(shop,`golem-arm-${side}`,[orb([side*.12,-.1,0],[.26,.3,.29],rock),orb([side*.2,-.47,.06],[.3,.3,.3],light),orb([side*.2,-.46,.34],[.05,.12,.025],ember)]));
    group.add(arm);arms.push(arm);
  }
  return {group,head,armL:arms[0],armR:arms[1],glow:null,style:'bob'};
}

export function buildMagmaMascot(kind:Kind,shop:Workshop,face:Face):Built {
  return kind==='dragon'?dragon(shop,face):kind==='salamandra'?salamander(shop,face):golem(shop,face);
}
