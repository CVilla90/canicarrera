/** Section markers and endpoint gates, shared by the scene and visibility QA. */
import { AdditiveBlending,Group,Mesh,MeshBasicMaterial,TorusGeometry,Vector3 } from 'three';
import type { Track } from '@shared/track.ts';
import type { Palette } from '@shared/palette.ts';
export function buildTrackFurniture(track:Track,palette:Palette):Group {
  const group=new Group();group.name='track-markers-and-gates';
  const place=(mesh:Mesh,s:number)=>{const f=track.table.frameAt(s);mesh.position.set(f.p.x,f.p.y,f.p.z);
    mesh.quaternion.setFromUnitVectors(new Vector3(0,0,1),new Vector3(f.t.x,f.t.y,f.t.z).normalize());group.add(mesh);};
  // A natural half-log keeps its aperture open. Floating section hoops can
  // occlude the water view and do not belong to the wooden course's silhouette.
  if(palette.name!=='jungla'&&palette.name!=='selvaoscura') {
    const geometry=new TorusGeometry(track.tubeRadius+.22,.055,8,40);
    track.landmarks.forEach((landmark,i)=>{
      if(landmark.s<=1||landmark.s>=track.finishS-2)return;
      const mesh=new Mesh(geometry,new MeshBasicMaterial({color:i%2?palette.ringB:palette.ringA,transparent:true,opacity:.8}));
      mesh.name='section-marker';place(mesh,landmark.s);
    });
    if(!group.children.length)geometry.dispose();
  }
  const start=new Mesh(new TorusGeometry(track.tubeRadius+.3,.09,10,44),new MeshBasicMaterial({color:palette.star,transparent:true,opacity:.55}));
  start.name='start-gate';place(start,.4);
  const finish=new Mesh(new TorusGeometry(track.tubeRadius+.42,.14,12,48),new MeshBasicMaterial({color:palette.finish}));
  finish.name='finish-arch';place(finish,track.finishS);
  const halo=new Mesh(new TorusGeometry(track.tubeRadius+.42,.42,12,48),new MeshBasicMaterial({color:palette.finish,transparent:true,opacity:.14,blending:AdditiveBlending,depthWrite:false}));
  halo.name='finish-halo';place(halo,track.finishS);
  return group;
}
