import './style.css';
import { sound } from './audio';
import { GEM_SPECS, MAPS_BY_ID, RELICS, UNLOCK_NODE_IDS } from './core/data';
import {
  countWalls,
  createSpireRunState,
  dispatchCommand,
  FIXED_DT,
  formatSpireRunReport,
  getSelectableSpireNodeIds,
  getTowerMaxElementSockets,
  getWaveDefForState,
  hashState,
  isSocketColorLockedByAwakening,
  isStageUnlocked,
  normalizeSchoolId,
  previewCandidatePlacement,
  stepSimulation,
  WALL_DEMOLISH_COST,
  type GameCommand,
  type MetaProgression,
  type RunStardustReward,
  type SeedSharePayload,
  getSpireShapeMeta,
  handleSpireWaveClear,
  SCHOOL_DEFS,
  SPIRE2_POOL_LEVELS,
  SPIRE2_RELICS_BY_ID,
} from './core/simulation';
import type { GameState, GemTier, HexCoord, RunConfig } from './core/types';
import {
  applyCompletedRunToMeta,
  clearAllStoredData,
  isSaveablePhase,
  loadActiveRun,
  loadHallOfFame,
  loadMetaProgression,
  loadRunStats,
  loadSettings,
  recordCompletedRun,
  recordEndlessResultToMeta,
  recordHallOfFameRun,
  saveActiveRun,
  saveMetaProgression,
  saveSettings,
  type BattleSpeed,
  type RunStats,
  type UserSettings,
} from './platform/storage';
import { createWebPlatformAdapter } from './platform/web';
import {
  computeBoardTransform,
  hexToScreen,
  type BoardTransform,
  type GameRenderer,
  type RenderInteraction,
} from './render/canvas2d';
import { computeBossBannerInfo } from './render/game-feel';
import { createGameRenderer, PixiRenderer } from './render/pixi-renderer';
import {
  DEFAULT_CAMERA,
  zoomCameraAroundPoint,
  type CameraState,
  type RendererKind,
} from './render/renderer';
import { renderActionPanelView, renderModeBannerPanel } from './ui/action-panel';
import { getSchoolPortraitUrl } from './ui/school-portraits';
import {
  executeBoardClickAction,
  handleBoardTouchTap,
  type BoardActionsDeps,
} from './ui/board-actions';
import { bindBoardCanvasEvents } from './ui/board-input';
import { renderInspectorPanel } from './ui/inspector-panel';
import { renderRunModal } from './ui/run-modals';
import {
  renderTouchActionBarView,
  resolveTouchActionForHex,
  type TouchConfirmAction,
} from './ui/touch-preview';
import {
  copyTextWithFallback,
  renderAwakeningRecipesModal,
  renderHallOfFameModal,
  renderSettingsModal,
  renderTitleScreen,
  type CampaignSummaryInfo,
  type EndlessSummaryInfo,
} from './ui/screens';
import { EXPANSION_BANNER_DURATION_MS, formatBoardExpansionBanner } from './ui/expansion-banner';
import { resolveFtueStep } from './ui/ftue-guide';
import { renderSpireMapOverlay } from './ui/spire-map';
import { playIntroCinematic } from './ui/intro-cinematic';
import { ASTROLABE_ICONS } from './ui/icons';

let canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const spireMapOverlay = document.getElementById('spire-map-overlay')!;
let peekingSpireBoard = false;

const hudWave = document.getElementById('hud-wave')!;
const hudHp = document.getElementById('hud-hp')!;
const hudGold = document.getElementById('hud-gold')!;
const hudPath = document.getElementById('hud-path')!;
const mapSubtitle = document.getElementById('map-subtitle')!;
const btnAwakeningRecipes = document.getElementById('btn-awakening-recipes') as HTMLButtonElement;
const btnSpeed = document.getElementById('btn-speed') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnSettings = document.getElementById('btn-settings') as HTMLButtonElement;
const btnMenu = document.getElementById('btn-menu') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;

const modeBanner = document.getElementById('mode-banner')!;
const bossBanner = document.getElementById('boss-banner')!;
const boardFloatControls = document.getElementById('board-float-controls')!;
const btnBoardUndo = document.getElementById('btn-board-undo') as HTMLButtonElement;
btnAwakeningRecipes.innerHTML = ASTROLABE_ICONS.recipe;
btnSettings.innerHTML = ASTROLABE_ICONS.settings;
btnMenu.innerHTML = ASTROLABE_ICONS.menu;
btnRestart.innerHTML = ASTROLABE_ICONS.restart;
btnBoardUndo.innerHTML = ASTROLABE_ICONS.undo;
const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const btnZoomReset = document.getElementById('btn-zoom-reset') as HTMLButtonElement;
const touchActionBar = document.getElementById('touch-action-bar')!;
const sidebarEl = document.getElementById('sidebar')!;
const btnDockToggle = document.getElementById('btn-dock-toggle') as HTMLButtonElement;
const mobileTabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mobile-tab]'));
const panelAction = document.getElementById('panel-action')!;
const panelInspector = document.getElementById('panel-inspector')!;
const panelInventory = document.getElementById('panel-inventory')!;
const panelWaves = document.getElementById('panel-waves')!;
const titleScreenEl = document.getElementById('title-screen')!;
const modalOverlay = document.getElementById('modal-overlay')!;
const modalContent = document.getElementById('modal-content')!;
const settingsOverlay = document.getElementById('settings-overlay')!;
const settingsContent = document.getElementById('settings-content')!;

const urlParams = new URLSearchParams(window.location.search);
const testMode = urlParams.get('testMode') === '1';
const forceCanvas2D = urlParams.get('renderer') === 'canvas2d';
const initialSeedParam = Number(urlParams.get('seed'));
const hasExplicitUrlSeed =
  Number.isSafeInteger(initialSeedParam) && initialSeedParam > 0 && initialSeedParam <= 0xffffffff;

