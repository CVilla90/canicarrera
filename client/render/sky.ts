/** Directional sunlight, horizon haze and quiet cloud layers in the existing dome. */
import { BackSide, Color, ShaderMaterial } from 'three';
import type { Palette } from '@shared/palette.ts';

export function skyMaterial(palette: Palette): ShaderMaterial {
  const enabled = { value: 1 };
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      uHigh: { value: new Color(palette.skyHigh) },
      uHorizon: { value: new Color(palette.background) },
      uSun: { value: new Color(palette.keyLight) },
      uCloud: { value: new Color(palette.background).lerp(new Color(0xe7edf2), palette.name === 'magma' ? .08 : .48) },
      uSkyDetail: enabled,
    },
    vertexShader: 'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uHigh, uHorizon, uSun, uCloud;
      uniform float uSkyDetail;
      float skyHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float skyNoise(vec2 p) {
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x),
          mix(skyHash(i+vec2(0,1)),skyHash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        vec3 d=normalize(vDir);
        float h=clamp(d.y,0.,1.);
        vec3 color=mix(uHorizon,uHigh,pow(h,.6));
        if(uSkyDetail>.5) {
          float sun=max(0.,dot(d,normalize(vec3(30.,60.,20.))));
          color+=uSun*(pow(sun,18.)*.065+pow(sun,180.)*.18);
          vec2 p=d.xz/max(.2,d.y+.18)*vec2(3.6,6.);
          float wisps=skyNoise(p)*.6+skyNoise(p*2.07+11.)*.27+skyNoise(p*4.1)*.13;
          float cloud=smoothstep(.54,.76,wisps)*smoothstep(.04,.28,h)*(1.-smoothstep(.75,1.,h));
          color=mix(color,uCloud,cloud*.42);
        }
        gl_FragColor=vec4(color,1.);
      }
    `,
  });
  material.userData.surfaceDetail = enabled;
  return material;
}
