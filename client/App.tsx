import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { BRAND } from '@shared/brand.ts';
import { simulateRace as simulate, buildRaceScore, RaceGenerationError, type PublicRaceSpec } from '@shared/publicRace.ts';
import type { Score } from '@shared/audio/score.ts';
import { isThemeChoice, themeFor, themeForSeed, type ThemeChoice } from '@shared/audio/themes.ts';
import { readRaceLink, writeRaceLink, RaceInputError } from '@shared/raceLink.ts';
import type { CreateRaceRequest } from '@shared/api.ts';

import {
  AudioDirector,
  loadSettings,
  saveSettings,
  type AudioSettings,
} from './audio/director.ts';
import { hasAudioEncoder } from './audio/render.ts';
import { RaceScene, type SceneSnapshot } from './scene/RaceScene.ts';
import { probeCapability, estimateSeconds, type Capability } from './export/capabilities.ts';
import { exportRace, downloadBlob, ExportAborted, type ExportProgress, type ExportResult } from './export/exportRace.ts';
import { qualityById } from './export/quality.ts';
import { deviceProfile } from './render/device.ts';
import { presetById, DEFAULT_PRESET_ID, type PresetId } from './render/presets.ts';
import { autoLivePlan, livePlan, loadLiveChoice, oneTierDown, saveLiveChoice, type LiveChoice } from './render/liveQuality.ts';
import { planForBudget, budgetById, framesFor, DEFAULT_BUDGET_ID } from './render/budget.ts';
import { createRace, fetchRace, requestRender, track, type RaceResult } from './lib/api.ts';
import { detectLang, makeTranslate, type Lang } from './i18n.ts';
import {
  billboardFromSearchParams,
  writeBillboardSearchParams,
  type BillboardConfig,
} from './billboard.ts';

import { SafeFrame } from './ui/SafeFrame.tsx';
import { Wordmark } from './ui/Wordmark.tsx';
import { Icon, type IconName } from './ui/Icons.tsx';
import { useEscape } from './ui/Panel.tsx';
import { TimingTower } from './ui/TimingTower.tsx';
import { StartLights } from './ui/StartLights.tsx';
import { INTRO } from '@shared/ceremony.ts';
import { loadIntro, saveIntro, writeIntroSearchParam } from './intro.ts';
import { SeedPlate } from './ui/SeedPlate.tsx';
import { ResultsCard } from './ui/ResultsCard.tsx';
import { GraphicsPanel } from './ui/GraphicsPanel.tsx';
import { AudioPanel } from './ui/AudioPanel.tsx';
import { ExportPanel, type ExportPhase } from './ui/ExportPanel.tsx';
import {
  RaceSetupPanel,
  type MusicChoice,
  type RaceSetupSelection,
} from './ui/RaceSetupPanel.tsx';

type Status = 'booting' | 'creating' | 'measuring' | 'ready' | 'error';
type Panel = 'none' | 'results' | 'export' | 'setup';

/**
 * Ignore viewport changes smaller than this, in pixels.
 *
 * iOS Safari fires `resize` every time the URL bar slides in or out, which is
 * constantly, and each one used to reallocate the whole drawing buffer — a
 * buffer we keep two of, because `preserveDrawingBuffer` is on for the exporter.
 * The bar is about 60 px, so anything under this is chrome moving, not the
 * window changing.
 */
const RESIZE_EPSILON = 80;
/** Settle time before acting on a resize. One frame is not enough on a phone. */
const RESIZE_DEBOUNCE_MS = 220;
const AUTO_NEXT_DELAY_MS = 6000;
const AUTO_NEXT_STORAGE_KEY = 'canicarrera.autoNext';


const screenRatio = (): number => Math.min(window.devicePixelRatio, deviceProfile().maxPixelRatio);

