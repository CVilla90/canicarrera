/** Internal fork road. Every surface belongs to an actual physical edge. */
import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { TrackGraph } from '@shared/trackGraph.ts';
import type { Palette } from '@shared/palette.ts';
import { graphRoadSurface } from '@shared/graphSurface.ts';
import { spaceFloorMaterial, spaceGlassMaterial, type SpaceTrack } from './SpaceTrack.ts';
import { woodMaterial } from './LogTrackWorld.ts';
import { rockTrackMaterial } from './RockTrackWorld.ts';
export { graphRoadSurface, graphRoadContact, type GraphRoadSurface } from '@shared/graphSurface.ts';

export function buildGraphRoad(graph: TrackGraph, palette?: Palette): { group: Group; dispose: () => void; space: SpaceTrack | null } {
  const group = new Group(); group.name = 'internal-fork-road';
  const geometries: BufferGeometry[] = [], materials: Material[] = [];
  const inSpace = palette?.name === 'space', time = { value: 0 }, gain = { value: 1 }, whole = graph.approach.length + graph.branches[0].length + graph.exit.length;
  // Branch ribbons coincide at the welded nodes. A small raster depth bias
  // prevents flicker on that shared asphalt; it changes no contact vertices.
  for (const edge of graph.edges.values()) {
    const data = graphRoadSurface(graph, edge.spec.id), geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
    const uvs = new Float32Array((data.steps + 1) * 4);
    for (let i = 0; i <= data.steps; i++) uvs.set([i * edge.length / data.steps, -graph.spec.halfWidth,
      i * edge.length / data.steps, graph.spec.halfWidth], i * 4);
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setIndex(new BufferAttribute(data.indices, 1)); geometry.computeVertexNormals();
    const material = palette?.name === 'jungla' ? woodMaterial(0xb8824f, 'heartwood') : palette?.name==='magma'?rockTrackMaterial():
      new MeshStandardMaterial({ color: palette?.name==='desierto'?0xb79168:palette?.trackColor || 0x343f4b, roughness: .88, side: DoubleSide });
    if(palette?.kind==='orbit') {material.color.setHex(palette.glass);material.transparent=true;material.opacity=.14;material.depthWrite=false;}
    // Where this edge starts, counted along the way through the first branch.
    const from = edge === graph.approach ? 0 : edge === graph.exit ? whole - edge.length : graph.approach.length;
    material.polygonOffset = true; material.polygonOffsetFactor = edge === graph.branches[1] ? 1 : 0; material.polygonOffsetUnits = 1;
    const mesh = new Mesh(geometry, inSpace ? spaceFloorMaterial(whole, graph.spec.halfWidth, time, from) : material); mesh.name = `road-edge:${edge.spec.id}`; mesh.receiveShadow = true;
    if (inSpace) { mesh.renderOrder = 1; materials.push(mesh.material); }
    group.add(mesh); geometries.push(geometry); materials.push(material);
    // Paint follows each actual road. It never creates a road between routes.
    const painted = new Float32Array((data.steps + 1) * 12), paintIndices: number[] = [];
    for (let i = 0; i <= data.steps; i++) {
      const f = edge.table.frameAt(i * edge.length / data.steps);
      for (const [j, lateral] of [-graph.spec.halfWidth + .06, -graph.spec.halfWidth + .12,
        graph.spec.halfWidth - .12, graph.spec.halfWidth - .06].entries()) {
        const p = f.p.clone().addScaled(f.side, lateral).addScaled(f.d, -.013);
        painted.set([p.x, p.y, p.z], i * 12 + j * 3);
      }
      if (i) for (const side of [0, 2]) {
        const k = i * 4 + side; paintIndices.push(k - 4, k - 3, k, k - 3, k + 1, k);
      }
    }
    const paintGeo = new BufferGeometry(); paintGeo.setAttribute('position', new BufferAttribute(painted, 3));
    paintGeo.setIndex(paintIndices); paintGeo.computeVertexNormals();
    const paintMat = new MeshStandardMaterial({ color: edge === graph.branches[0] ? 0x64d2e4 : edge === graph.branches[1] ? 0xf5b64d : 0xe2ddd1,
      roughness: .8, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const markings = new Mesh(paintGeo, paintMat); markings.name = `route-paint:${edge.spec.id}`;
    group.add(markings); geometries.push(paintGeo); materials.push(paintMat);
    const junctionRimScale=(s:number)=>{
      if(graph.branches.includes(edge)) {
        const other=graph.branches[edge===graph.branches[0]?1:0],p=other.table.frameAt(s/edge.length*other.length).p;
        return Math.max(0,Math.min(1,(edge.table.frameAt(s).p.distanceTo(p)-graph.spec.halfWidth*2-.68)/.5));
      }
      return Math.min(1,s/4,(edge.length-s)/4);
    };
    if(palette?.name==='desierto') {
      const steel=new MeshStandardMaterial({color:0x788080,metalness:.65,roughness:.4,side:DoubleSide});materials.push(steel);
      for(const side of [-1,1]) {
        const vertices:number[]=[],indices:number[]=[];
        for(let i=0;i<=data.steps;i++) {
          const s=i*edge.length/data.steps,f=edge.table.frameAt(s),lift=-.15+.26*junctionRimScale(s);
          for(const offset of [-.045,.045]) {const p=f.p.clone().addScaled(f.side,side*(graph.spec.halfWidth+.2)+offset).addScaled(f.d,-lift);vertices.push(p.x,p.y,p.z);}
          if(i){const k=i*2;indices.push(k-2,k,k-1,k-1,k,k+1);}
        }
        const geo=new BufferGeometry();geo.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3));geo.setIndex(indices);geo.computeVertexNormals();
        const rail=new Mesh(geo,steel);rail.name=`fork-steel-rail:${edge.spec.id}:${side}`;group.add(rail);geometries.push(geo);
      }
      const count=Math.ceil(edge.length/1.4),geo=new BoxGeometry(graph.spec.halfWidth*2+.9,.12,.24),wood=woodMaterial(0x5b412c,'bark');
      const sleepers=new InstancedMesh(geo,wood,count),matrix=new Matrix4(),q=new Quaternion(),basis=new Matrix4();sleepers.name=`fork-timber-sleepers:${edge.spec.id}`;
      for(let i=0;i<count;i++){const f=edge.table.frameAt((i+.5)/count*edge.length);
        basis.makeBasis(new Vector3(f.side.x,f.side.y,f.side.z),new Vector3(-f.d.x,-f.d.y,-f.d.z),new Vector3(f.t.x,f.t.y,f.t.z));q.setFromRotationMatrix(basis);
        sleepers.setMatrixAt(i,matrix.compose(new Vector3(f.p.x+f.d.x*.13,f.p.y+f.d.y*.13,f.p.z+f.d.z*.13),q,new Vector3(1,1,1)));}
      sleepers.instanceMatrix.needsUpdate=true;group.add(sleepers);geometries.push(geo);materials.push(wood);
    }
    if (palette?.name === 'jungla' || palette?.name==='magma') {
      // A hollowed half-log has the v2 flat running floor and rising cut rims.
      const shell: number[] = [], shellUvs: number[] = [], shellIndices: number[] = [];
      const section = [[-graph.spec.halfWidth, 0], [-graph.spec.halfWidth - .08, .14], [-graph.spec.halfWidth - .18, .65],
        [-graph.spec.halfWidth - .34, .65], [-graph.spec.halfWidth - .25, -.18],
        [graph.spec.halfWidth + .25, -.18], [graph.spec.halfWidth + .34, .65], [graph.spec.halfWidth + .18, .65],
        [graph.spec.halfWidth + .08, .14], [graph.spec.halfWidth, 0]];
      for (let i = 0; i <= data.steps; i++) {
        const s = i * edge.length / data.steps, f = edge.table.frameAt(s);
        const rimScale=junctionRimScale(s);
        section.forEach(([lateral, lift]) => {
          // No raised divider in the overlapping welded junction. The shell
          // stays below the running face until both branches have separated.
          const safeLift=lift>0?-.08+(lift+.08)*rimScale:Math.min(lift,-.008);
          const p = f.p.clone().addScaled(f.side, lateral).addScaled(f.d, -safeLift);
          shell.push(p.x, p.y, p.z); shellUvs.push(s, lateral);
        });
        if (i) for (let j = 0; j < section.length - 1; j++) {
          const k = i * section.length + j, a = k - section.length; shellIndices.push(a, k, a + 1, k, k + 1, a + 1);
        }
      }
      const barkGeo = new BufferGeometry(); barkGeo.setAttribute('position', new BufferAttribute(new Float32Array(shell), 3));
      barkGeo.setAttribute('uv', new BufferAttribute(new Float32Array(shellUvs), 2)); barkGeo.setIndex(shellIndices); barkGeo.computeVertexNormals();
      const barkMat = palette.name==='jungla'?woodMaterial(0x694428, 'bark'):rockTrackMaterial(), bark = new Mesh(barkGeo, barkMat);
      if(palette.name==='magma')barkMat.color.setHex(0x665a50);
      bark.name = `fork-${palette.name==='jungla'?'log-bark':'rock-shell'}:${edge.spec.id}`;
      group.add(bark); geometries.push(barkGeo); materials.push(barkMat);
    }
    if(palette?.kind==='orbit') {
      const positions:number[]=[],along:number[]=[],indices:number[]=[],radial=24,radius=graph.spec.halfWidth+.7;
      for(let i=0;i<=data.steps;i++) {
        const f=edge.table.frameAt(i*edge.length/data.steps);
        for(let j=0;j<=radial;j++){const angle=j/radial*Math.PI*2;
          const p=f.p.clone().addScaled(f.d,-1.5+Math.cos(angle)*radius).addScaled(f.side,Math.sin(angle)*radius);positions.push(p.x,p.y,p.z);along.push(i*edge.length/data.steps,j);
          if(i&&j){const k=i*(radial+1)+j,a=k-radial-1;indices.push(a-1,k-1,a,k-1,k,a);}}
      }
      const glassGeo=new BufferGeometry();glassGeo.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));glassGeo.setAttribute('uv',new BufferAttribute(new Float32Array(along),2));glassGeo.setIndex(indices);glassGeo.computeVertexNormals();
      const glassMat=inSpace?spaceGlassMaterial(whole,time,gain,from):new MeshStandardMaterial({color:palette.glass,transparent:true,opacity:palette.glassOpacity,depthWrite:false,side:DoubleSide,roughness:.3,metalness:.1});
      const glass=new Mesh(glassGeo,glassMat);glass.name=`graph-closed-glass:${edge.spec.id}`;group.add(glass);geometries.push(glassGeo);materials.push(glassMat);
    }
  }
  let disposed = false;
  return { group, space: inSpace ? { group, update: (now) => { time.value = now; }, setPreset: (preset) => { gain.value = preset === 'ligero' ? .5 : 1; } } : null, dispose: () => {
    if (disposed) return; disposed = true;
    group.traverse(object=>{if(object instanceof InstancedMesh)object.dispose();});
    group.removeFromParent(); group.clear(); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
  } };
}