function generateRandomSessionSeed(): number {
  if (typeof window.crypto?.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    const val = (buf[0]! % 999999) + 1;
    return val;
  }
  return (((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) % 999999) + 1;
}

let currentSeed = hasExplicitUrlSeed
  ? initialSeedParam
  : testMode
    ? 20261208
    : generateRandomSessionSeed();

const platform = createWebPlatformAdapter(false);
let userSettings: UserSettings = loadSettings(platform);
let runStats: RunStats = loadRunStats(platform);
const initialMetaLoad = loadMetaProgression(platform);
let metaProgression: MetaProgression = initialMetaLoad.meta;
let screen: 'title' | 'playing' = 'title';
let settingsOpen = false;
let confirmingClearData = false;
let titleNotice: string | null = initialMetaLoad.corrupted
  ? '偵測到損毀的局外進度存檔，已自動修復並重設。'
  : null;
let runRecorded = false;
let lastRunStardustReward: RunStardustReward | null = null;
let lastCampaignSummary: CampaignSummaryInfo | null = null;

function buildRunConfigFromMeta(): RunConfig {
  const requested = metaProgression.selectedMapId ? MAPS_BY_ID[metaProgression.selectedMapId] : undefined;
  const mapId =
    requested && isStageUnlocked(requested.stageNumber, metaProgression, userSettings.unlockAllStages)
      ? requested.id
      : 'map_1_vein';
  return {
    mapId,
    lordId: metaProgression.selectedLordId ?? 'architect',
    ascension: Math.max(0, Math.min(10, Math.floor(metaProgression.selectedAscension ?? 0))),
    unlockedFeatures: [...UNLOCK_NODE_IDS],
  };
}

const _bootCfg = buildRunConfigFromMeta();
let state: GameState = createSpireRunState(currentSeed, {
  ..._bootCfg,
  schoolId: metaProgression.selectedSchoolId ?? normalizeSchoolId(_bootCfg.lordId),
  spire2Mode: true,
});
let paused = false;
let speedMult: BattleSpeed = userSettings.defaultSpeed;
let uiDirty = true;

const interaction: RenderInteraction = {
  hoverHex: null,
  mode: 'normal',
  hoverDirPreview: null,
};

let renderer: GameRenderer | null = null;
let transform: BoardTransform = computeBoardTransform(state, 800, 600, userSettings.viewMode);

function syncPauseButton(): void {
  btnPause.innerHTML = paused ? ASTROLABE_ICONS.play : ASTROLABE_ICONS.pause;
  btnPause.title = paused ? '繼續' : '暫停';
  btnPause.setAttribute('aria-label', btnPause.title);
  btnPause.classList.toggle('btn-active', paused);
}

function syncBgmMood(): void {
  if (testMode || userSettings.muted || userSettings.bgmVolume <= 0.001) {
    sound.setBgmMood('off');
    return;
  }
  if (screen !== 'playing') {
    sound.setBgmAct(1);
    sound.setBgmMood('title');
    return;
  }
  sound.setBgmAct(state.spire?.act ?? 1);
  if (state.phase === 'COMBAT') {
    const hasBoss = Boolean(
      state.enemies.some((e) => e.isBoss) ||
        state.spawnQueue.some((q) => q.archetype.startsWith('BOSS_')),
    );
    sound.setBgmMood(hasBoss ? 'boss' : 'combat');
    return;
  }
  sound.setBgmMood('build');
}

let lastSpireActSeen: number | null = null;
let expansionBannerEl: HTMLElement | null = null;
let expansionBannerTimer: ReturnType<typeof setTimeout> | null = null;

function ensureExpansionBannerEl(): HTMLElement {
  if (!expansionBannerEl) {
    expansionBannerEl = document.getElementById('expansion-banner');
    if (!expansionBannerEl) {
      expansionBannerEl = document.createElement('div');
      expansionBannerEl.id = 'expansion-banner';
      expansionBannerEl.className = 'expansion-banner hidden';
      expansionBannerEl.setAttribute('role', 'status');
      expansionBannerEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(expansionBannerEl);
    }
  }
  return expansionBannerEl;
}

function hideExpansionBanner(): void {
  if (expansionBannerTimer !== null) {
    clearTimeout(expansionBannerTimer);
    expansionBannerTimer = null;
  }
  if (expansionBannerEl) {
    expansionBannerEl.classList.add('hidden');
  }
}

function showExpansionBanner(message: string): void {
  const el = ensureExpansionBannerEl();
  el.textContent = message;
  // Restart CSS animation when triggered consecutively
  el.classList.add('hidden');
  void el.offsetWidth;
  el.classList.remove('hidden');
  if (expansionBannerTimer !== null) {
    clearTimeout(expansionBannerTimer);
  }
  expansionBannerTimer = setTimeout(() => {
    el.classList.add('hidden');
    expansionBannerTimer = null;
  }, EXPANSION_BANNER_DURATION_MS);
}

function checkSpireActExpansion(): void {
  if (screen !== 'playing' || !state.spire) return;
  const nextAct = state.spire.act;
  if (lastSpireActSeen !== null && nextAct > lastSpireActSeen) {
    const lastShape = state.spire.expansionHistory[state.spire.expansionHistory.length - 1];
    const msg = formatBoardExpansionBanner(
      lastSpireActSeen,
      nextAct,
      lastShape ? getSpireShapeMeta(lastShape).name : undefined,
    );
    if (msg) {
      showExpansionBanner(msg);
      sound.play('awakening');
    }
  }
  lastSpireActSeen = nextAct;
}

function applySettingsToRuntime(): void {
  sound.muted = userSettings.muted;
  sound.volume = userSettings.volume;
  sound.bgmVolume = userSettings.bgmVolume;
  sound.syncBusGains();
  syncBgmMood();
  document.body.dataset.colorblind = userSettings.colorblindMode ? '1' : '0';
  btnMute.innerHTML = sound.muted ? ASTROLABE_ICONS.soundOff : ASTROLABE_ICONS.soundOn;
  btnMute.title = sound.muted ? '已靜音' : '音效開啟';
  btnMute.setAttribute('aria-label', btnMute.title);
  btnSpeed.textContent = `${speedMult}x`;
  if (renderer) {
    renderer.setScreenShakeEnabled(userSettings.screenShake);
    renderer.setMinimalVisual(userSettings.minimalVisual);
    transform = renderer.setViewMode(userSettings.viewMode, state);
  }
  syncPauseButton();
  syncFtueGuide();
}

function syncFtueGuide(): void {
  if (screen !== 'playing' || settingsOpen) {
    delete document.body.dataset.ftueHint;
    return;
  }
  const step = resolveFtueStep(state, Boolean(userSettings.tutorialDismissed));
  if (step) {
    document.body.dataset.ftueHint = step.id;
  } else {
    delete document.body.dataset.ftueHint;
  }
}

function nextAutoSeed(): number {
  if (!testMode) {
    let next = generateRandomSessionSeed();
    if (next === currentSeed) {
      next = (next % 999999) + 1;
    }
    currentSeed = next;
    return currentSeed;
  }
  currentSeed = ((currentSeed * 1664525 + 1013904223) >>> 0) % 999999 + 1;
  return currentSeed;
}

let endlessRecorded = false;
let lastEndlessSummary: EndlessSummaryInfo | null = null;

function handlePhaseTransitionPersistence(prevPhase: GameState['phase']): void {
  if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') {
    if (state.endlessMode && state.phase === 'DEFEAT') {
      if (!endlessRecorded) {
        const res = recordEndlessResultToMeta(platform, state);
        metaProgression = res.meta;
        lastEndlessSummary = {
          endlessWaveCleared: res.endlessWaveCleared,
          isNewRecord: res.isNewRecord,
          highestEndlessWave: res.meta.highestEndlessWave ?? 0,
        };
        endlessRecorded = true;
      }
      return;
    }
    if (!runRecorded) {
      runStats = recordCompletedRun(platform, state);
      if (state.spire) {
        recordHallOfFameRun(platform, state);
      }
      const applied = applyCompletedRunToMeta(platform, state);
      metaProgression = applied.meta;
      lastRunStardustReward = applied.reward;
      lastCampaignSummary = {
        earnedStars: applied.earnedStars,
        newlyUnlockedStage: applied.newlyUnlockedStage,
      };
      runRecorded = true;
    }
    return;
  }
  if (prevPhase === 'COMBAT' && isSaveablePhase(state.phase)) {
    saveActiveRun(platform, state);
  }
}

type MobileTab = 'action' | 'inspector' | 'inventory' | 'waves';
let cameraState: CameraState = { ...DEFAULT_CAMERA };
let pendingTouchHex: HexCoord | null = null;
let pendingTouchDir: number | null = null;

function isCompactMobileViewport(): boolean {
  return window.innerWidth < 960 || (window.innerHeight <= 540 && window.innerWidth > window.innerHeight);
}

