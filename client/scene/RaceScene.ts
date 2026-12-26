/**
 * The renderer.
 *
 * It owns three.js and nothing else. It does not decide who wins, how long the
 * race lasts, or what the track looks like — it reads a spec, drives a
 * `RaceSim`, and draws whatever the simulator says is true. That separation is
 * what makes a Blender path later a second consumer rather than a rewrite.
 *
 * Realtime playback and offline export call the same `update` + `draw` pair;
 * the only difference is where dt comes from.
 */
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  BackSide,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping,
  SRGBColorSpace,
  Texture,
  PCFShadowMap,
  type Material,
  type WebGLRenderTarget,
} from 'three';

/** Torus geometry points along +Z, so this is the axis every ring is aimed from. */
const FORWARD = new Vector3(0, 0, 1);

import { createRaceSim, RaceSim, type RacePhase } from '@shared/sim.ts';
import { GraphRaceSim } from '@shared/graphSim.ts';
import { createSimulation, isGraphRace, type PublicRaceSpec, type PublicGraphRaceSpec } from '@shared/publicRace.ts';
import { observeGraphRace, type GraphBattleGap } from '@shared/graphObservation.ts';
import type { TrackGraph } from '@shared/trackGraph.ts';
import { buildTrack, type Track } from '@shared/track.ts';
import { PHYSICS } from '@shared/spec.ts';
import { PALETTES, type Palette } from '@shared/palette.ts';
import { COSMETIC, stream } from '@shared/rng.ts';
import { clamp, Vec3 } from '@shared/vec3.ts';
import { SharedCurve } from './SharedCurve.ts';
import { buildGrandPrixRoad, buildGrandPrixVenue } from './GrandPrixWorld.ts';
import { buildGrandPrixLayout } from './GrandPrixLayout.ts';
import { buildRailwayRoad } from './RailwayWorld.ts';
import { buildLogTrack } from './LogTrackWorld.ts';
import { buildTrackFurniture as buildFurniture } from './TrackFurniture.ts';
import { rockTrackMaterial } from './RockTrackWorld.ts';
import { buildGraphRoad } from './GraphTrackPresentation.ts';
import { disposeNoiseVolume } from './SpaceSky.ts';
import { buildSpaceTrack, type SpaceTrack } from './SpaceTrack.ts';
import { buildGraphWorld } from './GraphWorld.ts';
import { buildDarkGraphTrack, buildDarkTrack, type DarkTrackParts } from './DarkTrack.ts';
import type { AirState } from './DarkForestAir.ts';
import { graphSceneryCourse } from './GraphWorldLayout.ts';
import { GraphPresentationTimeline, graphPresentationSample, type GraphPresentationSample } from './GraphPresentationTimeline.ts';
import { PresentationTimeline, presentationSample, type PresentationSample } from './PresentationTimeline.ts';
import { buildCameraPlan, shutterTimes } from './CameraDirector.ts';
import { sceneShotValidator, solidMeshes } from './VisibilityLayout.ts';
import { StaticVisibility } from './StaticVisibility.ts';
import { INTRO, PODIUM } from '@shared/ceremony.ts';
import { buildPodium, choosePodiumSite, stagePoint, type PodiumShow } from './Podium.ts';
import { buildIntroCard, type IntroCard } from './IntroCard.ts';
import { buildFinishLine } from './FinishLine.ts';
import type { Stage } from './Ceremony.ts';
import type { TrackFrame } from '@shared/curve.ts';
import { MarbleSet } from './Marbles.ts';
import { rivalFor } from './RivalRoster.ts';
import { buildIceEdge } from './IceEdge.ts';
import { buildWorld, buildChannelGeometry, CHANNEL_ARC, updateMotes, type WorldParts } from './World.ts';
import { buildLife, type Life } from './life/index.ts';
import { buildRoadThings, type RoadShow, type RoadSite, type Spot } from './life/RoadThings.ts';
import { PACK } from '@shared/packSim.ts';
import { rimPosition, roadPoint } from './TrackPresentation.ts';
import type { GroundHeightAt, SceneryCourse } from './WorldLayout.ts';
import { buildCharacters, updateCharacters, type CharacterCast } from './Characters.ts';
import { buildAttribution, type AttributionParts } from './Attribution.ts';
import { buildBroadcastOverlay, type BroadcastOverlay } from './BroadcastOverlay.ts';
import { STRINGS, type Lang } from '../i18n.ts';
import { PostFX, OVERLAY_LAYER } from '../render/PostFX.ts';
import { FrameWatch } from '../render/liveQuality.ts';
import { subPixel } from '../render/subPixel.ts';
import { MarbleProbes } from '../render/MarbleProbes.ts';
import { SunShadows, markShadowActors } from '../render/SunShadows.ts';
import { worldLight } from '../render/worldLight.ts';
import { buildEnvironment } from '../render/environment.ts';
import { improveSceneSurfaces, loadSceneSurfaces, setSurfaceDetail } from '../render/surfaceDetail.ts';
import { disposeNoiseTexture } from '../render/noiseTexture.ts';
import { disposeLeafAtlas } from '../render/leafAtlas.ts';
import { SceneryDetail } from './SceneryDetail.ts';
import type { CoverSite, Sightline } from './GroundCoverLayout.ts';
import { grandPrixCoverSite } from './GrandPrixCover.ts';
import { disposeSurfaceTextures } from '../render/surfaceTextures.ts';
import type { BillboardConfig } from '../billboard.ts';
import { presetById, DEFAULT_PRESET_ID, needsPostFX, type RenderPreset } from '../render/presets.ts';
import { affordableSamples, affordableSupersample, canAffordPostFX, deviceProfile, postFXBytes } from '../render/device.ts';

/** Exposure before any race is loaded; every world then sets its own. */
const DEFAULT_EXPOSURE = 1.15;

export interface StandingRow {
  id: number;
  name: string;
  color: string;
  /** 0-1 along the track. */
  progress: number;
  speed: number;
  finished: boolean;
  finishTime: number;
  place: number;
}

export interface SceneSnapshot {
  phase: RacePhase;
  raceTime: number;
  countdownLeft: number;
  standings: StandingRow[];
  leaderId: number;
  leaderColor: string;
  /** Name of the track section the leader is in, for the HUD. */
  section: string | null;
  /** Gap in metres between first and second. */
  battleGap: number | null;
  graphGap?: GraphBattleGap;
  /** What the picture shows: the race itself, or what surrounds it. */
  stage: Stage;
  /** True once the race and its podium are over and the page may cover the picture. */
  settled: boolean;
}

/** Where a marble is on the course the scenery was planned on. Both routes share the first one's stretch. */
function graphCourseS(graph: TrackGraph, marble: { edgeId: string; localS: number }): number {
  const start = graph.approach.length, branch = graph.branches.find((edge) => edge.spec.id === marble.edgeId);
  if (branch) return start + marble.localS / branch.length * graph.branches[0].length;
  if (marble.edgeId === graph.approach.spec.id) return marble.localS;
  let offset = 0; for (const edge of graph.edges.values()) { if (edge === graph.exit) break; offset += edge.length; }
  return offset + marble.localS;
}