/** Auto-next is the broadcast default, but the viewer's choice is sticky. */
function loadAutoNext(): boolean {
  try {
    const saved = localStorage.getItem(AUTO_NEXT_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

function saveAutoNext(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_NEXT_STORAGE_KEY, String(enabled));
  } catch {
    // Storage can be unavailable in private browsing. The current session still
    // works; only persistence is lost.
  }
}

/** Music, effects and crowd for the race on screen. The scene has already run it; without one it is run here. */
const raceScore = (spec: PublicRaceSpec, scene: RaceScene | null, choice: ThemeChoice): Score =>
  buildRaceScore(spec, scene?.timeline?.summary ?? simulate(spec), { theme: themeFor(choice, spec.palette), pace: scene?.timeline?.pace(), lead: scene?.lead });

export function App(): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<RaceScene | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultBlobRef = useRef<ExportResult | null>(null);
  const bootedRef = useRef(false);
  /** What we promised on the button, kept so telemetry can compare it to reality. */
  const exportPredictionRef = useRef<number | null>(null);

  const [lang, setLang] = useState<Lang>(detectLang);
  const [status, setStatus] = useState<Status>('booting');
  const [fatal, setFatal] = useState<string | null>(null);
  const [creationError,setCreationError]=useState<string|null>(null);
  const [race, setRace] = useState<RaceResult | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [snapshot, setSnapshot] = useState<SceneSnapshot | null>(null);
  const [capability, setCapability] = useState<Capability | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  /** The race whose results the viewer has put away; they do not come back by themselves. */
  const [dismissedResults, setDismissedResults] = useState<string | null>(null);
  const exportPanelOpen = panel === 'export';
  const [copied, setCopied] = useState(false);
  /** True while the GPU has taken the drawing context away. */
  const [contextLost, setContextLost] = useState(false);
  /**
   * A distraction-free race view. On browsers with the Fullscreen API this is
   * also native fullscreen; on iPhone it remains a useful chrome-free in-app
   * view instead of making the feature disappear entirely.
   */
  const [immersive, setImmersive] = useState(false);
  const controlsIdle = useIdle(immersive);
  const nativeFullscreenRef = useRef(false);
  const [autoNext, setAutoNext] = useState(loadAutoNext);
  const [autoNextRemaining, setAutoNextRemaining] = useState<number | null>(null);
  const [billboard, setBillboard] = useState<BillboardConfig | null>(null);
  const [intro, setIntro] = useState(() => loadIntro(new URLSearchParams(window.location.search)));
  const introRef = useRef(intro);
  /** Length of the file an export would make now. */
  const videoSeconds = videoDuration + (intro ? INTRO.seconds : 0);
  /** A user action cancels auto-next for this finish, not for all future races. */
  const autoNextSuppressedRaceRef = useRef<string | null>(null);

  // Audio ships OFF and remembered. Two reasons, and both are about respect:
  // browsers refuse to make noise before a gesture anyway, and a page that
  // starts playing drum and bass at someone in an open-plan office is a page
  // they close.
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(loadSettings);
  const audioSettingsRef = useRef(audioSettings);
  /** Sound is on but the browser still waits for a touch. The button says so. */
  const [audioWaiting, setAudioWaiting] = useState(false);
  const [exportAudio, setExportAudio] = useState(true);
  const audioRef = useRef<AudioDirector | null>(null);
  if (!audioRef.current) audioRef.current = new AudioDirector(audioSettings);

  const [exportPhase, setExportPhase] = useState<ExportPhase>('choose');
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  // Two independent quality axes plus the budget that drives them.
  //
  // `auto` is the important one: while it holds, the plan is recomputed from
  // the measurement, so a user who never opens the advanced panel always gets
  // the best their machine can do inside the wait they chose. Touching either
  // axis by hand clears it, and nothing silently overrides them after that.
  const [qualityId, setQualityId] = useState('1080p30');
  const [presetId, setPresetId] = useState<PresetId>(DEFAULT_PRESET_ID);
  const [budgetId, setBudgetId] = useState(DEFAULT_BUDGET_ID);
  const [auto, setAuto] = useState(true);
  // The race on screen has its own tier: it must keep up with the clock, and an
  // export does not. `liveCeiling` is what this visit has proved too slow.
  const [liveChoice, setLiveChoice] = useState<LiveChoice>(loadLiveChoice);
  /** The speed test switches tiers itself; nothing else may meanwhile. */
  const measuringRef = useRef(false);
  const [liveCeiling, setLiveCeiling] = useState<PresetId | null>(null);
  const { presetId: livePresetId, sharpness } = livePlan(liveChoice, autoLivePlan(capability?.benchmark ?? null,
    window.innerWidth * window.innerHeight * screenRatio() ** 2, liveCeiling));

  const t = useMemo(() => makeTranslate(lang), [lang]);

  // For screen readers, the browser's translator and the tab.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t('app.title');
  }, [lang, t]);

  useEffect(() => {
    sceneRef.current?.setBroadcastPreview(immersive);
    sceneRef.current?.setBroadcastLanguage(lang);
  }, [immersive, lang]);

  // -------------------------------------------------------------- boot

  useEffect(() => {
    // Deliberately not inside StrictMode: creating and disposing a WebGL
    // context twice on mount is expensive and would fire two race requests.
    if (bootedRef.current) return;
    bootedRef.current = true;

    const canvas = canvasRef.current;
    if (!canvas) return;

    let scene: RaceScene;
    try {
      scene = new RaceScene(canvas);
    } catch {
      setStatus('error');
      setFatal(t('error.noWebgl'));
      return;
    }
    sceneRef.current = scene;
    scene.setBroadcastLanguage(lang);
    scene.setSize(window.innerWidth, window.innerHeight);
    // Debug handle. Cheap, and the alternative when something goes wrong in the
    // render loop is rebuilding the bundle just to look at a number.
    (window as unknown as Record<string, unknown>).__canicarrera = scene;

    scene.onSnapshot = (next) => {
      setSnapshot(next);
      document.documentElement.style.setProperty('--leader', next.leaderColor);
    };

    // A lost context used to be a permanently frozen canvas with a HUD still
    // ticking over it — which is exactly what "it got stuck" describes. Now it
    // says so, and the scene rebuilds itself from the spec when the browser
    // hands the context back.
    scene.onContextChange = (state) => {
      setContextLost(state === 'lost');
      if (state === 'lost') {
        abortRef.current?.abort();
        audioRef.current?.stop();
        track('context_lost', {});
      } else {
        scene.restart();
        scene.start();
      }
    };

    // Debounced, and deaf to the URL bar. See RESIZE_EPSILON.
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastWidth = window.innerWidth;
    let lastHeight = window.innerHeight;
    const onResize = (): void => {
      if (exportInFlight.current) return;
      const width = window.innerWidth;
      const height = window.innerHeight;
      // A width change is a real change — a rotation, a window drag. A height
      // change on its own, under the threshold, is browser chrome sliding.
      if (width === lastWidth && Math.abs(height - lastHeight) < RESIZE_EPSILON) return;
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        lastWidth = window.innerWidth;
        lastHeight = window.innerHeight;
        if (exportInFlight.current) return;
        scene.setSize(lastWidth, lastHeight);
      }, RESIZE_DEBOUNCE_MS);
    };
    window.addEventListener('resize', onResize);

    void boot();

    return () => {
      if (resizeTimer !== null) clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      audioRef.current?.dispose();
      audioRef.current = null;
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportInFlight = useRef(false);

  // Leaving native fullscreen via Escape or the browser's own gesture must put
  // our HUD back too. The ref distinguishes that event from the iPhone fallback,
  // which deliberately has no native fullscreen element.
  useEffect(() => {
    const onFullscreenChange = (): void => {
      if (document.fullscreenElement) {
        nativeFullscreenRef.current = true;
        setImmersive(true);
      } else if (nativeFullscreenRef.current) {
        nativeFullscreenRef.current = false;
        setImmersive(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const loadRace = useCallback(
    async (
      result: RaceResult,
      options: { probe?: boolean; billboard?: BillboardConfig | null } = {},
    ): Promise<void> => {
      const scene = sceneRef.current;
      if (!scene) return;
      const nextBillboard = options.billboard ?? null;

      setRace(result);
      setBillboard(nextBillboard);
      setPanel('none');
      setExportPhase('choose');
      setExportResult(null);
      setExportError(null);
      resultBlobRef.current = null;

      const previousWorkload=scene.workloadKey;
      // A replacement may need an asynchronous capability probe. The old RAF
      // must not advance the newly loaded sim while the probe renders it.
      scene.stop();
      scene.load(result.spec, { billboard: nextBillboard, intro: introRef.current });

      // Canonical presentation and audio share the selected race's pre-simulation.
      const summary = scene.timeline!.summary;
      setVideoDuration(summary.videoDuration);
      audioRef.current?.load(
        raceScore(result.spec, scene, audioSettingsRef.current.theme),
      );

      // Measure before the lights, not during them: a benchmark that stutters
      // the countdown is worse than one second of an honest "measuring" label.
      if (options.probe || previousWorkload!==scene.workloadKey) {
        setStatus('measuring');
        measuringRef.current = true;
        const measured = await probeCapability(scene).finally(() => { measuringRef.current = false; });
        // Now, not at React's leisure: the tier this chooses is warmed up next.
        flushSync(() => setCapability(measured));
        track('capability_probe', {
          tier: measured.tier,
          codec: measured.codec,
          hardware: measured.hardwareAccelerated,
          rasterFps: measured.benchmark?.rasterFps ?? null,
          pipelineFps: measured.benchmark?.pipelineFps ?? null,
          postFX: measured.postFX,
        });
      }

      await scene.warmUp();
      scene.restart();
      scene.start();
      // From zero, matching the scene: the score's clock and the sim's clock are
      // the same clock, and `restart()` has just put the sim back on the grid.
      audioRef.current?.start(0);
      setStatus('ready');

      const url = new URL(window.location.href);
      writeRaceLink(url.searchParams, result.spec);
      url.searchParams.set('music', audioSettingsRef.current.theme);
      writeBillboardSearchParams(url.searchParams, nextBillboard);
      writeIntroSearchParam(url.searchParams, introRef.current);
      url.searchParams.delete('r');
      window.history.replaceState(null, '', url);
    },
    [],
  );

  /**
   * Finish -> pre-generate -> six visible seconds -> load.
   *
   * The timer deliberately counts only while the document is visible, matching
   * RaceScene's playback policy. Its cleanup makes the prefetched result stale
   * if replay, export or a manual race wins the interaction instead.
   */
  useEffect(() => {
    const raceId = race?.id;
    if (
      !autoNext ||
      !raceId ||
      !snapshot?.settled ||
      exportPanelOpen ||
      autoNextSuppressedRaceRef.current === raceId
    ) {
      setAutoNextRemaining(null);
      return;
    }

    let cancelled = false;
    let remainingMs = AUTO_NEXT_DELAY_MS;
    let lastTick = performance.now();
    // Handle failure immediately so a rejected prefetch cannot sit unobserved
    // for six seconds and become a browser-level `unhandledrejection`.
    const prefetched = createRace().then(
      (next) => next,
      () => null,
    );
    setAutoNextRemaining(Math.ceil(remainingMs / 1000));

    const launch = async (): Promise<void> => {
      window.clearInterval(timer);
      setAutoNextRemaining(null);
      try {
        const next = await prefetched;
        if (!next || cancelled || autoNextSuppressedRaceRef.current === raceId) return;
        setStatus('creating');
        setSnapshot(null);
        await loadRace(next);
      } catch {
        // `createRace` already attempts a local fallback. If both routes fail,
        // keep the completed race and its results available instead of leaving
        // an endless loading overlay.
        if (!cancelled) setStatus('ready');
      }
    };

    const tick = (): void => {
      const now = performance.now();
      if (document.hidden) {
        lastTick = now;
        return;
      }
      remainingMs -= now - lastTick;
      lastTick = now;
      if (remainingMs <= 0) {
        void launch();
        return;
      }
      setAutoNextRemaining(Math.ceil(remainingMs / 1000));
    };

    const onVisibilityChange = (): void => {
      const now = performance.now();
      // Capture the last visible fraction before pausing. On return, resetting
      // `lastTick` prevents the hidden duration from being subtracted at once.
      if (document.hidden) remainingMs -= now - lastTick;
      lastTick = now;
    };

    const timer = window.setInterval(tick, 200);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [autoNext, exportPanelOpen, loadRace, race?.id, snapshot?.settled]);

  async function boot(): Promise<void> {
    setStatus('creating');
    const params = new URLSearchParams(window.location.search);
    const raceId = params.get('r');
    // Links from before the recorded themes name a style; they get the world's own music.
    const requestedTheme = params.get('music');
    const requestedBillboard = billboardFromSearchParams(params);

    if (isThemeChoice(requestedTheme)) {
      const nextSettings = { ...audioSettingsRef.current, theme: requestedTheme };
      audioSettingsRef.current = nextSettings;
      setAudioSettings(nextSettings);
      saveSettings(nextSettings);
      audioRef.current?.setSettings(nextSettings);
    }

    try {
      let result: RaceResult | null = null;
      if (raceId) result = await fetchRace(raceId);
      if (!result) result = await createRace(readRaceLink(params));
      await loadRace(result, { probe: true, billboard: requestedBillboard });
    } catch (error) {
      // Without this the busy overlay stays up forever and the page reads as
      // hung — the same symptom as a lost context, from a different cause.
      // `createRace` already falls back to local curation, so reaching here
      // means the scene itself failed to build.
      setStatus('error');
      setFatal(error instanceof RaceInputError ? t('error.raceLink') : error instanceof RaceGenerationError ? t('error.raceLayout') : t('error.race'));
    }
  }

  // The results come up once the podium has had its moment, over the brand card.
  useEffect(() => {
    if (
      !snapshot?.settled ||
      panel !== 'none' ||
      immersive ||
      exportInFlight.current ||
      dismissedResults === race?.id
    ) return;
    const timer = setTimeout(() => {
      setPanel('results');
      if (race) {
        track(
          'race_watched',
          { duration: race.metrics.duration, archetype: race.spec.archetype },
          race.id,
          race.spec.seed,
        );
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [snapshot?.settled, panel, race, immersive, dismissedResults]);

  // -------------------------------------------------------------- quality plan

  // While `auto` holds, the plan is derived rather than stored: measurement
  // plus chosen budget in, resolution plus preset out. It recomputes when any
  // input changes — including on a new race, because a 40-second race can
  // afford a richer preset than a 90-second one on the very same machine.
  useEffect(() => {
    if (!auto || !capability || videoDuration <= 0) return;
    const plan = planForBudget(capability, videoSeconds, budgetById(budgetId).seconds);
    setQualityId(plan.qualityId);
    setPresetId(plan.presetId);
  }, [auto, capability, videoSeconds, budgetId]);

  // While someone is choosing an export, the race behind the panel shows the
  // tier they are about to export. The rest of the time it uses the live one.
  // Supersampling and motion blur stay offline either way.
  const shownPresetId = exportPanelOpen ? presetId : livePresetId;
  useEffect(() => {
    if (exportInFlight.current || measuringRef.current) return;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.setRenderPreset(presetById(shownPresetId));
    const ratio = screenRatio() * (exportPanelOpen ? 1 : sharpness);
    if (Math.abs(scene.renderer.getPixelRatio() - ratio) < .001) return;
    scene.setPixelRatio(ratio);
    scene.setSize(window.innerWidth, window.innerHeight);
    // `capability` too: a change made during a measurement waits for its end.
  }, [shownPresetId, sharpness, exportPanelOpen, exportPhase, capability]);

  // Auto promised smooth. If the real race is not, go down a tier for this visit.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.onSlow = liveChoice === 'auto' && !exportPanelOpen ? () => setLiveCeiling(oneTierDown(livePresetId)) : null;
  }, [liveChoice, livePresetId, exportPanelOpen, status]);

  const chooseGraphics = useCallback((next: LiveChoice): void => {
    saveLiveChoice(next);
    setLiveCeiling(null);
    setLiveChoice(next);
  }, []);

  const chooseQuality = useCallback((id: string): void => {
    setAuto(false);
    setQualityId(id);
  }, []);

  const choosePreset = useCallback((id: PresetId): void => {
    setAuto(false);
    setPresetId(id);
  }, []);

  const chooseBudget = useCallback((id: string): void => {
    // Picking a budget is how you ask for the automatic plan back.
    setAuto(true);
    setBudgetId(id);
  }, []);

  // -------------------------------------------------------------- actions

  /** Takes effect with the next race, replay or export; the one on screen plays on. */
  const chooseIntro = useCallback((wanted: boolean): void => {
    introRef.current = wanted;
    setIntro(wanted);
    saveIntro(wanted);
    const url = new URL(window.location.href);
    writeIntroSearchParam(url.searchParams, wanted);
    window.history.replaceState(null, '', url);
  }, []);

  /** Brings the scene and its music in line with that choice. */
  const applyIntro = useCallback((): void => {
    const scene = sceneRef.current;
    if (!scene?.timeline || !race || (scene.lead > 0) === introRef.current) return;
    scene.setIntro(introRef.current);
    audioRef.current?.load(raceScore(race.spec, scene, audioSettingsRef.current.theme));
  }, [race]);

  const newRace = useCallback(
    async (
      request: CreateRaceRequest = {},
      options: { music?: MusicChoice; billboard?: BillboardConfig | null; intro?: boolean } = {},
    ): Promise<void> => {
      // The exporter is drawing this race, frame by frame, on this canvas.
      if (exportInFlight.current) return;
      if (race) autoNextSuppressedRaceRef.current = race.id;
      setAutoNextRemaining(null);
      setStatus('creating');
      setSnapshot(null);
      setCreationError(null);
      try {
        const result = await createRace(request);
        if (options.music) {
          const theme = options.music === 'random' ? themeForSeed(result.spec.seed) : options.music;
          const nextSettings = { ...audioSettingsRef.current, theme };
          audioSettingsRef.current = nextSettings;
          setAudioSettings(nextSettings);
          saveSettings(nextSettings);
          audioRef.current?.setSettings(nextSettings);
        }
        if (options.intro !== undefined) chooseIntro(options.intro);
        await loadRace(result, { billboard: options.billboard ?? null });
      } catch(error) {
        // Same reasoning as `boot`: never leave the busy overlay up.
        setSnapshot(sceneRef.current?.sim?sceneRef.current.snapshot():null);
        setCreationError(t(error instanceof RaceGenerationError?'error.raceLayout':'error.race'));
        setStatus('ready');
      }
    },
    [chooseIntro, loadRace, race, t],
  );

  const replay = useCallback((): void => {
    const scene = sceneRef.current;
    if (!scene || exportInFlight.current) return;
    if (race) autoNextSuppressedRaceRef.current = race.id;
    setAutoNextRemaining(null);
    setDismissedResults(null);
    setPanel('none');
    applyIntro();
    scene.restart();
    setSnapshot(scene.snapshot());
    scene.start();
    audioRef.current?.start(0);
  }, [applyIntro, race]);

  const skipToEnd = useCallback((): void => {
    const scene = sceneRef.current;
    if (!scene?.sim) return;
    scene.skipAhead();
    // The music is written against video time, so it jumps to the same place.
    // Older races end within seconds of the line: nothing left worth playing.
    if (scene.snapshot()?.settled) audioRef.current?.stop();
    else audioRef.current?.start(scene.clock + scene.lead);
  }, []);

  /**
   * Turning sound on is the gesture that creates the `AudioContext`.
   *
   * It has to happen inside the click handler — a context created outside a
   * gesture starts suspended and, on Safari, stays that way. That single
   * constraint is why audio is a button rather than a setting applied at boot.
   */
  const changeAudio = useCallback(
    (next: AudioSettings): void => {
      const wasOff = !audioSettings.enabled;
      const themeChanged = next.theme !== audioSettings.theme;
      audioSettingsRef.current = next;
      setAudioSettings(next);
      saveSettings(next);
      const director = audioRef.current;
      if (!director) return;

      if (themeChanged && race) {
        director.load(raceScore(race.spec, sceneRef.current, next.theme));
        const url = new URL(window.location.href);
        url.searchParams.set('music', next.theme);
        window.history.replaceState(null, '', url);
      }

      if (next.enabled) {
        void director.unlock().then((ready) => {
          director.setSettings(next);
          // Join the race already in progress rather than starting the score
          // from the top: the scene's clock is the score's clock.
          const scene = sceneRef.current;
          if (ready && (wasOff || themeChanged) && scene?.sim && !scene.snapshot()?.settled) {
            director.start(scene.clock + scene.lead);
          }
        });
      } else {
        director.setSettings(next);
      }
    },
    [audioSettings.enabled, audioSettings.theme, race],
  );

  /** Joins the race in progress: the scene's clock is the score's clock. */
  const joinAudio = useCallback((): void => {
    const scene = sceneRef.current;
    if (scene?.sim && scene.isRunning && !scene.snapshot()?.settled) audioRef.current?.start(scene.clock + scene.lead);
  }, []);

  /**
   * A visitor who left the sound on comes back to a button that says "on", while the
   * browser refuses to play anything before a touch. So the first touch or key
   * anywhere starts it, and until then the button says what it is waiting for.
   */
  useEffect(() => {
    const director = audioRef.current;
    if (!audioSettings.enabled || !director || director.audible) { setAudioWaiting(false); return; }
    const events = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;
    let done = false;
    const forget = (): void => { done = true; events.forEach((name) => window.removeEventListener(name, hear, true)); };
    const hear = (): void => {
      void director.unlock().then((ready) => {
        if (done) return;
        setAudioWaiting(!ready);
        if (!ready) return;
        forget();
        if (!director.isPlaying) joinAudio();
      });
    };
    events.forEach((name) => window.addEventListener(name, hear, true));
    // Some browsers trust a page the visitor uses often and allow it at once.
    hear();
    return forget;
  }, [audioSettings.enabled, joinAudio]);

  /** Always one press away, whatever auto-next is set to. */
  const openSetup = useCallback((): void => {
    if (exportInFlight.current) return;
    if (race) autoNextSuppressedRaceRef.current = race.id;
    setAutoNextRemaining(null);
    setPanel('setup');
  }, [race]);

  const openNewRace = useCallback((): void => {
    if (autoNext) void newRace();
    else openSetup();
  }, [autoNext, newRace, openSetup]);

  /** Back to the results if the race is over, unless they were put away. */
  const closePanel = useCallback((): void => {
    if (exportInFlight.current) return;
    setPanel(snapshot?.settled && dismissedResults !== race?.id ? 'results' : 'none');
  }, [dismissedResults, race?.id, snapshot?.settled]);

  const closeResults = useCallback((): void => {
    setDismissedResults(race?.id ?? null);
    setPanel('none');
  }, [race?.id]);

  const startConfiguredRace = useCallback(
    (selection: RaceSetupSelection): void => {
      void newRace(
        { palette: selection.palette, archetype: selection.archetype },
        { music: selection.music, billboard: selection.billboard, intro: selection.intro },
      );
    },
    [newRace],
  );

  const copyLink = useCallback((): void => {
    if (!race) return;
    const url = new URL(window.location.pathname, window.location.origin);
    writeRaceLink(url.searchParams, race.spec);
    url.searchParams.set('music', audioSettingsRef.current.theme);
    writeBillboardSearchParams(url.searchParams, billboard);
    writeIntroSearchParam(url.searchParams, intro);
    void navigator.clipboard?.writeText(url.toString()).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      },
      () => undefined,
    );
  }, [billboard, intro, race]);

  const startExport = useCallback(async (): Promise<void> => {
    const scene = sceneRef.current;
    if (!scene || !race) return;

    autoNextSuppressedRaceRef.current = race.id;
    setAutoNextRemaining(null);

    const quality = qualityById(qualityId);
    const preset = presetById(presetId);
    const controller = new AbortController();
    abortRef.current = controller;
    exportInFlight.current = true;

    setPanel('export');
    setExportPhase('running');
    setExportError(null);
    setExportProgress(null);
    // The preview and the file are separate decisions. Someone watching in
    // silence at a desk still wants sound in the video they are about to upload,
    // so this reads the export toggle, not the live one.
    audioRef.current?.stop();

    exportPredictionRef.current = capability
      ? estimateSeconds(capability, quality, preset, framesFor(quality, videoSeconds))
      : null;

    // Tell the server a render is happening. Stage 0 always gets
    // `mode: "client"` back; the call exists so the protocol is already in
    // place the day a server renderer does.
    void requestRender(race.id, {
      width: quality.width,
      height: quality.height,
      fps: quality.fps,
    });

    try {
      applyIntro();
      const result = await exportRace({
        scene,
        spec: race.spec,
        quality,
        preset,
        audio: exportAudio ? audioSettings : null,
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      resultBlobRef.current = result;
      setExportResult(result);
      setExportPhase('done');
      downloadBlob(result.blob, `${BRAND.file}-${race.spec.seed}-${quality.id}-${preset.id}.mp4`);
      track(
        'export_finished',
        {
          quality: quality.id,
          preset: preset.id,
          auto,
          budget: budgetId,
          frames: result.frames,
          seconds: result.elapsedMs / 1000,
          fps: result.fps,
          bytes: result.blob.size,
          // Asked for vs actually got: the pair that will tell us how many
          // browsers in the wild have `VideoEncoder` but not `AudioEncoder`.
          audioWanted: exportAudio,
          audio: result.hasAudio,
          theme: audioSettings.theme,
          // The promise on the button, alongside what actually happened. This
          // pair is the only way to find out whether the cost model is honest
          // on hardware we do not own.
          predicted: exportPredictionRef.current,
        },
        race.id,
        race.spec.seed,
      );
    } catch (error) {
      if (error instanceof ExportAborted) {
        setExportPhase('choose');
      } else {
        const detail = error instanceof Error ? error.message : String(error);
        setExportError(t('error.export', { detail }));
        setExportPhase('error');
        track(
          'export_failed',
          { quality: quality.id, preset: preset.id, detail },
          race.id,
          race.spec.seed,
        );
      }
    } finally {
      exportInFlight.current = false;
      abortRef.current = null;
    }
  }, [
    race,
    qualityId,
    presetId,
    auto,
    budgetId,
    capability,
    applyIntro,
    videoSeconds,
    lang,
    exportAudio,
    audioSettings,
  ]);

  // Measure lazily if the first attempt could not.
  //
  // The probe refuses to run in a hidden tab (the number would be wrong and we
  // would cache it for a month), so anyone who opened this link in a background
  // tab arrives with no measurement. The export panel is exactly where the
  // number is needed and the race is already over, so take it then.
  useEffect(() => {
    if (panel !== 'export') return;
    if (!capability?.webCodecs || capability.benchmark) return;
    if (document.hidden || exportPhase !== 'choose') return;
    void remeasureRef.current?.();
  }, [panel, capability, exportPhase]);

  const remeasureRef = useRef<(() => Promise<void>) | null>(null);

  const remeasure = useCallback(async (): Promise<void> => {
    const scene = sceneRef.current;
    if (!scene) return;
    const wasRunning = scene.isRunning;
    scene.stop();
    setStatus('measuring');
    measuringRef.current = true;
    const measured = await probeCapability(scene, { force: true }).finally(() => { measuringRef.current = false; });
    setCapability(measured);
    // No need to touch the selection: if `auto` is on, the plan effect will
    // recompute it from this new measurement; if it is off, the user chose
    // these settings deliberately and a re-measurement is not permission to
    // change them.
    setStatus('ready');
    if (wasRunning) scene.start();
  }, []);

  remeasureRef.current = remeasure;

  const toggleLang = useCallback((): void => {
    setLang((current) => {
      const next: Lang = current === 'es' ? 'en' : 'es';
      localStorage.setItem('canicarrera.lang', next);
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback((): void => {
    if (exportInFlight.current) return;
    if (immersive) {
      setImmersive(false);
      nativeFullscreenRef.current = false;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      return;
    }

    // A results/export card is not part of the race view. Close it first, but
    // leave the race itself exactly where it is.
    setPanel('none');
    setImmersive(true);

    const root = document.documentElement;
    if (!document.fullscreenEnabled || typeof root.requestFullscreen !== 'function') return;
    nativeFullscreenRef.current = true;
    void root.requestFullscreen().catch(() => {
      // Permission can be denied (embedded page, browser policy, iPhone). The
      // in-app immersive view remains active and is the intentional fallback.
      nativeFullscreenRef.current = false;
    });
  }, [immersive]);

  // With native fullscreen the browser handles Escape. Without it, we must.
  useEscape(immersive ? toggleFullscreen : null);

  const toggleAutoNext = useCallback((): void => {
    setAutoNext((current) => {
      const next = !current;
      saveAutoNext(next);
      if (next) {
        // Re-enabling at the podium is an explicit request to resume the timer
        // for this race, even if another interaction had cancelled it earlier.
        autoNextSuppressedRaceRef.current = null;
      } else if (race) {
        autoNextSuppressedRaceRef.current = race.id;
        setAutoNextRemaining(null);
      }
      return next;
    });
  }, [race]);

  // -------------------------------------------------------------- render

  const busy = status === 'creating' || status === 'measuring';
  const archetypeLabel = race ? t(`setup.track.${race.spec.archetype}.short`) : null;
  /** A menu that must be answered or closed before anything behind it works. */
  const modal = !immersive && (panel === 'setup' || panel === 'export');
  /** On a phone a panel has the screen to itself: nothing half-hidden around it. */
  const behindPanel = panel !== 'none' && !immersive ? 'compact:hidden' : '';
  /** For five seconds the names in the picture matter more than the instruments around it. */
  const introducing = snapshot?.stage === 'intro';
  const graphics = {
    choice: liveChoice, active: livePresetId, supported: capability?.postFX ?? true,
    onChange: chooseGraphics, lang, t,
  };

  return (
    <>
      <canvas ref={canvasRef} className={`fixed inset-0 h-full w-full ${controlsIdle ? 'cursor-none' : ''}`} />
      {!immersive && <SafeFrame />}

      {status === 'error' && (
        <div role="alert" className="fixed inset-0 z-40 flex items-center justify-center p-6">
          <div className="slab max-w-sm px-5 py-5">
            <h2 className="u-narrow text-[20px] font-bold uppercase">{t('error.title')}</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-(--color-dim)">{fatal}</p>
            <button type="button" className="btn mt-4 w-full" onClick={()=>{
              const url=new URL(window.location.href);for(const key of ['c','r','g'])url.searchParams.delete(key);window.location.assign(url.href);
            }}>{t('action.new')}</button>
          </div>
        </div>
      )}

      {status !== 'error' && (
        <>
          {creationError && (
            <div role="alert" className="slab pointer-events-auto fixed left-1/2 top-1/2 z-50 w-[min(90vw,420px)] -translate-x-1/2 -translate-y-1/2 px-5 py-4">
              <p className="text-[13px]">{creationError}</p>
              <button type="button" className="btn mt-3 w-full" onClick={()=>setCreationError(null)}>{t('action.close')}</button>
            </div>
          )}
          {!immersive && (
            <div
              inert={modal}
              className={`fixed z-10 ${behindPanel} ${introducing ? 'invisible' : ''}`}
              style={{ top: 'calc(var(--safe-t) + var(--pad))', left: 'calc(var(--safe-l) + var(--pad))' }}
            >
              <Wordmark snapshot={snapshot} archetype={archetypeLabel} t={t} onToggleLang={toggleLang} />
            </div>
          )}

          {snapshot && !immersive && (
            // Only its contents take the pointer. As wide as its widest row, this
            // column used to lie over the language button on a phone. Above the
            // bottom bar, because on a phone the settings open over it.
            <div
              inert={modal}
              className={`pointer-events-none fixed z-25 flex flex-col items-end gap-2 *:pointer-events-auto ${behindPanel && `${behindPanel} max-lg:hidden`} ${introducing ? 'invisible' : ''}`}
              style={{ top: 'calc(var(--safe-t) + var(--pad))', right: 'calc(var(--safe-r) + var(--pad))' }}
            >
              <TimingTower snapshot={snapshot} t={t} />
              <AudioPanel
                settings={audioSettings}
                waiting={audioWaiting}
                onChange={changeAudio}
                t={t}
                extra={
                  <>
                    <GraphicsPanel {...graphics} bare />
                    <div className="flex items-center gap-2">
                      <span className="u-label w-[76px] shrink-0 tracking-[0.1em]">{t('app.language')}</span>
                      <button type="button" className="btn min-h-10 flex-1 py-1" onClick={toggleLang}>
                        {t('app.switchLanguage')}
                      </button>
                    </div>
                  </>
                }
              />
              <div className="compact:hidden"><GraphicsPanel {...graphics} /></div>
            </div>
          )}

          {contextLost && (
            <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-6">
              <div className="slab max-w-sm px-5 py-5 text-center">
                <h2 className="u-narrow text-[18px] font-bold uppercase">{t('error.title')}</h2>
                <p className="mt-2 text-[13px] leading-relaxed text-(--color-dim)">
                  {t('error.contextLost')}
                </p>
                <button
                  type="button"
                  className="btn mt-4 w-full"
                  onClick={() => window.location.reload()}
                >
                  {t('error.contextLostAction')}
                </button>
              </div>
            </div>
          )}

          {snapshot && snapshot.stage !== 'intro' && (
            <StartLights
              countdownLeft={snapshot.countdownLeft}
              racing={snapshot.phase === 'racing'}
              raceTime={snapshot.raceTime}
              t={t}
            />
          )}

          {panel !== 'none' && !immersive && (
            <div
              className={`fixed inset-0 z-30 flex items-center justify-center ${modal ? 'bg-[#05070d]/55' : 'pointer-events-none'}`}
              onPointerDown={(event) => { if (event.target === event.currentTarget) closePanel(); }}
            >
              <div className="pointer-events-auto">
                {panel === 'results' && race && snapshot && (
                  <ResultsCard
                    standings={snapshot.standings}
                    metrics={race.metrics}
                    lang={lang}
                    t={t}
                    busy={busy}
                    onExport={() => {
                      // Opening the export workflow is already a decision to
                      // keep this result; do not replace it while the viewer is
                      // still choosing quality settings.
                      autoNextSuppressedRaceRef.current = race.id;
                      setAutoNextRemaining(null);
                      setExportPhase('choose');
                      setPanel('export');
                    }}
                    onNewRace={openNewRace}
                    onChooseMap={openSetup}
                    onReplay={replay}
                    onClose={closeResults}
                    autoNext={autoNext}
                    autoNextRemaining={autoNextRemaining}
                    onToggleAutoNext={toggleAutoNext}
                  />
                )}
                {panel === 'setup' && (
                  <RaceSetupPanel
                    currentTheme={audioSettings.theme}
                    currentIntro={intro}
                    onStart={startConfiguredRace}
                    onClose={closePanel}
                    t={t}
                  />
                )}
                {panel === 'export' && (
                  <ExportPanel
                    phase={exportPhase}
                    capability={capability}
                    videoDuration={videoSeconds}
                    qualityId={qualityId}
                    presetId={presetId}
                    budgetId={budgetId}
                    auto={auto}
                    audio={exportAudio}
                    audioAvailable={hasAudioEncoder()}
                    onToggleAudio={setExportAudio}
                    intro={intro}
                    onToggleIntro={chooseIntro}
                    onSelectQuality={chooseQuality}
                    onSelectPreset={choosePreset}
                    onSelectBudget={chooseBudget}
                    onResetAuto={() => setAuto(true)}
                    progress={exportProgress}
                    result={exportResult}
                    error={exportError}
                    onStart={() => void startExport()}
                    onCancel={() => abortRef.current?.abort()}
                    onClose={closePanel}
                    onRemeasure={() => void remeasure()}
                    onDownloadAgain={() => {
                      const result = resultBlobRef.current;
                      if (result && race) {
                        downloadBlob(
                          result.blob,
                          `${BRAND.file}-${race.spec.seed}-${qualityId}-${presetId}.mp4`,
                        );
                      }
                    }}
                    t={t}
                    lang={lang}
                  />
                )}
              </div>
            </div>
          )}

          <div
            inert={modal}
            className={`pointer-events-none fixed z-20 flex flex-wrap items-center justify-between gap-2 *:pointer-events-auto roomy:gap-3 ${behindPanel}`}
            style={{
              bottom: 'calc(var(--safe-b) + var(--pad))',
              left: 'calc(var(--safe-l) + var(--pad))',
              right: 'calc(var(--safe-r) + var(--pad))',
            }}
          >
            {race?.offline && status === 'ready' && !immersive && (
              <p className="w-full"><span className="slab slab-quiet inline-block px-3 py-1.5 text-[12px]">{t('state.offline')}</span></p>
            )}

            {race && !immersive && !introducing ? (
              <SeedPlate
                seed={race.spec.seed}
                onUseSeed={(seed) => void newRace({ seed })}
                onCopyLink={copyLink}
                copied={copied}
                t={t}
                busy={busy}
              />
            ) : (
              <span />
            )}

            {immersive ? (
              <button
                type="button"
                className={`btn transition-opacity duration-500 focus-visible:opacity-100 ${controlsIdle ? 'px-3 opacity-35' : ''}`}
                onClick={toggleFullscreen}
                aria-label={t('action.exitFullscreen')}
                title={t('action.exitFullscreen')}
              >
                <Icon name="close" />
                {!controlsIdle && t('action.exitFullscreen')}
              </button>
            ) : (
              // On a phone held upright this row is as wide as the screen, and
              // New race takes whatever the icons leave.
              <div className="flex items-center gap-2 max-sm:w-full max-sm:gap-1.5">
                {snapshot && !snapshot.settled && (snapshot.stage !== 'race' || snapshot.phase !== 'countdown') && (
                  <BarButton icon="skip" onClick={skipToEnd}
                    label={t(snapshot.stage === 'intro' ? 'action.skipIntro' : snapshot.phase === 'finished' ? 'action.skipPodium' : 'action.skip')} />
                )}
                {snapshot?.settled && panel === 'none' && (
                  <BarButton icon="list" label={t('results.title')} onClick={() => { setDismissedResults(null); setPanel('results'); }} />
                )}
                <BarButton
                  icon="repeat"
                  label={autoNextRemaining !== null ? t('action.autoNextIn', { seconds: autoNextRemaining }) : t('action.autoNext')}
                  title={autoNext ? t('action.autoNextOn') : t('action.autoNextOff')}
                  pressed={autoNext}
                  onClick={toggleAutoNext}
                />
                <BarButton icon="map" label={t('action.chooseMap')} onClick={openSetup} disabled={busy} />
                <button
                  type="button"
                  className="btn btn-primary max-sm:flex-1 max-sm:px-2"
                  onClick={openNewRace}
                  disabled={busy}
                  title={t('action.new')}
                >
                  <span className="roomy:hidden">{t('action.newShort')}</span>
                  <span className="compact:hidden">{t('action.new')}</span>
                </button>
                <BarButton icon="expand" label={t('action.fullscreen')} onClick={toggleFullscreen} iconOnly />
              </div>
            )}
          </div>

          {busy && (
            <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#05070d]/70">
              <div className="slab px-6 py-5 text-center">
                <div className="relative h-0.5 w-40 overflow-hidden bg-white/10">
                  <div
                    className="animate-sweep absolute inset-y-0 w-1/2"
                    style={{ background: 'var(--leader)' }}
                  />
                </div>
                <p className="u-label mt-3">
                  {status === 'measuring' ? t('state.measuring') : t('state.creating')}
                </p>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** One control of the bottom bar: picture and words, or only the picture on a phone. */
function BarButton({ icon, label, title = label, pressed, iconOnly = false, disabled, onClick }: {
  icon: IconName;
  label: string;
  title?: string;
  /** For a button that stays on. */
  pressed?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      className={`btn btn-ghost px-3 ${pressed ? 'border-(--leader)' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={title}
      title={title}
    >
      <span className={pressed ? 'text-(--leader)' : ''}><Icon name={icon} /></span>
      {!iconOnly && <span className="hidden lg:roomy:inline">{label}</span>}
    </button>
  );
}

/**
 * True when nothing has been touched for a while.
 *
 * The full view is what people record with their own tools, and a big "exit
 * full screen" is in every one of those recordings. It shrinks to a faint
 * cross, never to nothing: not everyone has an Escape key or knows a gesture.
 */
function useIdle(active: boolean): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    setIdle(false);
    if (!active) return;
    let timer = 0;
    const wake = (): void => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3000);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown'] as const;
    for (const name of events) window.addEventListener(name, wake);
    return () => {
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake);
    };
  }, [active]);
  return idle && active;
}