function syncBoardFloatControls(): void {
  const showUndo =
    screen === 'playing' &&
    !settingsOpen &&
    state.phase === 'PLACE_5' &&
    state.candidates.length > 0;
  btnBoardUndo.classList.toggle('hidden', !showUndo);

  const zoomed = cameraState.zoom > 1.02;
  boardFloatControls.classList.toggle('has-zoom', zoomed);
  btnZoomReset.classList.toggle('hidden', !zoomed);
  if (zoomed) {
    btnZoomReset.textContent = `${cameraState.zoom.toFixed(1)}x ↺`;
  }
  btnZoomOut.disabled = cameraState.zoom <= 1.02;
  btnZoomIn.disabled = cameraState.zoom >= 2.58;
}

function applyCamera(next: CameraState): void {
  if (!renderer) {
    cameraState = { ...next };
    syncBoardFloatControls();
    return;
  }
  transform = renderer.setCamera(next);
  cameraState = renderer.getCamera();
  syncBoardFloatControls();
  if (testMode) {
    flushPresentation();
  }
}

function resetCamera(): void {
  applyCamera(DEFAULT_CAMERA);
}

let lastTouchActionBarKey = '';

function clearTouchPreview(): void {
  pendingTouchHex = null;
  pendingTouchDir = null;
  lastTouchActionBarKey = '';
  interaction.hoverHex = null;
  interaction.hoverDirPreview = null;
  touchActionBar.classList.add('hidden');
  touchActionBar.innerHTML = '';
}

function setMobileTab(tab: MobileTab, expand = false): void {
  sidebarEl.dataset.activeTab = tab;
  for (const btn of mobileTabButtons) {
    const isAct = btn.dataset.mobileTab === tab;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
  }
  if (expand && sidebarEl.classList.contains('dock-collapsed')) {
    sidebarEl.classList.remove('dock-collapsed');
    btnDockToggle.textContent = '▾';
    resizeCanvas();
  }
}

function syncMobileTabBadges(): void {
  const invCount = state.gemBag.length + state.relics.length;
  for (const btn of mobileTabButtons) {
    if (btn.dataset.mobileTab === 'inventory') {
      btn.textContent = invCount > 0 ? `遺物 ${invCount}` : '遺物';
    }
  }
}

for (const btn of mobileTabButtons) {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.mobileTab as MobileTab | undefined;
    if (!tab) return;
    setMobileTab(tab, true);
    sound.play('click');
  });
}

btnDockToggle.addEventListener('click', () => {
  const collapsed = sidebarEl.classList.toggle('dock-collapsed');
  btnDockToggle.textContent = collapsed ? '▴' : '▾';
  resizeCanvas();
  sound.play('click');
});

btnBoardUndo.addEventListener('click', () => {
  if (screen !== 'playing' || state.phase !== 'PLACE_5' || state.candidates.length === 0) return;
  clearTouchPreview();
  if (interaction.mode === 'socket_target') {
    setMode('normal');
  }
  dispatch({ type: 'UNDO_LAST_CANDIDATE' });
});

btnZoomIn.addEventListener('click', () => {
  if (!renderer || screen !== 'playing') return;
  const base = renderer.getBaseTransform();
  applyCamera(zoomCameraAroundPoint(base, cameraState, cameraState.zoom + 0.4, base.width / 2, base.height / 2));
});

btnZoomOut.addEventListener('click', () => {
  if (!renderer || screen !== 'playing') return;
  const base = renderer.getBaseTransform();
  applyCamera(zoomCameraAroundPoint(base, cameraState, cameraState.zoom - 0.4, base.width / 2, base.height / 2));
});

btnZoomReset.addEventListener('click', () => {
  if (!renderer || screen !== 'playing') return;
  resetCamera();
});

function dispatch(cmd: GameCommand): boolean {
  const prevPhase = state.phase;
  const prevMapId = state.mapId;
  const prevCandCount = state.candidates.length;
  const ok = dispatchCommand(state, cmd);
  if (ok) {
    if (
      interaction.mode === 'socket_target' &&
      (state.phase !== 'PLACE_5' || state.selectedCandidateIndex === null || state.candidates.length < 5)
    ) {
      setMode('normal');
    }
    if (prevMapId !== state.mapId) {
      resetCamera();
      clearTouchPreview();
      resizeCanvas();
    }
    if (isCompactMobileViewport()) {
      if (state.phase === 'PLACE_5' && prevCandCount < 5 && state.candidates.length === 5) {
        setMobileTab('action', true);
      } else if (prevPhase !== state.phase && (state.phase === 'PREP' || state.phase === 'PLACE_5')) {
        setMobileTab('action', true);
      }
    }
    uiDirty = true;
    checkSpireActExpansion();
    if (isSaveablePhase(state.phase)) {
      saveActiveRun(platform, state);
    }
    handlePhaseTransitionPersistence(prevPhase);
    if (testMode) scheduleTestFlush();
  }
  return ok;
}

let lastCanvasCssW = 0;
let lastCanvasCssH = 0;

function resizeCanvas(): void {
  if (!renderer) return;
  const rect = canvas.getBoundingClientRect();
  lastCanvasCssW = Math.round(rect.width);
  lastCanvasCssH = Math.round(rect.height);
  transform = renderer.resize(state);
  cameraState = renderer.getCamera();
  syncBoardFloatControls();
  if (testMode && screen === 'playing') {
    renderer.render(state, interaction);
  }
}

function syncCanvasSizeIfNeeded(): void {
  if (!renderer) return;
  const rect = canvas.getBoundingClientRect();
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (w > 0 && h > 0 && (w !== lastCanvasCssW || h !== lastCanvasCssH)) {
    resizeCanvas();
  }
}

window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', () => {
  setTimeout(resizeCanvas, 80);
});
if (typeof ResizeObserver !== 'undefined') {
  const boardStageEl = canvas.parentElement;
  if (boardStageEl) {
    const ro = new ResizeObserver(() => {
      syncCanvasSizeIfNeeded();
    });
    ro.observe(boardStageEl);
  }
}
window.addEventListener('beforeunload', () => {
  renderer?.dispose();
  sound.dispose();
});

function setMode(mode: RenderInteraction['mode']): void {
  interaction.mode = mode;
  interaction.hoverDirPreview = null;
  if (mode !== 'move_fixture') {
    interaction.movingFixtureFrom = null;
  }
  if (mode !== 'move_slate') {
    interaction.movingSlateFrom = null;
  }
  if (mode === 'normal') {
    clearTouchPreview();
  }
  uiDirty = true;
  if (testMode) scheduleTestFlush();
}

function startSpireRun(seedOrPayload?: number | SeedSharePayload | null): void {
  const payload =
    seedOrPayload && typeof seedOrPayload === 'object' ? seedOrPayload : null;
  const rawSeed: number | null | undefined = payload ? payload.seed : typeof seedOrPayload === 'number' ? seedOrPayload : null;
  const chosenSeed =
    typeof rawSeed === 'number' && Number.isSafeInteger(rawSeed) && rawSeed > 0 && rawSeed <= 0xffffffff
      ? rawSeed
      : nextAutoSeed();
  currentSeed = chosenSeed;
  const baseCfg = buildRunConfigFromMeta();
  const spireCfg = {
    ...baseCfg,
    ...(payload?.lordId ? { lordId: payload.lordId } : {}),
    ...(payload?.ascension !== undefined ? { ascension: payload.ascension } : {}),
    schoolId: payload?.lordId
      ? normalizeSchoolId(payload.lordId)
      : (metaProgression.selectedSchoolId ?? normalizeSchoolId(baseCfg.lordId)),
    spire2Mode: true,
  };
  state = createSpireRunState(chosenSeed, spireCfg);
  paused = false;
  peekingSpireBoard = false;
  lastSpireActSeen = state.spire?.act ?? null;
  hideExpansionBanner();
  speedMult = userSettings.defaultSpeed;
  runRecorded = false;
  endlessRecorded = false;
  lastRunStardustReward = null;
  lastCampaignSummary = null;
  lastEndlessSummary = null;
  titleNotice = null;
  screen = 'playing';
  titleScreenEl.classList.add('hidden');
  clearTouchPreview();
  setMode('normal');
  setMobileTab('action', true);
  resetCamera();
  applySettingsToRuntime();
  saveActiveRun(platform, state);
  resizeCanvas();
  uiDirty = true;
  if (testMode) flushPresentation();
}