export class RaceScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;

  sim: RaceSim | GraphRaceSim | null = null;
  track: Track | null = null;
  graph: TrackGraph | null = null;
  spec: PublicRaceSpec | null = null;

  /**
   * Pushed to the HUD, at most 10 times a second, from inside the frame loop.
   *
   * Not a `setInterval` on the React side: browsers throttle timers hard in
   * background tabs, so a polled HUD drifts out of sync with the canvas — and
   * during an export, where there is no rAF at all, it would freeze outright.
   */
  onSnapshot: ((snapshot: SceneSnapshot) => void) | null = null;
  private lastSnapshotAt = 0;

  /**
   * Fired when the GPU takes the drawing context away, and again when it comes
   * back.
   *
   * This is the single most valuable listener in the file. Without it a lost
   * context is a permanently frozen canvas — the page looks alive, the HUD keeps
   * updating from the sim, and nothing ever draws again. That is precisely what
   * "it got stuck" describes, and it is common on iOS Safari, which drops
   * contexts under memory pressure rather than crashing the tab.
   */
  onContextChange: ((state: 'lost' | 'restored') => void) | null = null;
  private contextLost = false;

  private trackGroup: Group | null = null;
  private marbleMeshes: Mesh[] = [];
  private marbles: MarbleSet | null = null;
  timeline: PresentationTimeline | GraphPresentationTimeline | null = null;
  presentationBuildMs = 0;
  cameraPlanBuildMs = 0;
  private visualSample: PresentationSample | null = null;
  private graphSample: GraphPresentationSample | null = null;
  private starField: Points | null = null;
  private world: WorldParts | null = null;
  private grandPrix: ReturnType<typeof buildGrandPrixVenue> | null = null;
  private cast: CharacterCast | null = null;
  private attribution: AttributionParts | null = null;
  private broadcast: BroadcastOverlay | null = null;
  private broadcastPreview = false;
  private broadcastLanguage: Lang = 'es';
  private billboard: BillboardConfig | null = null;
  private podium: PodiumShow | null = null;
  private introCard: IntroCard | null = null;
  private introWanted = false;
  /** Seconds of introduction still to play before the simulation starts to move. */
  private introLeft = 0;
  private confetti: { points: Points; vel: Vector3[]; initial: Float32Array } | null = null;
  private accumulator = 0;
  private rafId = 0;
  private running = false;
  private lastFrameTime = 0;

  private readonly tmpVec = new Vector3();

  // ------------------------------------------------------------ quality

  /**
   * Visual quality only. Nothing here reaches the simulator — `setRenderPreset`
   * cannot change who wins, so the same seed is the same race at every setting
   * and share links stay honest.
   */
  private preset: RenderPreset = presetById(DEFAULT_PRESET_ID);
  private postFX: PostFX | null = null;
  private readonly postFXAvailable: boolean;
  private envTarget: WebGLRenderTarget | null = null;
  private tubeMaterial: MeshStandardMaterial | null = null;
  /**
   * Env-map strength the CURRENT track surface wants.
   *
   * Stored rather than hardcoded in `setRenderPreset`, which used to reset it
   * to the glass tube's value and silently over-lit every channel world.
   */
  private tubeEnvBase = 1.1;

  /** Sub-frames averaged per output frame. 1 during live playback, always. */
  private subFrames = 1;
  private exporting = false;
  /** Output size in device pixels, tracked so PostFX can be resized with it. */
  private outputWidth = 1;
  private outputHeight = 1;

  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      // Needed so the exporter can lift a frame out of the canvas after the
      // event loop has had a chance to composite. Costs a little bandwidth;
      // buys a pipeline that cannot silently produce black video.
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    // Capped by the device, not by a constant. A phone reporting ratio 3 would
    // otherwise render a full-screen canvas at nine times the pixels of 1x —
    // and, because of `preserveDrawingBuffer` above, hold two of them.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, deviceProfile().maxPixelRatio));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = DEFAULT_EXPOSURE;
    // Each sun decides for itself when its map is stale; see `SunShadows`.
    this.renderer.shadowMap.type = PCFShadowMap;

    // Probed once, at construction. Everything above Ligero needs to render
    // into a half-float target, and on a GPU that cannot, the presets are not
    // "slow" — they are black. Better to know now and never offer them.
    this.postFXAvailable = PostFX.isSupported(this.renderer);

    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.camera = new PerspectiveCamera(58, 16 / 9, 0.1, 900);
    this.camera.layers.enable(OVERLAY_LAYER);
    this.scene.add(this.camera);
  }

  /**
   * The browser is taking the context away.
   *
   * `preventDefault` is mandatory — without it the context is gone for good and
   * `webglcontextrestored` never fires, which is the difference between a
   * two-second interruption and a page the user has to reload by hand.
   */
  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.stop();
    this.onContextChange?.('lost');
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    // Every GPU-side object died with the context: textures, buffers, programs,
    // the environment cubemap, the post-processing targets. Rebuilding the race
    // from its spec is both the simplest and the only correct response — and it
    // is cheap precisely because a race IS its spec.
    const spec = this.spec;
    const billboard = this.billboard;
    this.postFX?.dispose();
    this.postFX = null;
    if (spec) {
      try {
        this.load(spec, { billboard });
      } catch {
        // Nothing more to try. The UI still has its own message up.
      }
    }
    this.onContextChange?.('restored');
  };

  get isContextLost(): boolean {
    return this.contextLost;
  }

  // -------------------------------------------------------------- quality

  get supportsPostFX(): boolean {
    return this.postFXAvailable;
  }

  get renderPreset(): RenderPreset {
    return this.preset;
  }

  /** Bounded cost class; unrelated worlds cannot reuse a stale GP measurement. */
  get workloadKey(): string {
    return [this.spec?.version,this.spec?.palette,this.spec?.archetype,Math.ceil((this.track?.total??this.graph?.finishProgress??0)/150),this.billboard?1:0].join(':');
  }

  /**
   * Swaps the visual preset. Safe at any time, including mid-race — it rebuilds
   * materials and buffers but never touches `sim`, so the race carries on from
   * exactly where it was.
   */
  setRenderPreset(preset: RenderPreset): void {
    const effective = this.postFXAvailable ? preset : presetById('ligero');
    const changed = effective.id !== this.preset.id;
    this.preset = effective;
    if (!changed) return;
    this.frameWatch.reset();

    this.syncEnvironment();
    this.syncMarbleMaterials();
    this.world?.setPreset?.(effective.id);
    this.syncSpace();
    this.spaceTrack?.setPreset(effective.id);
    this.darkTrack?.setPreset(effective.id);
    // Creatures are modelled for one level of detail; the same race always gives the same ones.
    if (this.life && effective.detail !== this.lifeDetail) this.lifeAgain?.();
    this.scenery?.setDetail(effective.detail);
    this.syncSurfaces();
    this.syncOverlayLayer();
    this.syncSunShadows();
    this.syncPostFX();
    if (this.tubeMaterial) {
      this.tubeMaterial.envMapIntensity = effective.env ? this.tubeEnvBase : 0;
    }
    if (this.running) void this.warmUp();
  }

  /**
   * Enters offline render mode: sub-frame accumulation on, supersampled buffers
   * allocated. `subFrames` comes from the preset but is passed explicitly so the
   * benchmark can force 1 and measure a clean baseline.
   */
  beginExportRender(subFrames: number): void {
    this.exporting = true;
    this.subFrames = Math.max(1, Math.round(subFrames));
    this.syncPostFX();
  }

  endExportRender(): void {
    this.exporting = false;
    this.subFrames = 1;
    if (this.broadcast && !this.broadcastPreview) this.broadcast.group.visible = false;
    this.syncPostFX();
  }

  /** Creates, reconfigures or tears down the post pipeline for the current mode. */
  private syncPostFX(): void {
    // Two independent questions, and until this line only the first was asked.
    // `postFXAvailable` is about GPU *capability* — can it render into a
    // half-float target at all. `canAffordPostFX` is about *capacity* — is there
    // room for the targets at this size. A phone answers yes to the first and,
    // at export resolutions, no to the second; believing the first alone is how
    // a tab gets reloaded mid-export.
    const wanted =
      this.postFXAvailable &&
      needsPostFX(this.preset, this.exporting) &&
      canAffordPostFX(this.outputWidth, this.outputHeight);
    if (!wanted) {
      this.postFX?.dispose();
      this.postFX = null;
      return;
    }
    if (!this.postFX) {
      this.postFX = new PostFX(this.renderer, this.outputWidth, this.outputHeight);
    }
    // Supersampling is an export-only luxury: in realtime the browser is already
    // applying devicePixelRatio and doubling on top of that would drop a phone
    // to single-digit frame rates for a preview nobody keeps.
    //
    // And even offline it is capped by what fits. Dropping 2x to 1x costs a
    // little edge softness; allocating a 3840x2160 half-float pair on a phone
    // costs the whole tab.
    const budget = deviceProfile().postFXBudget;
    // Depth effects are the first thing to go when memory is short: losing them
    // costs some depth in the picture, losing the pipeline costs all of it.
    const effects = this.preset.screenEffects &&
      postFXBytes(this.outputWidth, this.outputHeight, 1, { screenEffects: true }) <= budget;
    const supersample = this.exporting
      ? affordableSupersample(this.outputWidth, this.outputHeight, this.preset.supersample, budget, { screenEffects: effects })
      : 1;
    const samples = Math.min(this.renderer.capabilities.maxSamples,
      affordableSamples(this.outputWidth, this.outputHeight, supersample,
        // Four shifted draws times two samples is already eight per pixel.
        this.exporting && this.subFrames >= 4 ? Math.min(2, this.preset.msaa) : this.preset.msaa, budget, effects));
    this.postFX.configure({
      bloom: this.preset.bloom,
      bloomStrength: 0.55,
      // Whatever the current world asked for. PostFX owns tone mapping when it
      // is active, so this MUST track `renderer.toneMappingExposure` or the
      // same world grades differently with bloom on and off.
      exposure: this.renderer.toneMappingExposure,
      supersample,
      samples,
      effects,
    });
    this.postFX.setSize(this.outputWidth, this.outputHeight);
  }

  private syncEnvironment(): void {
    if (!this.spec) return;
    if (this.preset.env) {
      if (!this.envTarget) {
        const built = buildEnvironment(this.renderer, PALETTES[this.spec.palette]);
        this.envTarget = built.target;
        this.scene.environment = built.texture;
      }
    } else if (this.envTarget) {
      this.scene.environment = null;
      this.envTarget.dispose();
      this.envTarget = null;
    }
  }

  /**
   * Marbles are the subject of every shot, so they get the one genuinely
   * expensive material in the scene at the higher presets: clearcoat over a
   * near-mirror base, which is what makes a sphere read as polished glass
   * rather than as a coloured ball.
   */
  private syncMarbleMaterials(): void {
    this.marbles?.setPreset(this.preset);
  }

  // -------------------------------------------------------------- lifecycle

  /** Swaps in a new race. Safe to call repeatedly; disposes the previous one. */
  load(spec: PublicRaceSpec, options: { billboard?: BillboardConfig | null; intro?: boolean } = {}): void {
    this.disposeRace();
    this.introWanted = options.intro ?? this.introWanted;
    this.spec = spec;
    this.billboard = options.billboard ?? null;
    if (isGraphRace(spec)) { this.loadGraph(spec); this.syncIntro(); return; }
    this.track = buildTrack(spec.track);
    this.sim = createRaceSim(spec, this.track);
    const presentationStarted = performance.now();
    this.timeline = new PresentationTimeline(spec, this.track);
    this.presentationBuildMs = performance.now() - presentationStarted;
    this.visualSample = presentationSample(spec.marbles.length);
    this.accumulator = 0;

    const palette = PALETTES[spec.palette];
    this.scene.background = new Color(palette.background);
    this.scene.fog = new Fog(palette.background, palette.fogNear, palette.fogFar);
    this.camera.far = palette.kind === 'orbit' ? 6000 : 900;
    this.camera.updateProjectionMatrix();
    // Set BEFORE syncPostFX below, which copies it into the composite pass.
    this.renderer.toneMappingExposure = palette.exposure;

    this.buildLights();
    // Before the meshes: the environment map is what their materials sample,
    // and building it first means no frame is ever drawn with it missing.
    this.syncEnvironment();
    const grandPrixLayout=spec.palette==='grandprix'?buildGrandPrixLayout(this.track,spec):undefined;
    this.world = buildWorld(palette, this.track, spec.seed, {
      billboards: this.billboard !== null,
      grandPrix:grandPrixLayout,
      preset:this.preset.id,
    });
    this.scene.add(this.world.group);
    this.attribution = buildAttribution(
      this.world.attribution,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.billboard,
    );
    this.scene.add(this.attribution.billboards);
    this.camera.add(this.attribution.endCard);
    this.attribution.resize(this.camera.aspect);
    this.broadcast = buildBroadcastOverlay(spec);
    this.broadcast.setLanguage(this.broadcastLanguage);
    this.camera.add(this.broadcast.group);
    this.broadcast.resize(this.camera.aspect, this.camera.fov);
    // Keyed on the race seed, so the same link puts the same penguin on the
    // same rock — and on a cosmetic stream, so adding one cannot move a marble.
    if(grandPrixLayout) {
      this.grandPrix=buildGrandPrixVenue(this.track,spec,grandPrixLayout);
      this.scene.add(this.grandPrix.group);
    } else if (!this.world.dark) {
    this.cast = buildCharacters(palette, this.track, spec.seed, {
      propExclusions:this.world.characterReservations,
      exclusions: [
        ...(this.world.setPiece ? [this.world.setPiece.spectatorExclusion] : []),
        ...(this.world.water ? [this.world.water.arcExclusion] : []),
        ...this.world.attribution.spectatorExclusions,
      ],
    });
    this.scene.add(this.cast.group);
    }
    this.buildStars();
    this.buildTrackMesh();
    this.buildMarbles();
    this.syncOverlayLayer();
    const roots = [this.world.group, this.trackGroup!, this.attribution.billboards];
    if (this.grandPrix) roots.push(this.grandPrix.group);
    if (this.cast) roots.push(this.cast.group);
    const planStarted = performance.now();
    const sights = new StaticVisibility(solidMeshes(roots));
    this.buildPodiumFor(this.track.table.frameAt(this.track.finishS), sights);
    this.timeline.plan = buildCameraPlan(this.timeline, sceneShotValidator(this.timeline, roots,
      this.world.setPiece ? [this.world.setPiece.spectatorExclusion] : [], sights), this.world.water);
    this.cameraPlanBuildMs = performance.now() - planStarted;
    // After the plan: shots are chosen against the same scene on every tier.
    if (this.world.dark) { this.world.setPreset?.(this.preset.id); this.darkTrack?.setPreset(this.preset.id); }
    if (this.world.space) this.world.setPreset?.(this.preset.id);
    this.syncSpace();
    const site = grandPrixLayout ? grandPrixCoverSite(this.track, grandPrixLayout) : this.world.coverSite;
    this.buildLifeFor(this.track, site?.groundAt);
    this.buildScenery(palette, site);
    this.syncPostFX();
    this.syncIntro();
    this.updateVisuals(0);
  }

  // -------------------------------------------------------------- living things

  private life: Life | null = null;
  /** Names the events to show instead of the race's own draw: for filming and for tests. */
  wantedEvents: readonly string[] | null = null;
  get happenings(): readonly { id: string; from: number; to: number }[] { return this.life?.planned ?? []; }

  /** Animals, landmarks and events. Built last: they adapt to the race and its cameras, never the other way round. */
  private buildLifeFor(course: SceneryCourse, groundAt: GroundHeightAt | undefined): void {
    const timeline = this.timeline, spec = this.spec, world = this.world; if (!timeline || !spec || !world || !groundAt) return;
    const graph = timeline instanceof GraphPresentationTimeline, style = PALETTES[spec.palette].trackStyle, plain = graph ? null : presentationSample(spec.marbles.length), split = graph ? graphPresentationSample(spec as PublicGraphRaceSpec) : null, point = new Vec3();
    const look = (time: number): void => { if (timeline instanceof GraphPresentationTimeline) timeline.sample(time, 16 / 9, split!); else timeline.sample(time, 16 / 9, plain!); };
    this.life = buildLife({
      seed: spec.seed, world: spec.palette, course, groundAt, detail: this.preset.detail,
      reserved: [...(world.characterReservations ?? []), ...(world.coverSite?.exclusions ?? []), ...(this.cast?.instances.map((one) => ({ points: [{ x: one.group.position.x, z: one.group.position.z }], radius: 2.2 })) ?? [])],
      endTime: timeline.summary.endTime, firstHome: timeline.firstFinishTime, podiumAt: timeline.podiumAt,
      view: (time) => { look(time); const s = (split ?? plain)!; return { position: s.camera.position.clone(), quaternion: s.camera.quaternion.clone(), fov: s.fov, steady: s.shotId.startsWith('chase') }; },
      leader: (time) => { look(time); return split ? split.marbles.find((m) => m.id === split.standings[0])!.position.clone() : plain!.marbles[plain!.standings[0]].position.clone(); },
      rim: (s, side, out = new Vector3()) => {
        const f = course.table.frameAt(s); if (graph) { const wide = this.graph!.spec.halfWidth + .1; point.set(f.p.x, f.p.y, f.p.z).addScaled(f.side, side * wide).addScaled(f.d, -.35); } else rimPosition(style, f, this.track!.tubeRadius, side, point);
        return out.set(point.x, point.y, point.z);
      },
      water: world.water, magma: world.magma, lakes: [...(world.lavaLake ? [world.lavaLake] : []), ...(world.lavaPonds ?? [])],
      covered: [...(world.setPiece ? [world.setPiece.spectatorExclusion] : []), ...(world.water ? [world.water.arcExclusion] : [])],
    }, this.wantedEvents ?? undefined);
    if (this.life) this.scene.add(this.life.group);
    this.buildRoadShow();
    this.skyVeil = null; this.scene.traverse((object) => { const material = (object as Mesh).material as Material | undefined; if (material?.name === 'world-sky') this.skyVeil = material.userData.veil; });
    this.lifeDetail = this.preset.detail; this.lifeAgain = () => { this.disposeLife(); this.buildLifeFor(course, groundAt); };
  }
  /** Patches, pits and sparks, read from the race that was already simulated. */
  private buildRoadShow(): void {
    const timeline = this.timeline!, spec = this.spec!, track = this.track, graph = timeline instanceof GraphPresentationTimeline ? this.graph : null, style = PALETTES[spec.palette].trackStyle, spot = (p: Vec3, right: Vec3, up: Vec3, forward: Vec3): Spot => ({ p: new Vector3(p.x, p.y, p.z), right: new Vector3(right.x, right.y, right.z), up: new Vector3(up.x, up.y, up.z), forward: new Vector3(forward.x, forward.y, forward.z) });
    const offset = track ? track.tubeRadius - PHYSICS.marbleRadius - .05 : 0, edgeRoom = graph ? graph.spec.halfWidth - PHYSICS.marbleRadius - .05 : 1, plain = graph ? null : presentationSample(spec.marbles.length), split = graph ? graphPresentationSample(spec as PublicGraphRaceSpec) : null;
    const beside = (s: number, metres: number, lift: number): Spot => { const f = track!.table.frameAt(s); return spot(roadPoint(f, track!.tubeRadius, metres, lift), f.side, f.d.clone().scale(-1), f.t); };
    this.road = buildRoadThings({
      race: spec, detail: this.preset.detail, events: timeline.summary.events as RoadSite['events'], endTime: timeline.summary.endTime, beside,
      spot: (edge, s, across, lift) => {
        if (graph) { const f = graph.edges.get(edge!)!.table.frameAt(s); return spot(f.p.clone().addScaled(f.side, across * edgeRoom).addScaled(f.d, -lift), f.side, f.d.clone().scale(-1), f.t); }
        if (style === 'road') return beside(s, across * PACK.maxAngle * offset, lift);
        const f = track!.table.frameAt(s), a = across * PACK.maxAngle, out = f.d.clone().scale(Math.cos(a)).addScaled(f.side, Math.sin(a)), r = track!.tubeRadius - lift;
        return spot(f.p.clone().addScaled(out, r), f.side.clone().scale(Math.cos(a)).addScaled(f.d, -Math.sin(a)), out.clone().scale(-1), f.t);
      },
      at: (time) => {
        if (timeline instanceof GraphPresentationTimeline) { timeline.sample(time, 16 / 9, split!); return split!.marbles.map((m) => ({ id: m.id, edge: m.edgeId, s: m.localS, across: m.lateral / edgeRoom, position: m.position.clone() })); }
        timeline.sample(time, 16 / 9, plain!); return plain!.marbles.map((m, id) => ({ id, s: m.s, across: m.lateral / offset / PACK.maxAngle, position: m.position.clone() }));
      },
    });
    if (this.road) this.scene.add(this.road.group);
  }
  private road: RoadShow | null = null;
  private lifeDetail = -1;
  private lifeAgain: (() => void) | null = null;

  private disposeLife(): void { this.lifeAgain = null; if (this.road) { this.scene.remove(this.road.group); this.road.dispose(); this.road = null; } if (!this.life) return; this.scene.remove(this.life.group); this.life.dispose(); this.life = null; }

  /** After the light of the frame is set: what the living world does to it. */
  private updateLife(time: number, pack: Vector3, party: number): void {
    this.road?.update(time);
    const life = this.life; if (!life) return;
    life.update(time, pack, party, this.camera.position);
    if (life.wet) this.marbles?.setWet(life.wet(time));
    const weather = life.weather?.(time); if (!weather || !this.lightGroup) return;
    this.skyVeil?.(weather.tint, weather.sky ?? weather.fog);
    const { dim, flash = 0, fog, tint, near, far } = weather, base = this.baseLight, palette = PALETTES[this.spec!.palette];
    (this.lightGroup.getObjectByName('world-key-light') as DirectionalLight).intensity = base.sun * dim;
    const sky = this.lightGroup.getObjectByName('world-sky-light') as HemisphereLight; sky.intensity = base.sky * (.35 + .65 * dim) + flash * 1.6; sky.color.setHex(palette.fillLight).lerp(this.flare, Math.min(1, flash)); sky.groundColor.setHex(palette.groundLight).lerp(this.flare, Math.min(1, flash));
    const air = this.scene.fog as Fog; air.color.setHex(palette.background); air.near = palette.fogNear; air.far = palette.fogFar; if (tint) air.color.lerp(tint, fog); if (near !== undefined) air.near += (near - air.near) * fog; if (far !== undefined) air.far += (far - air.far) * fog;
    life.horizon?.userData.weather(air.color, Math.min(.92, (weather.sky ?? fog) * .8));
  }
  private readonly flare = new Color(0xff8a3c);
  private skyVeil: ((tone: Color | undefined, amount: number) => void) | null = null;

  // -------------------------------------------------------------- before and after the race

  /** New races end on a podium; older links end at the finish line, as they always did. */
  private buildPodiumFor(finish: TrackFrame, sights: StaticVisibility): void {
    const timeline = this.timeline!;
    if (!Number.isFinite(timeline.podiumAt)) return;
    const palette = PALETTES[this.spec!.palette], sun = this.world?.space?.sun;
    if (sun) this.sunFrom.copy(sun).sub(this.sunFrom.set(finish.p.x, finish.p.y, finish.p.z)); else this.sunFrom.fromArray(worldLight(palette.name, palette.kind === 'orbit').direction);
    timeline.podium = choosePodiumSite(finish, (from, to) => sights.blocked(from, to), this.sunFrom);
    this.podium = buildPodium(this.spec!, timeline.summary.finishOrder.map((m) => m.id), palette, timeline.podium);
    this.scene.add(this.podium.group);
  }

  /** Seconds the picture runs before the countdown. */
  get lead(): number { return this.timeline?.lead ?? 0; }
  /** Position in the race the picture shows now: negative during the introduction. */
  get clock(): number { return (this.sim?.time ?? 0) - this.introLeft; }
  /** Length of the whole video. */
  get videoSeconds(): number { return (this.timeline?.summary.videoDuration ?? 0) + this.lead; }

  /** Turns the "pick your marble" introduction on or off and goes back to the start. */
  setIntro(wanted: boolean): void {
    if (wanted === this.introWanted) return;
    this.introWanted = wanted; this.syncIntro(); this.restart();
  }

  /** Jumps to whatever comes next: the start, the podium, or the end of it. */
  skipAhead(): void {
    const sim = this.sim; if (!sim) return;
    if (this.introLeft > 0) { this.introLeft = 0; return; }
    let guard = 40000;
    const over = (): boolean => sim.phase === 'finished', podium = over();
    while ((podium ? !this.stageNow().settled : !over()) && guard-- > 0) sim.step();
  }

  private syncIntro(): void {
    if (!this.timeline || !this.spec) return;
    this.timeline.lead = this.introWanted ? INTRO.seconds : 0; this.introLeft = this.timeline.lead;
    if (this.introWanted && !this.introCard) {
      this.introCard = buildIntroCard(this.spec, this.spec.marbles.map((m) => m.id).sort((a, b) => a - b));
      this.introCard.setLanguage(this.broadcastLanguage); this.camera.add(this.introCard.group); this.syncOverlayLayer();
    }
  }

  private readonly watched = new Vector3();
  /** The point the crowd looks at: the marbles, those in front counting most. Never jumps when the lead changes. */
  private watch(marbles: readonly { position: Vector3 }[], along: readonly number[]): Vector3 {
    const first = Math.max(...along); let total = 0; this.watched.set(0, 0, 0);
    marbles.forEach((marble, row) => { const weight = Math.exp((along[row] - first) / 4); total += weight; this.watched.addScaledVector(marble.position, weight); });
    return this.watched.multiplyScalar(1 / total);
  }

  /** Where the light that travels with the race stands: between the camera and the podium once they are up there. */
  private lit(stage: Stage, subjects: readonly Vector3[]): readonly Vector3[] {
    return stage === 'podium' && this.podium ? [stagePoint(this.podium.site, new Vector3(0, 3, 4.6))] : subjects;
  }

  /** How much everybody celebrates, from 0 to 1. */
  private partyAt(time: number, stage: Stage, stageAge: number): number {
    if (stage === 'podium') return clamp(.6 + stageAge, 0, 1);
    return .6 * clamp((time - (this.timeline?.firstFinishTime ?? Infinity)) / 1.2, 0, 1);
  }

  /** Stage, cards and shadows that only exist outside the race. Shared by both kinds of course. */
  private updateCeremony(time: number, stage: Stage, stageAge: number): void {
    this.podium?.update(stage === 'podium' ? stageAge : -1);
    this.introCard?.resize(this.camera.aspect, this.camera.fov); this.introCard?.update(stageAge, stage === 'intro');
    this.marbles?.setGrounded(stage === 'race');
    const timeline = this.timeline!, card = timeline.podium ? timeline.summary.endTime + PODIUM.card : timeline.summary.endTime;
    this.attribution?.update(time, card, this.sim!.phase === 'finished');
  }

  /** Rewinds to the grid without rebuilding geometry — used before an export. */
  private loadGraph(spec:PublicGraphRaceSpec):void {
    this.sim=createSimulation(spec);
    const started=performance.now(),timeline=new GraphPresentationTimeline(spec);
    this.timeline=timeline;this.graph=timeline.graph;this.graphSample=graphPresentationSample(spec);
    this.presentationBuildMs=performance.now()-started;this.cameraPlanBuildMs=0;this.accumulator=0;
    const palette=PALETTES[spec.palette];this.scene.background=new Color(palette.background);
    this.scene.fog=new Fog(palette.background,palette.fogNear,palette.fogFar);
    this.camera.far=palette.kind==='orbit'?6000:900;this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure=palette.exposure;this.buildLights();this.syncEnvironment();
    this.world=buildGraphWorld(this.graph,palette,spec.seed,this.preset.id,this.billboard!==null,this.sightlines());
    this.scene.add(this.world.group);
    if(palette.name==='magma') {
      this.cast=buildCharacters(palette,graphSceneryCourse(this.graph),spec.seed,{
        exclusions:this.world.attribution.spectatorExclusions,
        propExclusions:this.world.characterReservations,
      });
      this.scene.add(this.cast.group);
    }
    this.attribution=buildAttribution(this.world.attribution,this.renderer.capabilities.getMaxAnisotropy(),this.billboard);
    this.scene.add(this.attribution.billboards);this.camera.add(this.attribution.endCard);this.attribution.resize(this.camera.aspect);
    this.broadcast=buildBroadcastOverlay(spec);this.broadcast.setLanguage(this.broadcastLanguage);this.camera.add(this.broadcast.group);
    if(this.world.space) this.world.setPreset?.(this.preset.id);
    this.syncSpace();
    if(this.world.dark) {this.darkTrack=buildDarkGraphTrack(this.graph,this.world.dark.forest);this.darkTrack.setPreset(this.preset.id);this.world.setPreset?.(this.preset.id);}
    const plain=this.darkTrack?null:buildGraphRoad(this.graph,palette),road=this.darkTrack??plain!;this.trackGroup=road.group;
    this.spaceTrack=plain?.space??null;this.spaceTrack?.setPreset(this.preset.id);
    for(const [name,edge,s,color] of [
      ['graph-grid',this.graph.approach,3,palette.ringA],
    ] as const) {
      const f=edge.table.frameAt(s),arch=new Mesh(new TorusGeometry(this.graph.spec.halfWidth+.5,.1,8,48),new MeshBasicMaterial({color}));
      arch.name=name;arch.position.set(f.p.x-f.d.x*.45,f.p.y-f.d.y*.45,f.p.z-f.d.z*.45);
      arch.quaternion.setFromUnitVectors(FORWARD,new Vector3(f.t.x,f.t.y,f.t.z));road.group.add(arch);
    }
    const exit=this.graph.exit,line=this.graph.finishLocalS,wide=this.graph.spec.halfWidth;
    road.group.add(buildFinishLine({frame:exit.table.frameAt(line),radius:wide+.5,colors:[palette.ringA,palette.ringB],surface:(across,along,lift)=>{
      const f=exit.table.frameAt(line+along);return f.p.clone().addScaled(f.side,across*(wide-.02)).addScaled(f.d,-lift);
    }}));
    this.scene.add(road.group);
    this.buildPodiumFor(exit.table.frameAt(line),new StaticVisibility(solidMeshes([this.world.group,road.group,...(this.cast?[this.cast.group]:[])])));
    this.probes??=new MarbleProbes(this.renderer);
    this.marbles=new MarbleSet(spec,this.preset,'road',this.probes.uniforms);this.marbleMeshes=this.marbles.meshes;
    this.scene.add(this.marbles.group);
    this.syncOverlayLayer();
    this.buildLifeFor(graphSceneryCourse(this.graph), this.world.coverSite?.groundAt);
    this.buildScenery(palette, this.world.coverSite);
    this.syncPostFX();this.updateVisuals(0);
  }

  private updateGraphVisuals(time:number):void {
    if(!(this.timeline instanceof GraphPresentationTimeline)||!(this.sim instanceof GraphRaceSim)||!this.graphSample||!this.graph)return;
    this.updateProbes(time);
    const graph=this.graph,sample=this.timeline.sample(time,this.camera.aspect,this.graphSample);
    sample.marbles.forEach((pose,row)=>{this.marbleMeshes[row].position.copy(pose.position);this.marbleMeshes[row].quaternion.copy(pose.quaternion);});
    this.marbles?.updateGraphContacts(sample.marbles,this.graph);
    this.camera.position.copy(sample.camera.position);this.camera.quaternion.copy(sample.camera.quaternion);
    if(this.camera.fov!==sample.fov){this.camera.fov=sample.fov;this.camera.updateProjectionMatrix();}
    const observation=observeGraphRace(this.sim),gap=observation.battleGap;
    const caption=gap.kind==='split'?STRINGS[this.broadcastLanguage]['hud.splitGap']:gap.kind==='metres'?`${STRINGS[this.broadcastLanguage]['hud.gap']} ${gap.metres.toFixed(1)} m`:undefined;
    this.broadcast?.resize(this.camera.aspect,this.camera.fov);this.broadcast?.update(sample.time,sample,this.timeline,this.broadcastPreview||this.exporting,caption,this.lead);
    const ambient=sample.time+this.lead,pack=this.watch(sample.marbles,sample.marbles.map(m=>m.progress)),party=this.partyAt(sample.time,sample.stage,sample.stageAge);
    if(this.world?.motes)updateMotes(this.world.motes,ambient,this.camera.position);
    this.updateScenery(ambient);
    const leaders=sample.standings.slice(0,sample.stage==='podium'?3:2).map(id=>sample.marbles.find(m=>m.id===id)!);
    this.updateAir(ambient,leaders.map(m=>graphCourseS(graph,m)),this.lit(sample.stage,leaders.map(m=>m.position)),party);
    this.world?.updateSpace?.(ambient,this.camera.position,pack,party);this.spaceTrack?.update(ambient);
    if(this.cast) {
      const leader=sample.marbles.find(m=>m.id===sample.standings[0])!;
      let physicalS=leader.localS;
      for(const edge of this.graph.edges.values()){if(edge.spec.id===leader.edgeId)break;physicalS+=edge.length;}
      updateCharacters(this.cast,ambient,physicalS,pack,party);
    }
    this.updateLife(sample.time,pack,party);this.updateCeremony(sample.time,sample.stage,sample.stageAge);this.updateConfetti(sample.time);
    this.updateLighting(sample.shotId, leaders.map(m => m.position));
    if(this.onSnapshot&&performance.now()-this.lastSnapshotAt>=100){this.lastSnapshotAt=performance.now();this.onSnapshot(this.graphSnapshot(this.sim));}
  }

  private graphSnapshot(sim:GraphRaceSim):SceneSnapshot {
    const observation=observeGraphRace(sim);
    const rows=observation.standings.map(m=>{const rival=rivalFor(this.spec!,m.id);return {id:m.id,name:rival.name,color:rival.color,
      progress:m.progress,speed:m.speed,finished:m.finished,finishTime:m.finishTime,place:m.place};});
    return {phase:sim.phase,raceTime:sim.raceTime,countdownLeft:sim.countdownLeft,standings:rows,leaderId:observation.leaderId,leaderColor:rows[0].color,
      section:STRINGS[this.broadcastLanguage][`hud.graph.${observation.section}`],battleGap:observation.battleGap.kind==='metres'?observation.battleGap.metres:null,graphGap:observation.battleGap,...this.stageNow()};
  }

  restart(): void {
    if (!this.spec) return;
    this.sim = createSimulation(this.spec);
    this.accumulator = 0;
    this.introLeft = this.lead;
    this.clearConfetti();
    for (const mesh of this.marbleMeshes) mesh.rotation.set(0, 0, 0);
    this.updateVisuals(0);
  }

  /**
   * Browsers stop firing rAF in a hidden tab, so playback pauses there — which
   * is the behaviour we want (nobody wants to come back to a race they missed).
   * This just makes sure the first frame after returning does not try to
   * integrate the entire time the tab spent in the background.
   */
  private readonly onVisibility = (): void => {
    if (!document.hidden) {
      this.lastFrameTime = performance.now();
      this.accumulator = 0;
    }
  };

  /** Called when the live race has been too slow to follow for a while. */
  onSlow: (() => void) | null = null;
  private readonly frameWatch = new FrameWatch();

  /** Blocks until everything drawn so far is on the canvas. For timing only. */
  waitForGpu(): void {
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  start(): void {
    if (this.running || this.contextLost) return;
    this.frameWatch.reset();
    this.running = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    this.lastFrameTime = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min((now - this.lastFrameTime) / 1000, 0.25);
      this.lastFrameTime = now;
      if (this.frameWatch.push(dt * 1000)) this.onSlow?.();
      this.advanceRealtime(dt);
      if (this.warming) return;
      this.updateVisuals(dt);
      this.draw();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  get isRunning(): boolean {
    return this.running;
  }

  setSize(width: number, height: number, updateStyle = true): void {
    this.renderer.setSize(width, height, updateStyle);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.attribution?.resize(this.camera.aspect);
    this.broadcast?.resize(this.camera.aspect, this.camera.fov);
    // PostFX buffers are sized in device pixels, matching the drawing buffer
    // rather than the CSS box — otherwise a HiDPI screen renders the effects at
    // half resolution and the composite blurs the whole frame.
    const ratio = this.renderer.getPixelRatio();
    this.outputWidth = Math.max(1, Math.round(width * ratio));
    this.outputHeight = Math.max(1, Math.round(height * ratio));
    this.postFX?.setSize(this.outputWidth, this.outputHeight);
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
  }

  setBroadcastPreview(enabled: boolean): void {
    this.broadcastPreview = enabled;
    if (!enabled && !this.exporting && this.broadcast) this.broadcast.group.visible = false;
  }

  setBroadcastLanguage(lang: Lang): void {
    this.broadcastLanguage = lang;
    this.broadcast?.setLanguage(lang);
    this.introCard?.setLanguage(lang);
  }

  draw(): void {
    // Drawing into a lost context is not an error, it is a no-op that logs a
    // warning per frame. Skipping it keeps the console readable while we wait
    // for the browser to hand the context back.
    if (this.contextLost) return;
    if (this.postFX) {
      this.postFX.renderSubFrame(this.scene, this.camera, 1);
      this.postFX.resolve();
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  // -------------------------------------------------------------- time

  /** Wall-clock playback. Consumes whole substeps, so the result is unchanged. */
  private advanceRealtime(dt: number): void {
    if (!this.sim) return;
    if (this.introLeft > 0) { const spent = Math.min(dt, this.introLeft); this.introLeft -= spent; dt -= spent; }
    this.accumulator += dt;
    let guard = 400;
    while (this.accumulator >= PHYSICS.dt && guard-- > 0) {
      this.sim.step();
      this.accumulator -= PHYSICS.dt;
    }
    if (guard <= 0) this.accumulator = 0;
  }

  /**
   * Offline advance for export: no clock anywhere. Frame n renders exactly
   * n / fps seconds of race, which is what makes the video's timing correct.
   */
  /** Recreate only the lightweight HUD sim on backward seeks, never its RNG state. */
  private seekSimulation(time: number): void {
    const target = clamp(time, 0, this.timeline!.summary.videoDuration);
    if (target < this.sim!.time - PHYSICS.dt) this.sim = createSimulation(this.spec!);
    this.sim!.advanceTo(target);
  }

  samplePresentation(time: number, aspect = this.camera.aspect): PresentationSample | GraphPresentationSample | null {
    return this.timeline?.sample(time, aspect) ?? null;
  }

  renderFrameAt(time: number, frameDt: number): void {
    if (!this.sim) return;
    this.introLeft = Math.max(0, -time);

    const samples = this.subFrames;
    if (samples <= 1 || !this.postFX) {
      this.seekSimulation(time);
      this.updateVisuals(frameDt, time);
      this.draw();
      return;
    }

    // Accumulation motion blur: N draws spread across this frame's own
    // duration, averaged. This is the real integral over the shutter, not a
    // velocity-buffer approximation, so it blurs the spinning caps and the
    // confetti correctly without any of them knowing about it.
    //
    // Each shutter sample reads the canonical trace; no per-draw integration.
    const weight = 1 / samples;
    const times = this.timeline instanceof GraphPresentationTimeline ? this.timeline.shutterTimes(time,frameDt,samples) : this.timeline?.plan ? shutterTimes(this.timeline.plan, time, frameDt, samples)
      : Array.from({length:samples}, (_, i) => time + i * frameDt / samples);
    for (let i = 0; i < samples; i++) {
      const sampleTime = times[i];
      this.seekSimulation(sampleTime);
      // Within one shutter a shadow moves less than its own soft edge.
      this.holdShadows = i % 2 === 1;
      this.updateVisuals(frameDt / samples, sampleTime);
      // Each draw also lands a fraction of a pixel away from the last, so the
      // average smooths edges and fine leaves like a picture of many times the
      // pixels would, without paying for them.
      const [x, y] = subPixel(i);
      this.camera.setViewOffset(this.outputWidth, this.outputHeight, x, y, this.outputWidth, this.outputHeight);
      this.postFX.renderSubFrame(this.scene, this.camera, weight);
    }
    this.holdShadows = false;
    this.camera.clearViewOffset();
    this.postFX.resolve();
  }

  // -------------------------------------------------------------- build

  private buildLights(): void {
    const palette = PALETTES[this.spec!.palette];
    const group = new Group();
    group.name = 'lights';
    // Intensities come from the world. An orbit world is a black void with a
    // glowing chute and can take ~5 units of flat light; a surface world has a
    // lit sky and lit terrain, and the same rig blows the entire frame to
    // pastel with no dark side on anything.
    const hemisphere = new HemisphereLight(palette.fillLight, palette.groundLight, palette.hemiIntensity);
    hemisphere.name = 'world-sky-light';
    group.add(hemisphere);
    const light = worldLight(palette.name, palette.kind === 'orbit');
    const key = new DirectionalLight(palette.keyLight, palette.keyIntensity);
    key.position.set(...light.direction);
    key.name = 'world-key-light';
    group.add(key);
    const rim = new DirectionalLight(palette.fillLight, palette.rimIntensity);
    rim.position.set(-40, 20, -30);
    rim.name = 'world-rim-light';
    group.add(rim);
    const ambient = new AmbientLight(palette.fillLight, palette.ambientIntensity);
    ambient.name = 'world-ambient-light';
    group.add(ambient);
    this.scene.add(group);
    this.lightGroup = group;
    this.sun = new SunShadows(key, new Vector3(...light.direction));
  }

  /**
   * Shadows and light balance for the current tier.
   *
   * Runs after every mesh exists, because who casts is decided per material.
   */
  private syncSunShadows(): void {
    if (!this.spec || !this.lightGroup || !this.sun) return;
    const palette = PALETTES[this.spec.palette], light = worldLight(palette.name, palette.kind === 'orbit');
    // Glass tubes in space cast nothing worth paying for.
    const mode = palette.kind === 'orbit' ? 'none' : this.preset.shadows;
    this.sun.configure(mode, deviceProfile().constrained, !!this.world?.dark);
    this.renderer.shadowMap.enabled = mode !== 'none';
    const shadowed = mode !== 'none', sky = (shadowed ? light.sky : 1) * (this.preset.env ? 1 : light.lowSky);
    (this.lightGroup.getObjectByName('world-key-light') as DirectionalLight).intensity = palette.keyIntensity * (shadowed ? light.sun : 1);
    (this.lightGroup.getObjectByName('world-sky-light') as HemisphereLight).intensity = palette.hemiIntensity * sky;
    (this.lightGroup.getObjectByName('world-ambient-light') as AmbientLight).intensity = palette.ambientIntensity * sky;
    this.baseLight = { sun: palette.keyIntensity * (shadowed ? light.sun : 1), sky: palette.hemiIntensity * sky, ambient: palette.ambientIntensity * sky, rim: palette.rimIntensity };
    if (!shadowed) return;
    markShadowActors(this.scene);
    if (this.marbles) this.sun.excludeMoving(this.marbles.group);
    if (this.life) this.sun.excludeMoving(this.life.moving);
    if (this.cast) this.sun.excludeMoving(this.cast.group);
    this.sun.invalidate();
  }

  /** High's downloads for the current race. Settles even when they fail. */
  private assets: Promise<void> = Promise.resolve();

  private spaceTrack: SpaceTrack | null = null;
  private readonly sunFrom = new Vector3();
  /** Paints Space's sky and planets for the current tier, and lights the race from its sun. */
  private syncSpace(): void {
    const space = this.world?.space; if (!space || this.contextLost) return;
    space.prepare(this.renderer);
    const key = this.lightGroup?.getObjectByName('world-key-light'), rim = this.lightGroup?.getObjectByName('world-rim-light'), middle = this.track ? this.track.table.frameAt(this.track.total / 2).p : this.graph!.exit.table.frameAt(0).p;
    if (!key || !rim) return;
    key.position.copy(space.sun).sub(this.sunFrom.set(middle.x, middle.y, middle.z)).normalize().multiplyScalar(60); rim.position.copy(key.position).multiplyScalar(-1).setY(Math.abs(key.position.y) * .6);
  }

  private scenery: SceneryDetail | null = null;
  private probes: MarbleProbes | null = null;
  private readonly probePosition = new Vector3();

  private updateScenery(time: number): void {
    this.world?.updateWater?.(time);
    this.world?.updateForest?.(time);
    this.world?.updateVolcanoes?.(time);
    this.scenery?.update(time);
  }

  private darkTrack: DarkTrackParts | null = null;
  private baseLight = { sun: 0, sky: 0, ambient: 0, rim: 0 };
  private air: AirState | null = null;
  private readonly airFocus = new Vector3();
  /** Fog, light and travelling lamps of a world that changes along the way. */
  private updateAir(time: number, along: readonly number[], positions: readonly Vector3[], party = 0): void {
    const dark = this.world?.dark; if (!dark || !this.lightGroup || !along.length) return;
    this.airFocus.set(0, 0, 0); for (const p of positions) this.airFocus.addScaledVector(p, 1 / positions.length);
    const air = this.air = dark.parts.follow(time, along.reduce((sum, s) => sum + s, 0) / along.length, this.airFocus, party), fog = this.scene.fog as Fog;
    fog.color.copy(air.fog); fog.near = air.near; fog.far = air.far; (this.scene.background as Color).copy(air.fog); this.scene.environmentIntensity = air.mirror;
    const sky = this.lightGroup.getObjectByName('world-sky-light') as HemisphereLight, ambient = this.lightGroup.getObjectByName('world-ambient-light') as AmbientLight;
    sky.color.copy(air.skyLight); sky.groundColor.copy(air.earthLight); sky.intensity = this.baseLight.sky * air.sky;
    ambient.color.copy(air.skyLight); ambient.intensity = this.baseLight.ambient * air.sky;
    // Low has no shadows to keep the sun out from under the leaves.
    const shaded = this.renderer.shadowMap.enabled ? 1 : .16 + .5 * air.open;
    (this.lightGroup.getObjectByName('world-key-light') as DirectionalLight).intensity = this.baseLight.sun * air.sun * shaded;
    (this.lightGroup.getObjectByName('world-rim-light') as DirectionalLight).intensity = this.baseLight.rim * (1 - air.cave);
  }

  /** Must run before a frame is posed: taking a panorama moves the scenery's clock. */
  private updateProbes(time: number): void {
    // Panoramas draw the scene, which warming up exists to delay.
    if (this.warming || !this.preset.marbleReflections || !this.probes || !this.timeline || !this.marbles) return;
    const hidden = [this.marbles.group, this.life?.group, this.cast?.group, this.world?.motes?.points, this.confetti?.points, this.podium?.group];
    this.probes.update(time, this.scene, hidden, (at) => {
      const sample = this.timeline!.sample(at, 16 / 9), leaders = sample.standings.slice(0, 3);
      this.probePosition.set(0, 0, 0);
      sample.marbles.forEach((marble, row) => {
        if (leaders.includes('id' in marble ? marble.id : row)) this.probePosition.addScaledVector(marble.position, 1 / leaders.length);
      });
      this.probePosition.y += PHYSICS.marbleRadius;
      this.updateScenery(at);
      if (this.world?.dark) this.updateAir(at, sample.marbles.filter((marble, row) => leaders.includes('id' in marble ? marble.id : row)).map((marble) => 'edgeId' in marble ? graphCourseS(this.graph!, marble) : marble.s), [this.probePosition]);
      this.sun?.update(this.probePosition);
      return this.probePosition;
    });
  }

  /** Everything that depends on the tier and needs the finished course around it. */
  private buildScenery(palette: Palette, site: CoverSite | undefined): void {
    this.scenery = new SceneryDetail(palette, this.spec!.seed, this.world!.group, site ? { ...site, sightlines: this.sightlines() } : null);
    this.scene.add(this.scenery.group);
    this.scenery.setDetail(this.preset.detail);
    this.syncSurfaces();
    this.syncSunShadows();
  }

  /** Where the cinematic shots stand and what they look at, in both aspect ratios. */
  private sightlines(): Sightline[] {
    const lines: Sightline[] = [], timeline = this.timeline, add = (a: Vector3, b: Vector3): void => {
      lines.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z }); };
    if (timeline instanceof PresentationTimeline) {
      const sample = presentationSample(this.spec!.marbles.length);
      for (const shot of timeline.plan?.shots ?? []) {
        if (shot.kind === 'chase') continue;
        for (const aspect of [16 / 9, 9 / 16]) for (let i = 0; i <= 6; i++) {
          timeline.sample(shot.startTime + (shot.endTime - shot.startTime) * i / 6.01, aspect, sample);
          for (const id of sample.subjectIds) add(sample.camera.position, sample.marbles[id].position);
        }
      }
    } else if (timeline instanceof GraphPresentationTimeline && timeline.splitShot) {
      const shot = timeline.splitShot, sample = graphPresentationSample(this.spec as PublicGraphRaceSpec);
      for (const aspect of [16 / 9, 9 / 16]) for (let i = 0; i <= 6; i++) {
        timeline.sample(shot.start + (shot.end - shot.start) * i / 6.01, aspect, sample);
        for (const marble of sample.marbles) add(sample.camera.position, marble.position);
      }
    }
    return lines;
  }

  private syncSurfaces(): void {
    if (this.spec) improveSceneSurfaces(this.scene, this.spec.palette);
    this.probes?.invalidate();
    setSurfaceDetail(this.scene, this.preset.surfaceTextures ? 2 : this.preset.id === 'ligero' ? 0 : 1);
    if (!this.preset.surfaceTextures) { this.assets = Promise.resolve(); return; }
    this.assets = loadSceneSurfaces(this.scene).then(() => {
      // By now another race or tier may be on screen; this reads whatever is current.
      if (this.preset.surfaceTextures) { setSurfaceDetail(this.scene, 2); this.probes?.invalidate(); }
    });
  }

  /** Resolves once this race looks the way it will stay. An export waits for it. */
  async assetsReady(): Promise<void> {
    let job: Promise<void>;
    do { job = this.assets; await job; } while (job !== this.assets);
    await this.warmUp();
  }

  private warming = 0;
  private holdShadows = false;
  /**
   * Prepares every shader at once, off the main thread, before anything is drawn.
   *
   * Drawing first makes the driver build them one after another while the page is
   * frozen: 3.6 s for Mid on a first visit, against 0.6 s this way. The live loop
   * keeps the race moving meanwhile and holds the picture.
   */
  async warmUp(): Promise<void> {
    if (!this.world || this.contextLost) return;
    this.warming++;
    try {
      this.updateVisuals(0);
      const previous = this.renderer.getRenderTarget();
      this.postFX?.aimAtScene();
      this.renderer.compile(this.scene, this.camera);
      this.renderer.setRenderTarget(previous);
      // Asked of the programs, not of three's own promise: that one throws from a
      // timer if a material is disposed while it waits. The cap is a safety net;
      // whatever is missing then is simply built on first use.
      const programs = this.renderer.info.programs as unknown as { isReady?: () => boolean }[] | null;
      const deadline = performance.now() + 4000;
      while (!this.contextLost && performance.now() < deadline && programs?.some((program) => program.isReady?.() === false)) {
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
    } finally {
      this.warming--;
    }
  }

  /** Broadcast panel and end card are drawn after lens effects, so text stays sharp. */
  private syncOverlayLayer(): void {
    for (const group of [this.broadcast?.group, this.attribution?.endCard, this.introCard?.group]) {
      group?.traverse((object) => object.layers.set(OVERLAY_LAYER));
    }
  }

  private readonly packCentre = new Vector3();
  private readonly shadowFocus = new Vector3();
  private readonly sunColor = new Color();

  /** Aims the shadow maps and the lens at what this frame is about. */
  private updateLighting(shotId: string, subjects: readonly Vector3[]): void {
    if (!this.spec || !this.sun || !subjects.length) return;
    this.packCentre.set(0, 0, 0);
    for (const position of subjects) this.packCentre.addScaledVector(position, 1 / subjects.length);
    // Slightly in front of the pack from the camera's side: that is what fills the frame.
    this.shadowFocus.copy(this.camera.position).lerp(this.packCentre, .92);
    if (!this.holdShadows) this.sun.update(this.shadowFocus);
    if (!this.postFX) return;
    const palette = PALETTES[this.spec.palette], light = worldLight(palette.name, palette.kind === 'orbit');
    this.postFX.setView({
      suns: this.sun.active, sunDirection: this.sun.sunDirection,
      sunColor: this.sunColor.setHex(palette.keyLight), haze: light.haze * (this.air?.sun ?? 1), openAir: !this.world?.dark,
      focus: this.camera.position.distanceTo(this.packCentre),
      // The main view stays sharp so every marble can be read; inserts are cinema.
      aperture: shotId === 'chase' || shotId.startsWith('chase-') || shotId === 'split-overview' || shotId === 'intro' ? 0 : shotId === 'podium' ? .005 : .012,
    });
  }

  private sun: SunShadows | null = null;
  private lightGroup: Group | null = null;

  private buildStars(): void {
    const palette = PALETTES[this.spec!.palette];
    // Surface worlds have a sky instead. `starCount: 0` is the switch.
    if (palette.starCount <= 0 || this.world?.space) return;
    const rng = stream(this.spec!.seed, COSMETIC.stars);
    const n = palette.starCount;
    const pos = new Float32Array(n * 3);
    // Centre the field on the middle of the track so a long course does not run
    // out of sky.
    const mid = this.track!.table.frameAt(this.track!.total * 0.5).p;
    for (let i = 0; i < n; i++) {
      const u = rng.next() * 2 - 1;
      const phi = rng.next() * Math.PI * 2;
      const r = rng.range(180, 420);
      const sq = Math.sqrt(1 - u * u);
      pos[3 * i] = mid.x + r * sq * Math.cos(phi);
      pos[3 * i + 1] = mid.y + r * u * 0.7 + 40;
      pos[3 * i + 2] = mid.z + r * sq * Math.sin(phi);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    this.starField = new Points(
      geo,
      new PointsMaterial({
        color: palette.star,
        size: 1.1,
        transparent: true,
        opacity: 0.85,
        fog: false,
        depthWrite: false,
      }),
    );
    this.scene.add(this.starField);
  }

  private buildTrackMesh(): void {
    const track = this.track!;
    const palette = PALETTES[this.spec!.palette];
    const group = new Group();
    group.name = 'track';

    if (palette.trackStyle === 'road') {
      group.add(palette.name === 'desierto'
        ? buildRailwayRoad(track, this.spec!.seed)
        : buildGrandPrixRoad(track, palette));
      if (palette.name === 'desierto') this.buildTrackFurniture(group, track, palette);
      this.scene.add(group);
      this.trackGroup = group;
      return;
    }

    const curve = new SharedCurve(track.spline);
    const tubular = clamp(Math.round(track.total / 0.9), 240, 1600);

    if (palette.trackStyle === 'channel') {
      if (this.world?.dark) {
        this.darkTrack = buildDarkTrack(track, this.world.dark.forest);
        group.add(this.darkTrack.group);
        this.buildTrackFurniture(group, track, palette);
        this.scene.add(group); this.trackGroup = group;
        return;
      }
      if (palette.name === 'jungla') {
        group.add(buildLogTrack(track));
        this.buildTrackFurniture(group, track, palette);
        this.scene.add(group); this.trackGroup = group;
        return;
      }
      // Open roof. The chute becomes a running surface with real edges, which
      // is what a track on the ground looks like — and what kerbs sit on.
      // Opaque, not tinted glass: you are looking AT this surface now, not
      // through it.
      // A track surface under a real sun. Rough, barely reflective, and lit
      // mostly by the key light rather than by the environment — crank the env
      // up here and the whole channel washes out to the colour of the sky.
      this.tubeEnvBase = 0.35;
      this.tubeMaterial = palette.name === 'magma' ? rockTrackMaterial() : new MeshStandardMaterial({
        color: palette.trackColor,
        roughness: 0.82,
        metalness: 0,
        envMapIntensity: this.preset.env ? this.tubeEnvBase : 0,
        side: DoubleSide,
      });
      const channel = new Mesh(buildChannelGeometry(track, track.tubeRadius, tubular), this.tubeMaterial);
      channel.name = `${palette.name}-surface-channel`;group.add(channel);
      if (palette.name === 'magma') {
        const outer = rockTrackMaterial(); outer.color.setHex(0x554a43);
        const shell = new Mesh(buildChannelGeometry(track, track.tubeRadius + .2, tubular), outer);
        shell.name = 'magma-rock-outer-shell'; group.add(shell);
      }
      // Striped kerbs belong to Grand Prix; every other rim is made of its own place.
      if (palette.name === 'glaciar') group.add(buildIceEdge(track, this.spec!.seed, CHANNEL_ARC));
      this.buildTrackFurniture(group, track, palette);
      this.scene.add(group);
      this.trackGroup = group;
      return;
    }

    if (palette.name === 'space') {
      this.spaceTrack = buildSpaceTrack(track, tubular);
      this.spaceTrack.setPreset(this.preset.id);
      group.add(this.spaceTrack.group);
      this.buildTrackFurniture(group, track, palette);
      this.scene.add(group); this.trackGroup = group;
      return;
    }

    const tubeGeo = new TubeGeometry(curve, tubular, track.tubeRadius, 16, false);

    this.tubeEnvBase = 1.1;
    this.tubeMaterial = new MeshStandardMaterial({
      color: palette.glass,
      metalness: 0.1,
      roughness: 0.22,
      // Reflections on the chute are what stop it reading as coloured cellophane,
      // but they stay subtler than the marbles' — it is scenery, not the subject.
      envMapIntensity: this.preset.env ? 1.1 : 0,
      transparent: true,
      // Back faces only. Drawing both walls stacks the tint twice and puts
      // a foggy near wall between the camera and the marbles it is chasing;
      // showing just the far wall reads as a clean channel from outside and
      // keeps the pack legible from inside.
      opacity: palette.glassOpacity * 1.5,
      side: BackSide,
      depthWrite: false,
    });
    group.add(new Mesh(tubeGeo, this.tubeMaterial));

    // Ribs every few metres instead of a wireframe.
    //
    // A wireframe over the smooth tube draws thousands of edges and reads as
    // painted solid; a coarse one reads as a low-poly debug cage. Ribs are what
    // a real marble run is actually made of, they give the tube structure
    // without noise, and — the reason they earn their cost — they stream past
    // the camera during a run, which is most of the sensation of speed.
    const ribCount = clamp(Math.floor(track.total / 5.5), 12, 220);
    const ribGeo = new TorusGeometry(track.tubeRadius + 0.03, 0.028, 6, 26);
    const ribs = new InstancedMesh(
      ribGeo,
      new MeshBasicMaterial({ color: palette.wire, transparent: true, opacity: 0.62 }),
      ribCount,
    );
    const matrix = new Matrix4();
    const quaternion = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    const position = new Vector3();
    for (let i = 0; i < ribCount; i++) {
      const frame = track.table.frameAt(((i + 0.5) / ribCount) * track.total);
      position.set(frame.p.x, frame.p.y, frame.p.z);
      quaternion.setFromUnitVectors(
        FORWARD,
        this.tmpVec.set(frame.t.x, frame.t.y, frame.t.z).normalize(),
      );
      ribs.setMatrixAt(i, matrix.compose(position, quaternion, scale));
    }
    ribs.instanceMatrix.needsUpdate = true;
    group.add(ribs);

    this.buildTrackFurniture(group, track, palette);

    this.scene.add(group);
    this.trackGroup = group;
  }

  /**
   * Section markers, start gate and finish arch.
   *
   * Shared by both track styles: on the sealed tube they read as rings inside
   * the pipe, and on the open channel the same geometry reads as gantries
   * arching over the track — which is exactly the right look for a circuit.
   */
  private buildTrackFurniture(group: Group, track: Track, palette: Palette): void {
    group.add(buildFurniture(track,palette));
  }

  private buildMarbles(): void {
    const spec = this.spec!;
    this.probes ??= new MarbleProbes(this.renderer);
    this.marbles=new MarbleSet(spec,this.preset,PALETTES[spec.palette].trackStyle,this.probes.uniforms);
    this.marbleMeshes=this.marbles.meshes;
    this.scene.add(this.marbles.group);
  }

  // -------------------------------------------------------------- per frame

  private updateVisuals(_dt: number, time = this.clock): void {
    if(this.timeline instanceof GraphPresentationTimeline) { this.updateGraphVisuals(time); return; }
    const sim = this.sim;
    const track = this.track;
    if (!(sim instanceof RaceSim) || !track) return;

    this.updateProbes(time);
    const sample = this.timeline!.sample(time, this.camera.aspect, this.visualSample!);
    for (let id = 0; id < sample.marbles.length; id++) {
      this.marbleMeshes[id].position.copy(sample.marbles[id].position);
      this.marbleMeshes[id].quaternion.copy(sample.marbles[id].quaternion);
    }
    this.marbles?.updateContacts(sample.marbles, track);
    this.camera.position.copy(sample.camera.position);
    this.camera.quaternion.copy(sample.camera.quaternion);
    if (this.camera.fov !== sample.fov) { this.camera.fov = sample.fov; this.camera.updateProjectionMatrix(); }
    this.broadcast?.resize(this.camera.aspect, this.camera.fov);
    this.broadcast?.update(sample.time, sample, this.timeline!, this.broadcastPreview || this.exporting, undefined, this.lead);
    // Wind, water and animals never see a negative clock: they start with the video, not with the race.
    const ambient = sample.time + this.lead, subjects = sample.subjectIds.map((id) => sample.marbles[id].position);
    const pack = this.watch(sample.marbles, sample.marbles.map((marble) => marble.s)), party = this.partyAt(sample.time, sample.stage, sample.stageAge);
    if (this.world?.motes) updateMotes(this.world.motes, ambient, this.camera.position);
    this.updateScenery(ambient);
    this.updateAir(ambient, sample.subjectIds.map((id) => sample.marbles[id].s), this.lit(sample.stage, subjects), party);
    this.world?.updateSpace?.(ambient, this.camera.position, pack, party);
    this.spaceTrack?.update(ambient);

    // Driven by SIM TIME and the leader's position, never by a wall clock. That
    // is what makes the cast identical in the preview and in the exported file:
    // a frame drawn in 3 ms and the same frame drawn in 300 ms are handed the
    // same `sim.time`, so the penguin is mid-flap at exactly the same instant.
    if (this.cast) updateCharacters(this.cast, ambient, sample.marbles[sample.standings[0]].s, pack, party);
    this.grandPrix?.update(sample.time,sim.leader().s,sim.finishOrder.length>0,pack,party);
    this.updateLife(sample.time, pack, party);
    this.updateCeremony(sample.time, sample.stage, sample.stageAge);

    this.updateConfetti(time);
    this.updateLighting(sample.shotId, subjects);

    if (this.onSnapshot) {
      const now = performance.now();
      if (now - this.lastSnapshotAt >= 100) {
        this.lastSnapshotAt = now;
        const snapshot = this.snapshot();
        if (snapshot) this.onSnapshot(snapshot);
      }
    }
  }

  // -------------------------------------------------------------- confetti

  private spawnConfetti(): void {
    const spec = this.spec!;
    const rng = stream(spec.seed, COSMETIC.confetti);
    const centre = this.graph ? this.graph.exit.table.frameAt(this.graph.finishLocalS).p : this.track!.table.frameAt(this.track!.finishS).p;
    const n = 300;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const vel: Vector3[] = [];
    const colour = new Color();
    for (let i = 0; i < n; i++) {
      pos[3 * i] = centre.x + rng.range(-0.5, 0.5);
      pos[3 * i + 1] = centre.y + rng.range(-0.2, 0.7);
      pos[3 * i + 2] = centre.z + rng.range(-0.5, 0.5);
      vel.push(
        new Vector3(rng.signed(), rng.range(0.4, 1.7), rng.signed())
          .normalize()
          .multiplyScalar(rng.range(2.5, 9)),
      );
      colour.setHSL(rng.next(), 0.85, 0.62);
      col[3 * i] = colour.r;
      col[3 * i + 1] = colour.g;
      col[3 * i + 2] = colour.b;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const points = new Points(
      geo,
      new PointsMaterial({ size: 0.19, vertexColors: true, transparent: true, opacity: 1 }),
    );
    this.scene.add(points);
    this.confetti = { points, vel, initial: pos.slice() };
  }

  private updateConfetti(time: number): void {
    const age = time - (this.timeline?.firstFinishTime ?? Infinity);
    if (age < 0 || age >= 3.4) { this.clearConfetti(); return; }
    if (!this.confetti) this.spawnConfetti();
    const confetti = this.confetti!;
    const attr = confetti.points.geometry.attributes.position as BufferAttribute;
    const array = attr.array as Float32Array;
    for (let i = 0; i < confetti.vel.length; i++) {
      const v = confetti.vel[i];
      array[3*i] = confetti.initial[3*i] + v.x*age;
      array[3*i+1] = confetti.initial[3*i+1] + v.y*age - .5*6.5*age*age;
      array[3*i+2] = confetti.initial[3*i+2] + v.z*age;
    }
    attr.needsUpdate = true;
    (confetti.points.material as PointsMaterial).opacity = 1 - age/3.4;
  }

  private clearConfetti(): void {
    if (!this.confetti) return;
    this.scene.remove(this.confetti.points);
    this.confetti.points.geometry.dispose();
    (this.confetti.points.material as PointsMaterial).dispose();
    this.confetti = null;
  }

  // -------------------------------------------------------------- snapshot

  /** What the HUD reads. Cheap enough to call at 10 Hz. */
  snapshot(): SceneSnapshot | null {
    if(this.sim instanceof GraphRaceSim)return this.graphSnapshot(this.sim);
    const sim = this.sim;
    const track = this.track;
    if (!sim || !track) return null;

    const standings = sim.standings();
    const spec = this.spec!;
    const rows: StandingRow[] = standings.map((m) => {
      const rival = rivalFor(spec, m.id);
      return {
        id: m.id,
        name: rival.name,
        color: rival.color,
        progress: clamp(m.s / track.finishS, 0, 1),
        speed: m.v,
        finished: m.finished,
        finishTime: m.finishTime,
        place: m.place,
      };
    });

    const leader = standings[0];
    const second = standings[1];
    let section: string | null = null;
    for (const landmark of track.landmarks) {
      if (landmark.s <= leader.s) section = STRINGS[this.broadcastLanguage][`hud.section.${landmark.kind}`];
    }

    return {
      phase: sim.phase,
      raceTime: sim.raceTime,
      countdownLeft: sim.countdownLeft,
      standings: rows,
      leaderId: leader.id,
      leaderColor: rows[0]?.color ?? '#f2efe6',
      section,
      battleGap: second ? Math.abs(leader.s - second.s) : 99,
      ...this.stageNow(),
    };
  }

  private stageNow(): Pick<SceneSnapshot, 'stage' | 'settled'> {
    const timeline = this.timeline, time = this.clock;
    if (time < 0) return { stage: 'intro', settled: false };
    const finished = this.sim?.phase === 'finished', podium = !!timeline?.podium;
    return { stage: podium && time >= timeline!.podiumAt ? 'podium' : 'race', settled: finished && (!podium || time >= timeline!.summary.endTime + PODIUM.card) };
  }

  // -------------------------------------------------------------- teardown

  private disposeRace(): void {
    this.clearConfetti();
    this.disposeLife();
    if (this.podium) { this.scene.remove(this.podium.group); this.podium.dispose(); this.podium = null; }
    if (this.introCard) { this.camera.remove(this.introCard.group); this.introCard.dispose(); this.introCard = null; }
    this.timeline = null;
    this.visualSample = null;
    this.graphSample = null;
    this.graph = null;
    if(this.marbles) {
      this.scene.remove(this.marbles.group);this.marbles.dispose();this.marbles=null;
    }
    this.marbleMeshes = [];
    this.tubeMaterial = null;
    this.darkTrack?.dispose();
    this.darkTrack = null;
    this.air = null;
    this.scene.environmentIntensity = 1;

    // The environment is per palette, and the next race may well be a different
    // world. Leaking one prefiltered cubemap per race is the kind of thing that
    // only shows up after someone presses "nueva carrera" thirty times.
    if (this.envTarget) {
      this.scene.environment = null;
      this.envTarget.dispose();
      this.envTarget = null;
    }

    if (this.trackGroup) {
      this.scene.remove(this.trackGroup);
      const geometries = new Set<BufferGeometry>();
      const materials = new Set<Material>();
      const textures = new Set<Texture>();
      this.trackGroup.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
        if (object instanceof Mesh) {
          geometries.add(object.geometry);
          const material = object.material;
          if (Array.isArray(material)) material.forEach((m) => materials.add(m));
          else materials.add(material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material)=>{
        const map=(material as MeshStandardMaterial).map;
        if(map)textures.add(map);
      });
      textures.forEach(texture=>texture.dispose());
      materials.forEach((material) => material.dispose());
      this.trackGroup = null;
      this.spaceTrack = null;
    }
    if (this.starField) {
      this.scene.remove(this.starField);
      this.starField.geometry.dispose();
      (this.starField.material as PointsMaterial).dispose();
      this.starField = null;
    }
    if (this.cast) {
      this.scene.remove(this.cast.group);
      // The cast shares one geometry and one material per species across every
      // instance, so it disposes itself rather than being traversed — a
      // traversal would dispose the same sphere eight times.
      this.cast.dispose();
      this.cast = null;
    }
    if (this.attribution) {
      this.scene.remove(this.attribution.billboards);
      this.camera.remove(this.attribution.endCard);
      this.attribution.dispose();
      this.attribution = null;
    }
    if (this.broadcast) {
      this.camera.remove(this.broadcast.group);
      this.broadcast.dispose();
      this.broadcast = null;
    }
    if (this.scenery) {
      this.scene.remove(this.scenery.group);
      this.scenery.dispose();
      this.scenery = null;
    }
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dark?.parts.dispose();
      this.world.space?.dispose();
      const geometries = new Set<BufferGeometry>(), materials = new Set<Material>();
      this.world.group.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
        if (object instanceof Mesh || object instanceof Points || object instanceof Line) {
          geometries.add(object.geometry);
          const material = object.material;
          if (Array.isArray(material)) material.forEach((m) => materials.add(m));
          else materials.add(material);
        }
      });
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      this.world = null;
    }
    if(this.grandPrix) {
      this.scene.remove(this.grandPrix.group);
      this.grandPrix.dispose();this.grandPrix=null;
    }
    this.sun?.dispose();
    this.sun = null;
    if (this.lightGroup) {
      this.scene.remove(this.lightGroup);
      this.lightGroup.traverse(object=>{if(object instanceof DirectionalLight)object.dispose();});
      this.lightGroup = null;
    }
    this.sim = null;
    this.track = null;
  }

  dispose(): void {
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.disposeRace();
    this.postFX?.dispose();
    this.postFX = null;
    disposeSurfaceTextures();
    disposeLeafAtlas();
    disposeNoiseTexture();
    disposeNoiseVolume();
    this.probes?.dispose();
    this.probes = null;
    this.renderer.dispose();
  }
}
