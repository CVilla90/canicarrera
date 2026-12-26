/** Directional sunlight, horizon haze and quiet cloud layers in the existing dome. */
import { BackSide, Color, ShaderMaterial, Vector3 } from 'three';
import type { Palette } from '@shared/palette.ts';
import { worldLight } from './worldLight.ts';

/** Worlds with fair-weather clouds: how large, how many (0 to 1) and how solid. */
const CLOUDS: Partial<Record<Palette['name'], { scale: number; cover: number; strength: number }>> = {
  jungla: { scale: .95, cover: .5, strength: .92 }, desierto: { scale: 1.5, cover: .33, strength: .55 }, grandprix: { scale: 1.1, cover: .48, strength: .95 },
};

export function skyMaterial(palette: Palette): ShaderMaterial {
  const enabled = { value: 1 }, veil = { value: new Color() }, veiled = { value: 0 };
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      uHigh: { value: new Color(palette.skyHigh) },
      uHorizon: { value: new Color(palette.background) },
      uSun: { value: new Color(palette.keyLight) },
      uSunDirection: { value: new Vector3(...worldLight(palette.name, palette.kind === 'orbit').direction).normalize() },
      uCloud: { value: new Color(palette.background).lerp(new Color(0xe7edf2), palette.name === 'magma' ? .08 : .48) },
      uSkyDetail: enabled, uVeil: veil, uVeiled: veiled,
    },
    // Pinned to the far plane (z = w). A long course has a dome wider than the
    // camera can see, and without this the far plane cut a hole in the sky.
    vertexShader: 'varying vec3 vDir; void main(){vDir=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.0)).xyww;}',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uHigh, uHorizon, uSun, uCloud, uSunDirection;
      uniform float uSkyDetail, uVeiled; uniform vec3 uVeil;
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
          float sun=max(0.,dot(d,uSunDirection));
          color+=uSun*(pow(sun,18.)*.065+pow(sun,180.)*.18);
          vec2 p=d.xz/max(.2,d.y+.18)*vec2(3.6,6.);
          float wisps=skyNoise(p)*.6+skyNoise(p*2.07+11.)*.27+skyNoise(p*4.1)*.13;
          float cloud=smoothstep(.54,.76,wisps)*smoothstep(.04,.28,h)*(1.-smoothstep(.75,1.,h));
          color=mix(color,uCloud,cloud*.42);
          ${CLOUDS[palette.name] ? `
          // Clouds with a lit top and a grey belly, larger overhead and packed towards the horizon.
          vec2 cq=d.xz/max(.1,d.y+.1)*${CLOUDS[palette.name]!.scale.toFixed(2)}, away=uSunDirection.xz*.2;
          float puff=skyNoise(cq)*.5+skyNoise(cq*2.1+5.)*.26+skyNoise(cq*4.4+9.)*.15+skyNoise(cq*9.3)*.09;
          float beyond=skyNoise(cq+away)*.5+skyNoise((cq+away)*2.1+5.)*.26+skyNoise((cq+away)*4.4+9.)*.15;
          float mass=smoothstep(${(1 - CLOUDS[palette.name]!.cover).toFixed(2)},${(1.16 - CLOUDS[palette.name]!.cover).toFixed(2)},puff)*smoothstep(.015,.12,h), lit=clamp((puff-beyond)*3.4+.55,0.,1.);
          color=mix(color,mix(mix(uHigh,uHorizon,.55)*.86+.05,vec3(1.)*.9+uSun*.14,lit),mass*${CLOUDS[palette.name]!.strength.toFixed(2)});
          ` : ''}
          ${palette.name === 'glaciar' ? `
          // Polar evening: the sun is low, the light is rose and gold, and the first stars are out.
          float low=exp(-h*7.), towards=.5+.5*dot(normalize(d.xz+1e-4),normalize(uSunDirection.xz));
          color=mix(color,mix(vec3(.80,.50,.62),vec3(1.,.66,.40),towards),low*(.34+.42*towards));
          float cell=skyHash(floor(d.xz/max(.12,d.y)*70.)); color+=vec3(.9,.95,1.)*step(.9965,cell)*smoothstep(.3,.75,h)*.55;
          float bank=skyNoise(vec2(atan(d.z,d.x)*5.,h*26.))*.6+skyNoise(vec2(atan(d.z,d.x)*13.,h*48.))*.4;
          color=mix(color,mix(vec3(.55,.52,.68),vec3(1.,.72,.55),towards),smoothstep(.52,.74,bank)*smoothstep(.03,.1,h)*(1.-smoothstep(.2,.42,h))*.6);
          ` : ''}
          ${palette.name === 'magma' ? `
          // Heavy smoke, lit from underneath by a land on fire.
          vec2 q=d.xz/max(.12,d.y+.12)*1.5;
          float mass=skyNoise(q)*.5+skyNoise(q*2.03+7.)*.28+skyNoise(q*4.3+3.)*.14+skyNoise(q*9.1)*.08;
          float belly=skyNoise(q+vec2(.16,.1))*.5+skyNoise((q+vec2(.16,.1))*2.03+7.)*.28+skyNoise((q+vec2(.16,.1))*4.3+3.)*.14;
          float thick=smoothstep(.34,.72,mass);
          vec3 smokeTone=mix(vec3(.05,.026,.036),vec3(.23,.095,.072),clamp((mass-belly)*4.+.42,0.,1.));
          color=mix(color,smokeTone,thick*smoothstep(.02,.2,h)*.88);
          float ember=exp(-h*13.);
          color+=vec3(.36,.082,.018)*ember*(.45+.75*skyNoise(d.xz*2.2+vec2(4.,d.y*9.)))+vec3(.3,.05,.012)*exp(-h*4.2)*(1.-thick*.4)*.5;
          ` : ''}
        }
        // Weather draws in from the horizon and leaves the top of the sky for last.
        color=mix(color,uVeil*(1.-.35*h),clamp(uVeiled*1.6-h*.6,0.,1.));
        gl_FragColor=vec4(color,1.);
        // Low draws straight to the screen, where nothing else converts the colour.
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  material.userData.surfaceDetail = enabled; material.name = 'world-sky'; material.userData.veil = (tone: Color | undefined, amount: number): void => { if (tone) veil.value.copy(tone); veiled.value = tone ? amount : 0; };
  return material;
}