function continueSavedRun(): boolean {
  const loaded = loadActiveRun(platform);
  if (loaded.status === 'ok') {
    state = loaded.state;
    currentSeed = state.seed;
    paused = false;
    lastSpireActSeen = state.spire?.act ?? null;
    hideExpansionBanner();
    speedMult = userSettings.defaultSpeed;
    runRecorded = false;
    endlessRecorded = false;
    lastRunStardustReward = null;
    lastCampaignSummary = null;
    lastEndlessSummary = null;
    titleNotice = null;
    screen = 'playing';
    titleScreenEl.classList.add('hidden');
    clearTouchPreview();
    setMode('normal');
    setMobileTab('action', true);
    resetCamera();
    applySettingsToRuntime();
    resizeCanvas();
    uiDirty = true;
    if (testMode) flushPresentation();
    return true;
  }
  if (loaded.status === 'corrupted') {
    titleNotice = '偵測到舊版或損毀存檔（含地圖系統更新前的存檔），已自動清除並重設。';
    showTitleScreen(false);
  }
  return false;
}

function showTitleScreen(saveCurrent = true): void {
  if (saveCurrent && screen === 'playing' && isSaveablePhase(state.phase)) {
    saveActiveRun(platform, state);
  }
  screen = 'title';
  paused = true;
  lastSpireActSeen = null;
  hideExpansionBanner();
  syncPauseButton();
  clearTouchPreview();
  setMode('normal');
  renderBossBanner();
  modalOverlay.classList.add('hidden');
  titleScreenEl.classList.remove('hidden');

  const loaded = loadActiveRun(platform);
  let savedRun: GameState | null = null;
  if (loaded.status === 'ok') {
    savedRun = loaded.state;
  } else if (loaded.status === 'corrupted') {
    titleNotice = '偵測到舊版或損毀存檔（含地圖系統更新前的存檔），已自動清除並重設。';
  }

  runStats = loadRunStats(platform);
  const metaLoaded = loadMetaProgression(platform);
  metaProgression = metaLoaded.meta;
  if (metaLoaded.corrupted && !titleNotice) {
    titleNotice = '偵測到損毀的局外進度存檔，已自動修復並重設。';
  }

  const urlSeedParam = new URLSearchParams(window.location.search).get('seed')?.trim() || null;
  const displayNotice =
    titleNotice ?? (urlSeedParam ? `已從分享連結預填種子：${urlSeedParam}` : null);

  renderTitleScreen(
    titleScreenEl,
    savedRun,
    runStats,
    metaProgression,
    userSettings.unlockAllStages,
    displayNotice,
    {
      onContinue: () => {
        continueSavedRun();
      },
      onStartSpire: (payload) => {
        startSpireRun(payload);
      },
      onSelectLord: (lordId) => {
        metaProgression.selectedLordId = lordId;
        metaProgression.selectedSchoolId = normalizeSchoolId(lordId);
        saveMetaProgression(platform, metaProgression);
        showTitleScreen(false);
      },
      onSelectSchool: (schoolId) => {
        metaProgression.selectedSchoolId = schoolId;
        if (schoolId === 'prism_lens') metaProgression.selectedLordId = 'geometer';
        else if (schoolId === 'prism_weaver') metaProgression.selectedLordId = 'gambler';
        else if (schoolId === 'sculptor') metaProgression.selectedLordId = 'alchemist';
        else metaProgression.selectedLordId = 'architect';
        saveMetaProgression(platform, metaProgression);
        showTitleScreen(false);
      },
      onSelectAscension: (ascension) => {
        const clamped = Math.max(0, Math.min(10, Math.floor(ascension)));
        metaProgression.maxUnlockedAscension = Math.max(metaProgression.maxUnlockedAscension, clamped);
        metaProgression.selectedAscension = clamped;
        saveMetaProgression(platform, metaProgression);
        showTitleScreen(false);
      },
      onOpenHallOfFame: () => {
        openHallOfFameModal();
      },
      onOpenSettings: () => {
        openSettingsModal();
      },
    },
    urlSeedParam,
  );
}

function openHallOfFameModal(): void {
  settingsOpen = true;
  confirmingClearData = false;
  clearTouchPreview();
  settingsOverlay.classList.remove('hidden');
  renderBossBanner();
  const entries = loadHallOfFame(platform);
  renderHallOfFameModal(
    settingsContent,
    entries,
    {
      onReplayEntry: (entry) => {
        closeSettingsModal();
        startSpireRun({
          seed: entry.seed,
          lordId: entry.lordId,
          ascension: entry.ascension,
          rawCode: entry.shareCode,
        });
      },
      onClose: () => closeSettingsModal(),
    },
    false,
    Boolean(userSettings.colorblindMode),
  );
}

function openSettingsModal(): void {
  settingsOpen = true;
  confirmingClearData = false;
  clearTouchPreview();
  settingsOverlay.classList.remove('hidden');
  renderBossBanner();
  refreshSettingsModal();
}

function closeSettingsModal(): void {
  settingsOpen = false;
  confirmingClearData = false;
  settingsOverlay.classList.add('hidden');
  renderBossBanner();
  if (screen === 'title') {
    showTitleScreen(false);
  }
}

function openAwakeningRecipesModal(): void {
  settingsOpen = true;
  confirmingClearData = false;
  clearTouchPreview();
  settingsOverlay.classList.remove('hidden');
  renderBossBanner();
  const renderNow = (): void => {
    const selectedTower = state.towers.find((t) => t.id === state.selectedTowerId) ?? null;
    renderAwakeningRecipesModal(settingsContent, state, selectedTower, {
      onAwakenTower: (towerId, awakeningId) => {
        if (dispatch({ type: 'AWAKEN_TOWER', towerId, awakeningId })) {
          renderNow();
        }
      },
      onClose: closeSettingsModal,
    });
  };
  renderNow();
}

function refreshSettingsModal(): void {
  renderSettingsModal(settingsContent, userSettings, confirmingClearData, {
    onChange: (next, rerender) => {
      const defaultSpeedChanged = next.defaultSpeed !== userSettings.defaultSpeed;
      const touchModeChanged = next.touchConfirmMode !== userSettings.touchConfirmMode;
      const unlockAllChanged = next.unlockAllStages !== userSettings.unlockAllStages;
      userSettings = next;
      if (defaultSpeedChanged) {
        speedMult = next.defaultSpeed;
      }
      if (touchModeChanged) {
        clearTouchPreview();
      }
      saveSettings(platform, userSettings);
      applySettingsToRuntime();
      if (unlockAllChanged && screen === 'title') {
        showTitleScreen(false);
      }
      if (rerender) {
        refreshSettingsModal();
      }
    },
    onClearAllData: () => {
      if (!confirmingClearData) {
        confirmingClearData = true;
        refreshSettingsModal();
        return;
      }
      clearAllStoredData(platform);
      userSettings = loadSettings(platform);
      runStats = loadRunStats(platform);
      metaProgression = loadMetaProgression(platform).meta;
      speedMult = userSettings.defaultSpeed;
      titleNotice = '已清除所有本地存檔、關卡星等紀錄與戰績。';
      applySettingsToRuntime();
      closeSettingsModal();
      showTitleScreen(false);
    },
    onCopyRunReport:
      screen === 'playing' ? () => copyTextWithFallback(formatSpireRunReport(state)) : undefined,
    onClose: () => {
      closeSettingsModal();
    },
  });
}

