/** Basalt texture on the existing half-channel: contact geometry stays intact. */
import { DoubleSide, MeshStandardMaterial } from 'three';

export function rockTrackMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0x887f78, roughness: .98, side: DoubleSide, envMapIntensity: .12 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vRockPosition;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockPosition = position;');
    shader.fragmentShader = 'varying vec3 vRockPosition;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = vRockPosition;
      float grain = sin(p.x*19.3+p.y*23.1+p.z*17.7)*sin(p.z*31.7-p.x*11.9);
      vec3 cells = fract(p*.71 + vec3(sin(p.z*.8),sin(p.x*.6),sin(p.y*.9))*.12);
      float seam = min(min(cells.x,1.-cells.x),min(min(cells.y,1.-cells.y),min(cells.z,1.-cells.z)));
      float crack = 1.-smoothstep(.008,.04,seam);
      float mineral = sin(p.x*1.7+p.z*2.1)*sin(p.y*2.6-p.x*1.1);
      diffuseColor.rgb *= .8 + .09*grain + .1*mineral;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.11,.09,.08), crack*.52);
    `);
  };
  material.customProgramCacheKey = () => 'half-channel-basalt-v1';
  return material;
}