applySettingsToRuntime();

function resolveTouchAction(h: HexCoord, dirOverride: number | null): TouchConfirmAction | null {
  return resolveTouchActionForHex(
    {
      getState: () => state,
      interaction,
      dispatch,
      setMode,
    },
    h,
    dirOverride,
  );
}

function renderTouchActionBar(): void {
  lastTouchActionBarKey = renderTouchActionBarView({
    getState: () => state,
    interaction,
    dispatch,
    setMode,
    touchActionBar,
    isVisible: screen === 'playing' && !settingsOpen,
    getPendingHex: () => pendingTouchHex,
    getPendingDir: () => pendingTouchDir,
    lastKey: lastTouchActionBarKey,
    clearTouchPreview,
    onFlushIfTestMode: () => {
      if (testMode) flushPresentation();
    },
  });
}

const boardActionsDeps: BoardActionsDeps = {
  getState: () => state,
  getTransform: () => transform,
  getUserSettings: () => userSettings,
  interaction,
  getPendingTouchHex: () => pendingTouchHex,
  getPendingTouchDir: () => pendingTouchDir,
  setPendingTouch: (hex, dir) => {
    pendingTouchHex = hex;
    pendingTouchDir = dir;
  },
  clearTouchPreview,
  resolveTouchAction,
  renderTouchActionBar,
  isCompactMobileViewport,
  setMobileTab,
  setMode,
  dispatch,
  onFlushIfTestMode: () => {
    if (testMode) flushPresentation();
  },
};

function executeBoardClickAt(h: HexCoord, pt: { x: number; y: number }): void {
  executeBoardClickAction(boardActionsDeps, h, pt);
}

function handleTouchTap(pt: { x: number; y: number }): void {
  handleBoardTouchTap(boardActionsDeps, pt);
}

function bindCanvasEvents(targetCanvas: HTMLCanvasElement): void {
  bindBoardCanvasEvents(targetCanvas, {
    isInteractive: () => screen === 'playing' && Boolean(renderer) && !settingsOpen,
    getRenderer: () => renderer,
    getState: () => state,
    getTransform: () => transform,
    getCameraState: () => cameraState,
    applyCamera,
    interaction,
    getPendingTouchHex: () => pendingTouchHex,
    setPendingTouchHex: (hex) => {
      pendingTouchHex = hex;
    },
    setPendingTouchDir: (dir) => {
      pendingTouchDir = dir;
    },
    clearTouchPreview,
    renderTouchActionBar,
    handleTouchTap,
    executeBoardClickAt,
    setMode,
    dispatch,
  });
}

// Topbar controls
btnAwakeningRecipes.addEventListener('click', () => {
  if (!renderer || screen !== 'playing') return;
  sound.play('click');
  openAwakeningRecipesModal();
});

btnSpeed.addEventListener('click', () => {
  if (!renderer) return;
  speedMult = speedMult === 1 ? 2 : speedMult === 2 ? 4 : 1;
  btnSpeed.textContent = `${speedMult}x`;
  sound.play('click');
});

btnPause.addEventListener('click', () => {
  if (!renderer || screen !== 'playing') return;
  paused = !paused;
  syncPauseButton();
  sound.play('click');
});

btnMute.addEventListener('click', () => {
  if (!renderer) return;
  userSettings = { ...userSettings, muted: !userSettings.muted };
  saveSettings(platform, userSettings);
  applySettingsToRuntime();
});

btnSettings.addEventListener('click', () => {
  if (!renderer) return;
  openSettingsModal();
});

btnMenu.addEventListener('click', () => {
  if (!renderer) return;
  showTitleScreen(true);
});

btnRestart.addEventListener('click', () => {
  if (!renderer) return;
  if (state.phase !== 'VICTORY' && state.phase !== 'DEFEAT' && !testMode) {
    if (!window.confirm('確定要重新開始本局登塔嗎？目前進度將會重置。')) return;
  }
  startSpireRun(null);
});

window.addEventListener('keydown', (ev) => {
  if (!renderer) return;
  const targetTag = (ev.target as HTMLElement | null)?.tagName;
  if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;

  if (ev.key === 'Escape') {
    if (settingsOpen) {
      closeSettingsModal();
      return;
    }
    setMode('normal');
    return;
  }

  if (screen !== 'playing' || settingsOpen) return;

  if (ev.code === 'Space') {
    ev.preventDefault();
    if (state.phase === 'PREP') {
      setMode('normal');
      dispatch({ type: 'START_WAVE' });
    } else if (state.phase === 'COMBAT') {
      btnPause.click();
    }
  } else if (ev.key === '1') {
    speedMult = 1;
    btnSpeed.textContent = '1x';
  } else if (ev.key === '2') {
    speedMult = 2;
    btnSpeed.textContent = '2x';
  } else if (ev.key === '3') {
    speedMult = 4;
    btnSpeed.textContent = '4x';
  } else if (ev.key.toLowerCase() === 'r') {
    dispatch({ type: 'REROLL_CANDIDATES' });
  } else if (ev.key.toLowerCase() === 'l' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    if (state.phase === 'PLACE_5' && state.candidates.length === 5) {
      dispatch({ type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: state.selectedCandidateIndex ?? 0 });
    }
  } else if (ev.key.toLowerCase() === 'z') {
    dispatch({ type: 'UNDO_LAST_CANDIDATE' });
  } else if (ev.key.toLowerCase() === 'd') {
    if ((state.phase === 'PLACE_5' || state.phase === 'PREP') && countWalls(state) > 0 && state.gold >= WALL_DEMOLISH_COST) {
      setMode(interaction.mode === 'demolish_wall' ? 'normal' : 'demolish_wall');
    }
  } else if (ev.key.toLowerCase() === 'v' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    userSettings = {
      ...userSettings,
      viewMode: userSettings.viewMode === '2.5d' ? '2d' : '2.5d',
    };
    saveSettings(platform, userSettings);
    applySettingsToRuntime();
    sound.play('click');
    if (testMode) flushPresentation();
  }
});

function renderModeBanner(): void {
  renderModeBannerPanel({
    modeBanner,
    state,
    interaction,
    setMode,
  });
}

function renderActionPanel(): void {
  renderActionPanelView({
    panelAction,
    state,
    interaction,
    dispatch,
    setMode,
  });
}

function renderInspector(): void {
  renderInspectorPanel({
    panelInspector,
    state,
    dispatch,
    setMode,
    onOpenAwakeningRecipes: () => {
      sound.play('click');
      openAwakeningRecipesModal();
    },
  });
}

function renderInventory(): void {
  const selectedTower = state.towers.find((t) => t.id === state.selectedTowerId) ?? null;
  const canModifySockets = state.phase !== 'REWARD' && state.phase !== 'VICTORY' && state.phase !== 'DEFEAT';

  const gemBagHtml =
    state.gemBag.length === 0
      ? `<div class="empty-bag-dash" title="卸下或替換下來的輔助寶石會免費收進這裡">—</div>`
      : state.gemBag
          .map((g, idx) => {
            const sp = GEM_SPECS[g.color];
            const ocTag = g.overcharge ? `+${g.overcharge}` : '';
            const isSame = Boolean(selectedTower && g.color === selectedTower.color);
            const hasSameColor = Boolean(selectedTower?.elementSockets.some((s) => s.color === g.color));
            const maxSlots = selectedTower ? getTowerMaxElementSockets(selectedTower, state) : 0;
            const noSlot = Boolean(selectedTower && maxSlots <= 0);
            const allLocked = Boolean(
              selectedTower &&
                !noSlot &&
                !hasSameColor &&
                selectedTower.elementSockets.length >= maxSlots &&
                selectedTower.elementSockets.every((s) => isSocketColorLockedByAwakening(selectedTower, s.color)),
            );
            const disabled = !selectedTower || !canModifySockets || noSlot || allLocked;
            const btnLabel = !selectedTower
              ? '選塔'
              : noSlot
                ? '需T3'
                : allLocked
                  ? ASTROLABE_ICONS.lock
                  : hasSameColor
                    ? '換'
                    : isSame
                      ? '★'
                      : '+';
            const desc = noSlot
              ? '需 T3+ 塔才可鑲嵌（T3 1槽 / T4+ 2槽）'
              : isSame
                ? sp.sameColorSummary
                : sp.socketSummary;
            return `
              <div class="bag-item bag-item-compact" title="${sp.name} T${g.tier}${ocTag}｜${desc}">
                <span class="ui-chip-row">
                  <i class="gem-dot-sm" style="background:${sp.hexFill}"></i>
                  <strong style="color:${sp.hexGlow}">${sp.elementName} T${g.tier}${ocTag}</strong>
                </span>
                <button class="btn-mini ui-icon-btn" data-bag-equip="${idx}" ${disabled ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            `;
          })
          .join('');

  const relicHtml =
    state.relics.length === 0
      ? `<div class="empty-bag-dash" title="擊敗菁英／首領或於黑市取得遺物">—</div>`
      : state.relics
          .map((id) => {
            const def = RELICS[id] ?? SPIRE2_RELICS_BY_ID[id];
            if (!def) return '';
            return `
              <div class="bag-item bag-item-compact" title="${def.name}｜${def.description}">
                <span class="ui-btn-inline" style="color:#fde047">${ASTROLABE_ICONS.relic}<strong>${def.name}</strong></span>
              </div>
            `;
          })
          .join('');

  if (state.gemBag.length === 0 && state.relics.length === 0) {
    panelInventory.innerHTML = `
      <div class="inv-empty-row">
        <span class="ui-btn-inline" title="輔助寶石背包（免費拆裝 0G）">${ASTROLABE_ICONS.pool}<strong>0</strong><span class="ui-badge">0G</span></span>
        <span class="inv-sep"></span>
        <span class="ui-btn-inline" title="持有遺物（全域被動）">${ASTROLABE_ICONS.relic}<strong>0</strong></span>
      </div>
    `;
  } else {
    panelInventory.innerHTML = `
      <div class="card-title" title="輔助寶石背包（免費拆裝 0G）">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.pool}<span>${state.gemBag.length}</span></span>
        <span class="ui-badge">0G</span>
      </div>
      ${state.gemBag.length > 0 ? `<div class="bag-list">${gemBagHtml}</div>` : ''}
      <div class="card-title" style="margin-top:8px" title="持有遺物（全域被動）">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.relic}<span>${state.relics.length}</span></span>
      </div>
      ${state.relics.length > 0 ? `<div class="bag-list">${relicHtml}</div>` : ''}
    `;
  }

  panelInventory.querySelectorAll<HTMLButtonElement>('[data-bag-equip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedTower) {
        dispatch({
          type: 'EQUIP_ELEMENT_SOCKET',
          towerId: selectedTower.id,
          bagIndex: Number(btn.dataset.bagEquip),
        });
      }
    });
  });
}

function renderWavePreview(): void {
  const upcoming = [];
  for (let i = 0; i < 3; i++) {
    const w = getWaveDefForState(state, state.wave + i);
    if (w) upcoming.push(w);
  }
  const goldMult = state.map.modifier?.goldMult ?? 1;
  const rows = upcoming
    .map((w) => {
      const cur = w.waveNumber === state.wave;
      const clearGold = Math.round(w.clearGold * goldMult);
      return `
        <div class="wave-item ${cur ? 'current' : ''}" title="${w.title}｜${w.summaryTag}">
          <strong>W${w.waveNumber}</strong>
          <span style="flex:1;color:${w.isBoss ? '#fda4af' : w.isElite ? '#fde047' : '#cbd5e1'}">${w.summaryTag}</span>
          <span class="muted">+${clearGold}G</span>
        </div>
      `;
    })
    .join('');

  const modBanner = state.map.modifier
    ? `<div id="map-modifier-badge" class="ui-badge" style="margin-bottom:6px;border-color:rgba(250,204,21,0.45);color:#fde047" title="${state.map.subtitle}">${ASTROLABE_ICONS.mapFlat}${state.map.modifier.tag}</div>`
    : '';

  panelWaves.innerHTML = `
    <div class="card-title">
      <span class="ui-btn-inline">${ASTROLABE_ICONS.waves}<span>${state.endlessMode ? '∞' : '波次'}</span></span>
    </div>
    ${modBanner}
    ${rows}
  `;
}

function renderModal(): void {
  renderRunModal({
    modalOverlay,
    modalContent,
    getState: () => state,
    getRunStats: () => runStats,
    getLastRunStardustReward: () => lastRunStardustReward,
    getLastEndlessSummary: () => lastEndlessSummary,
    getLastCampaignSummary: () => lastCampaignSummary,
    dispatch,
    onResizeCanvas: resizeCanvas,
    onEnterEndless: () => {
      if (dispatch({ type: 'ENTER_ENDLESS_MODE' })) {
        endlessRecorded = false;
        lastEndlessSummary = null;
        saveActiveRun(platform, state);
        updateHud();
        uiDirty = false;
      }
    },
    onStartNewRun: (seed) => {
      startSpireRun(seed && Number.isSafeInteger(seed) ? seed : null);
    },
    onShowTitleScreen: showTitleScreen,
  });
}

const hudSchoolAvatar = document.getElementById('hud-school-avatar');
let lastRenderedHudSchool: string | null = null;

function updateHud(): void {
  const activeSchoolId = normalizeSchoolId(state.schoolId ?? state.runConfig.lordId);
  if (hudSchoolAvatar && lastRenderedHudSchool !== activeSchoolId) {
    lastRenderedHudSchool = activeSchoolId;
    const school = SCHOOL_DEFS[activeSchoolId];
    hudSchoolAvatar.style.setProperty('--lord-accent', school.accent);
    hudSchoolAvatar.title = `${school.name} — ${school.shortRule}`;
    hudSchoolAvatar.innerHTML = `<img src="${getSchoolPortraitUrl(activeSchoolId)}" alt="${school.name}" loading="eager" decoding="async" />`;
  }
  const stagePrefix = state.spire ? `A${state.spire.act}` : `S${state.map.stageNumber}`;
  const fullSub = state.map.modifier
    ? `Stage ${state.map.stageNumber} · ${state.map.name} — ${state.map.subtitle} ｜ ${state.map.modifier.tag}`
    : `Stage ${state.map.stageNumber} · ${state.map.name} — ${state.map.subtitle}`;
  const poolTable = SPIRE2_POOL_LEVELS;
  const poolDef = poolTable[Math.min(poolTable.length - 1, Math.max(0, state.poolLevel - 1))]!;
  const oddsParts = poolDef.odds
    .map((pct, i) => (pct > 0 ? `T${i + 1}:${pct}%` : ''))
    .filter(Boolean)
    .join(' / ');
  mapSubtitle.textContent = stagePrefix;
  mapSubtitle.title = `${fullSub}｜抽池 ${oddsParts}`;
  hudWave.textContent = state.endlessMode ? `∞ W${state.wave}` : `${state.wave} / ${state.map.waves.length}`;
  hudHp.textContent =
    state.tempShield > 0
      ? `${state.hp}/${state.maxHp} +${state.tempShield}`
      : `${state.hp}/${state.maxHp}`;
  hudGold.textContent = `${state.gold}`;
  const steps = Math.max(0, state.path.length - 1);
  hudPath.textContent = `${steps} · ${state.baselinePathSeconds.toFixed(1)}s`;

  renderModeBanner();
  renderBossBanner();
  syncBoardFloatControls();
  syncMobileTabBadges();
  renderTouchActionBar();
  renderActionPanel();
  if (state.phase === 'SPIRE_MAP' && peekingSpireBoard) {
    panelAction.innerHTML = `
      <div class="card-title"><span>🌌 檢視棋盤中</span><span class="muted">Act ${state.spire?.act ?? 1}</span></div>
      <div class="muted" style="margin-bottom:8px">查看完畢後返回尖塔路線圖選擇下一層節點。</div>
      <button id="btn-return-spire-map" class="btn-primary" style="width:100%">🌌 返回尖塔路線圖</button>
    `;
    document.getElementById('btn-return-spire-map')?.addEventListener('click', () => {
      peekingSpireBoard = false;
      uiDirty = true;
      if (testMode) flushPresentation();
    });
  }
  renderInspector();
  renderInventory();
  renderWavePreview();
  renderModal();
  renderSpireMapOverlay(spireMapOverlay, state, screen !== 'playing' || peekingSpireBoard, {
    dispatch: (cmd) => {
      peekingSpireBoard = false;
      dispatch(cmd);
    },
    onPeekBoard: () => {
      peekingSpireBoard = true;
      uiDirty = true;
      if (testMode) flushPresentation();
    },
  });
  syncFtueGuide();
  syncCanvasSizeIfNeeded();
}

let lastBossBannerKey = '';
let lastBossArchetype = '';
let lastBossPhaseLabel = '';

function renderBossBanner(): void {
  if (
    screen !== 'playing' ||
    interaction.mode !== 'normal' ||
    settingsOpen ||
    state.phase !== 'COMBAT'
  ) {
    if (!bossBanner.classList.contains('hidden')) {
      bossBanner.classList.add('hidden');
      lastBossBannerKey = '';
    }
    if (state.phase !== 'COMBAT') {
      lastBossArchetype = '';
      lastBossPhaseLabel = '';
    }
    return;
  }
  const info =
    renderer instanceof PixiRenderer
      ? renderer.getGameFeelController().getBossBannerInfo(state)
      : computeBossBannerInfo(state);
  if (!info) {
    if (!bossBanner.classList.contains('hidden')) {
      bossBanner.classList.add('hidden');
      lastBossBannerKey = '';
    }
    lastBossArchetype = '';
    lastBossPhaseLabel = '';
    return;
  }
  if (
    lastBossArchetype === info.archetype &&
    lastBossPhaseLabel !== '' &&
    lastBossPhaseLabel !== info.phaseLabel
  ) {
    sound.play('boss_phase');
  }
  lastBossArchetype = info.archetype;
  lastBossPhaseLabel = info.phaseLabel;
  const pct = Math.round(info.hpRatio * 100);
  const key = `${info.archetype}|${info.phaseLabel}|${pct}|${info.isTransitionFlash ? 1 : 0}`;
  bossBanner.classList.remove('hidden');
  bossBanner.classList.toggle('flash', info.isTransitionFlash);
  if (key === lastBossBannerKey) return;
  lastBossBannerKey = key;
  bossBanner.style.borderColor = info.accentHex;
  bossBanner.innerHTML = `
    <div class="boss-banner-head">
      <span>👑 ${info.name}</span>
      <span class="boss-banner-phase" style="color:${info.accentHex}">${info.phaseLabel} · ${pct}%</span>
    </div>
    <div class="boss-banner-bar">
      <div class="boss-banner-fill" style="width:${pct}%;background:${info.accentHex}"></div>
    </div>
  `;
}

// Fixed-timestep simulation loop (60 Hz)
let lastTs = performance.now();
let accumulator = 0;
let hudTickAccum = 0;

let pendingTestFlush = false;

function scheduleTestFlush(): void {
  if (!testMode || pendingTestFlush) return;
  pendingTestFlush = true;
  queueMicrotask(() => {
    if (!pendingTestFlush) return;
    flushPresentation();
  });
}

function flushPresentation(): void {
  pendingTestFlush = false;
  while (state.soundQueue.length > 0) {
    sound.play(state.soundQueue.shift()!);
  }
  updateHud();
  uiDirty = false;
  renderer?.render(state, interaction);
  renderBossBanner();
}

function frame(now: number): void {
  const rawDt = Math.min(0.1, (now - lastTs) / 1000);
  lastTs = now;

  const prevPhase = state.phase;
  const prevHp = state.hp;
  const prevShield = state.tempShield;
  const prevGold = state.gold;
  const prevWave = state.wave;

  if (screen === 'playing' && !paused && !settingsOpen && !testMode) {
    accumulator += rawDt * speedMult;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 12) {
      stepSimulation(state, FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps >= 12) accumulator = 0;
  }

  if (prevPhase !== state.phase) {
    handlePhaseTransitionPersistence(prevPhase);
  }
  checkSpireActExpansion();
  syncBgmMood();

  while (state.soundQueue.length > 0) {
    sound.play(state.soundQueue.shift()!);
  }

  hudTickAccum += rawDt;
  if (
    screen === 'playing' &&
    (uiDirty ||
      prevPhase !== state.phase ||
      prevHp !== state.hp ||
      prevShield !== state.tempShield ||
      prevGold !== state.gold ||
      prevWave !== state.wave ||
      (state.phase === 'COMBAT' && hudTickAccum >= 0.25))
  ) {
    updateHud();
    uiDirty = false;
    hudTickAccum = 0;
  }

  if (screen === 'playing') {
    renderer?.render(state, interaction);
    renderBossBanner();
  }
  if (!testMode) {
    requestAnimationFrame(frame);
  }
}

interface GameTestDriver {
  readonly platformKind: string;
  getRendererKind(): RendererKind;
  getLastShakeOffset(): { x: number; y: number };
  getCamera(): CameraState;
  hexToClientPoint(coord: HexCoord): { clientX: number; clientY: number };
  getScreen(): 'title' | 'playing';
  getPhase(): GameState['phase'];
  getWave(): number;
  isEndless(): boolean;
  getTick(): number;
  getStateHash(): string;
  getPath(): HexCoord[];
  getTowerIds(): number[];
  getCandidateCount(): number;
  getCandidateColors(): string[];
  getOpenBuildHexes(count: number): HexCoord[];
  getMeta(): MetaProgression;
  showTitle(): void;
  startSpireRun(seed: number, payload?: Partial<SeedSharePayload>): string;
  startSpireCombat(seed: number, payload?: Partial<SeedSharePayload>): string;
  continueSavedRun(): boolean;
  dispatch(cmd: GameCommand): boolean;
  stepFrames(count: number): string;
  resetRun(seed: number, payload?: Partial<SeedSharePayload>): string;
  triggerVictoryForTest(): void;
  triggerDefeatForTest(): void;
  triggerSpireBossClearForTest(): void;
  setTowerTierForTest(towerId: number, tier: GemTier): boolean;
}

declare global {
  interface Window {
    __GAME_DRIVER__?: GameTestDriver;
  }
}

async function boot(): Promise<void> {
  renderer = await createGameRenderer(canvas, state, {
    forceCanvas2D,
    testMode,
    screenShakeEnabled: userSettings.screenShake,
  });
  // Refresh canvas ref in case WebGL fallback replaced a context-tainted element
  canvas = (document.getElementById('game-canvas') as HTMLCanvasElement | null) ?? canvas;
  bindCanvasEvents(canvas);
  resizeCanvas();
  applySettingsToRuntime();

  if (testMode) {
    window.__GAME_DRIVER__ = {
      platformKind: platform.kind,
      getRendererKind: () => renderer!.kind,
      getLastShakeOffset: () => renderer!.getLastShakeOffset(),
      getCamera: () => renderer!.getCamera(),
      hexToClientPoint: (coord: HexCoord) => {
        const rect = canvas.getBoundingClientRect();
        const pt = hexToScreen(coord, transform);
        return { clientX: rect.left + pt.x, clientY: rect.top + pt.y };
      },
      getScreen: () => screen,
      getPhase: () => state.phase,
      getWave: () => state.wave,
      isEndless: () => Boolean(state.endlessMode),
      getTick: () => state.tick,
      getStateHash: () => hashState(state),
      getPath: () => state.path.map((h) => ({ q: h.q, r: h.r })),
      getTowerIds: () => state.towers.map((t) => t.id),
      getCandidateCount: () => state.candidates.length,
      getCandidateColors: () => state.candidates.map((c) => c.color),
      getOpenBuildHexes: (count: number) => {
        const midQ = (state.map.start.q + state.map.goal.q) / 2;
        const midR = (state.map.start.r + state.map.goal.r) / 2;
        const candidates: Array<{ coord: HexCoord; dist: number }> = [];
        for (const [key, tile] of Object.entries(state.tiles)) {
          if (tile !== 'empty') continue;
          const [qStr, rStr] = key.split(',');
          const coord = { q: Number(qStr), r: Number(rStr) };
          if (state.candidates.some((c) => c.coord.q === coord.q && c.coord.r === coord.r)) continue;
          if (state.towers.some((t) => t.coord.q === coord.q && t.coord.r === coord.r)) continue;
          const dist = Math.abs(coord.q - midQ) + Math.abs(coord.r - midR);
          candidates.push({ coord, dist });
        }
        candidates.sort((a, b) => a.dist - b.dist || a.coord.r - b.coord.r || a.coord.q - b.coord.q);
        const out: HexCoord[] = [];
        for (const item of candidates) {
          if (!previewCandidatePlacement(state, item.coord).valid) continue;
          out.push(item.coord);
          if (out.length >= count) break;
        }
        return out;
      },
      getMeta: () => ({
        ...metaProgression,
        unlockedFeatures: [...metaProgression.unlockedFeatures],
      }),
      showTitle: () => {
        showTitleScreen(true);
        flushPresentation();
      },
      startSpireRun: (seed: number, payload?: Partial<SeedSharePayload>) => {
        startSpireRun(
          payload
            ? {
                seed,
                lordId: payload.lordId ?? metaProgression.selectedLordId ?? 'architect',
                ascension: payload.ascension ?? 0,
                rawCode: payload.rawCode ?? '',
              }
            : seed,
        );
        flushPresentation();
        return hashState(state);
      },
      startSpireCombat: (seed: number, payload?: Partial<SeedSharePayload>) => {
        startSpireRun(
          payload
            ? {
                seed,
                lordId: payload.lordId ?? metaProgression.selectedLordId ?? 'architect',
                ascension: payload.ascension ?? 0,
                rawCode: payload.rawCode ?? '',
              }
            : seed,
        );
        const firstNodeId = getSelectableSpireNodeIds(state)[0];
        if (firstNodeId) {
          dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: firstNodeId });
        }
        flushPresentation();
        return hashState(state);
      },
      continueSavedRun: () => {
        const ok = continueSavedRun();
        flushPresentation();
        return ok;
      },
      dispatch: (cmd: GameCommand) => {
        const ok = dispatch(cmd);
        if (ok) {
          updateHud();
          uiDirty = false;
        }
        return ok;
      },
      stepFrames: (count: number) => {
        for (let i = 0; i < count; i++) {
          const prev = state.phase;
          stepSimulation(state, FIXED_DT);
          if (prev !== state.phase) {
            handlePhaseTransitionPersistence(prev);
          }
        }
        flushPresentation();
        return hashState(state);
      },
      resetRun: (seed: number, payload?: Partial<SeedSharePayload>) => {
        startSpireRun(
          payload
            ? {
                seed,
                lordId: payload.lordId ?? metaProgression.selectedLordId ?? 'architect',
                ascension: payload.ascension ?? 0,
                rawCode: payload.rawCode ?? '',
              }
            : seed,
        );
        const firstNodeId = getSelectableSpireNodeIds(state)[0];
        if (firstNodeId) {
          dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: firstNodeId });
        }
        flushPresentation();
        return hashState(state);
      },
      triggerVictoryForTest: () => {
        const prev = state.phase;
        state.wave = state.map.waves.length;
        state.phase = 'VICTORY';
        handlePhaseTransitionPersistence(prev);
        flushPresentation();
      },
      triggerSpireBossClearForTest: () => {
        const sp = state.spire;
        const boss = sp?.graph.find((n) => n.kind === 'boss');
        if (!sp || !boss) return;
        sp.currentNodeId = boss.id;
        sp.activeNodeId = boss.id;
        sp.floor = boss.floor;
        state.phase = 'SPIRE_MAP';
        handleSpireWaveClear(state);
        flushPresentation();
      },
      triggerDefeatForTest: () => {
        const prev = state.phase;
        state.hp = 0;
        state.phase = 'DEFEAT';
        handlePhaseTransitionPersistence(prev);
        flushPresentation();
      },
      setTowerTierForTest: (towerId: number, tier: GemTier) => {
        const t = state.towers.find((tw) => tw.id === towerId);
        if (!t) return false;
        t.tier = tier;
        uiDirty = true;
        flushPresentation();
        return true;
      },
    };
    showTitleScreen(false);
    flushPresentation();
  } else {
    const unlockOnGesture = (): void => {
      sound.unlockAudio();
      syncBgmMood();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { once: true, passive: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });
    showTitleScreen(false);
    playIntroCinematic();
    updateHud();
    renderer?.render(state, interaction);
    lastTs = performance.now();
    requestAnimationFrame(frame);
  }
}

boot().catch((err) => {
  console.error('[Boot] Failed to initialize Spire of Prisms:', err);
});
