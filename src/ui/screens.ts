import { AWAKENINGS, GEM_SPECS, LORDS, LORDS_BY_ID, MAPS, RELICS } from '../core/data';
import {
  computeStageStars,
  type MetaProgression,
  type RunStardustReward,
} from '../core/meta';
import {
  formatSeedShareCode,
  formatSpireRunReport,
  getAwakeningUpgradeCost,
  getTowerDistinctColors,
  normalizeSchoolId,
  parseSeedShareInput,
  REFRACTION_RECIPES,
  resolveRefractionForm,
  SCHOOL_DEFS,
  SCHOOL_IDS,
  SPIRE2_FLOORS_PER_ACT,
  SPIRE2_RELICS_BY_ID,
  type SeedSharePayload,
} from '../core/simulation';
import type { GameState, LordId, SchoolId, Tower } from '../core/types';
import type { BattleSpeed, HallOfFameEntry, RunStats, UserSettings } from '../platform/storage';
import { ASTROLABE_ICONS, formatGemSymbol, statChip, type AstrolabeIconId } from './icons';
import { getSchoolPortraitUrl, renderSchoolAvatarHtml } from './school-portraits';

function escAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

let activeSchoolEscHandler: ((e: KeyboardEvent) => void) | null = null;

const SCHOOL_UI: Record<
  SchoolId,
  { icon: AstrolabeIconId; perks: Array<[AstrolabeIconId, string]>; cost?: string }
> = {
  tinker: { icon: 'wrench', perks: [['dice', '+1'], ['check', '100%']] },
  ember_mortar: { icon: 'campfire', perks: [['range', 'R2'], ['dmg', '+30%×3']], cost: '他色 75%' },
  volt_conductor: { icon: 'chain', perks: [['range', '3格'], ['dmg', '+20%×3']], cost: '他色 75%' },
  prism_lens: { icon: 'prism', perks: [['rotate', '60°'], ['dmg', '+25%×4']], cost: '他色 75%' },
  prism_weaver: { icon: 'sparkles', perks: [['dmg', '+18%'], ['rate', '+10%']], cost: '純色 80%' },
  sculptor: { icon: 'slate', perks: [['slate', '免費移'], ['shrine', '2層選']], cost: '塔傷 -12%' },
};

export async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function buildShareUrl(shareCode: string): string {
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('seed', shareCode);
    return u.toString();
  } catch {
    return `?seed=${encodeURIComponent(shareCode)}`;
  }
}

export interface TitleScreenCallbacks {
  onContinue(): void;
  onStartSpire(payload?: SeedSharePayload | null): void;
  onSelectLord(lordId: LordId): void;
  onSelectSchool?(schoolId: SchoolId): void;
  onSelectAscension(ascension: number): void;
  onOpenHallOfFame(): void;
  onOpenSettings(): void;
}

export interface HallOfFameModalCallbacks {
  onReplayEntry(entry: HallOfFameEntry): void;
  onClose(): void;
}

export interface SettingsModalCallbacks {
  onChange(next: UserSettings, rerender: boolean): void;
  onCopyRunReport?(): Promise<boolean>;
  onClearAllData(): void;
  onClose(): void;
}

export interface EndlessSummaryInfo {
  endlessWaveCleared: number;
  isNewRecord: boolean;
  highestEndlessWave: number;
}

export interface CampaignSummaryInfo {
  earnedStars: number;
  newlyUnlockedStage: number | null;
}

export interface SummaryModalCallbacks {
  onEnterEndless?(): void;
  onRetrySameSeed(): void;
  onPlayNewSeed(): void;
  onReturnTitle(): void;
}

function formatStars(stars: number): string {
  const clamped = Math.max(0, Math.min(3, Math.floor(stars)));
  return '★'.repeat(clamped) + '☆'.repeat(3 - clamped);
}

export function renderTitleScreen(
  container: HTMLElement,
  savedRun: GameState | null,
  stats: RunStats,
  meta: MetaProgression,
  _unlockAllStages: boolean,
  noticeMessage: string | null,
  callbacks: TitleScreenCallbacks,
  initialSeedInput: string | null = null,
): void {
  const noticeHtml = noticeMessage
    ? `<div id="title-notice" class="title-notice">${ASTROLABE_ICONS.warning}<span>${noticeMessage}</span></div>`
    : '';

  const selectedLord = LORDS_BY_ID[meta.selectedLordId] ?? LORDS[0]!;
  const selectedAsc = Math.max(0, Math.min(10, Math.floor(meta.selectedAscension ?? 0)));
  const selectedSchoolId = meta.selectedSchoolId ?? normalizeSchoolId(selectedLord.id);
  const selectedSchool = SCHOOL_DEFS[selectedSchoolId];

  const continueSub = savedRun
    ? savedRun.spire
      ? `${statChip('layer', `${savedRun.spire.totalFloorsCleared}/${SPIRE2_FLOORS_PER_ACT * 3}`, '層數')}${statChip('heart', `${savedRun.hp}/${savedRun.maxHp}`, '生命')}${statChip('coin', savedRun.gold, '金幣')}`
      : `${statChip('layer', `${savedRun.wave}/${savedRun.map.waves.length}`, '波次')}${statChip('heart', `${savedRun.hp}/${savedRun.maxHp}`, '生命')}${statChip('coin', savedRun.gold, '金幣')}`
    : '';

  const continueHtml = savedRun
    ? `
      <button id="btn-title-continue" class="btn-primary title-btn-lg" title="繼續上次進度">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.play}<span>繼續</span></span>
        <span class="title-btn-sub ui-chip-row">${continueSub}</span>
      </button>
    `
    : '';

  const schoolToLegacyLord: Record<SchoolId, LordId> = {
    tinker: 'architect',
    ember_mortar: 'architect',
    volt_conductor: 'architect',
    prism_lens: 'geometer',
    prism_weaver: 'gambler',
    sculptor: 'alchemist',
  };

  const lordCardsHtml = SCHOOL_IDS.map((schoolId) => {
    const active = schoolId === selectedSchoolId;
    const legacyLordId = schoolToLegacyLord[schoolId];
    const school = SCHOOL_DEFS[schoolId];
    const ui = SCHOOL_UI[schoolId];
    const portraitUrl = getSchoolPortraitUrl(schoolId);
    const tooltip = escAttr(`${school.name}｜${school.shortRule}｜${school.tradeoff}`);
    const perkRow = ui.perks.map(([ic, val]) => `<span class="school-badge">${ASTROLABE_ICONS[ic]}${val}</span>`).join('');
    const costChip = ui.cost ? `<span class="school-badge school-badge-cost">${ui.cost}</span>` : '';
    return `
      <button class="lord-showcase-card ${active ? 'selected' : ''}" data-school-id="${schoolId}" data-lord-id="${legacyLordId}" style="--lord-accent:${school.accent}" title="${tooltip}">
        <span class="lord-showcase-portrait-wrap">
          <img class="lord-showcase-portrait" src="${portraitUrl}" alt="${school.name}" loading="eager" decoding="async" />
          <span class="lord-showcase-crest" aria-hidden="true">${ASTROLABE_ICONS[ui.icon]}</span>
        </span>
        <strong class="lord-showcase-name title-heading-serif">${school.name}</strong>
        <span class="school-stat-row">${perkRow}${costChip}</span>
      </button>
    `;
  }).join('');

  const ascPillsHtml = Array.from({ length: 11 }, (_, a) => {
    const active = a === selectedAsc;
    return `<button class="asc-pill ${active ? 'selected' : ''}" data-asc="${a}" title="進階難度 A${a}">A${a}</button>`;
  }).join('');

  const statsHtml =
    stats.totalRuns > 0
      ? `<div id="title-stats" class="title-stats-quiet ui-chip-row">${statChip('layer', stats.totalRuns, '總局數')}${statChip('trophy', stats.victories, '通關')}${statChip('sword', stats.totalKills, '總擊殺')}</div>`
      : '';

  const selectOpen = container.dataset.lordSelectOpen === '1';

  container.innerHTML = `
    <div class="title-layout">
      <div class="title-hero-col title-clean-menu">
        <div class="title-eyebrow">SPIRE OF PRISMS</div>
        <h1 class="title-heading-serif title-hero-h1" title="稜鏡尖塔 · 斷光紀">稜鏡尖塔</h1>
        ${noticeHtml}
        <nav class="title-menu-stack" aria-label="主選單">
          ${continueHtml}
          <button id="btn-title-spire" class="btn-primary title-menu-primary" title="${escAttr(`踏入折光塔 · ${selectedSchool.name} · A${selectedAsc}`)}">
            <span class="ui-btn-inline">${ASTROLABE_ICONS.play}<span>開始</span></span>
            <span id="title-asc-pill" class="title-menu-badge">${renderSchoolAvatarHtml(selectedSchoolId, 20, 'title-menu-avatar')}<span>A${selectedAsc}</span></span>
          </button>
          <button id="btn-open-lord-select" class="title-menu-btn" title="選擇學派與難度">
            <span class="ui-btn-inline">${ASTROLABE_ICONS.crown}<span>學派</span></span>
          </button>
          <div class="title-menu-links">
            ${(meta.highestEndlessWave ?? 0) > 10 ? `<span id="title-endless-pill" class="title-endless-quiet">${ASTROLABE_ICONS.infinity}W${meta.highestEndlessWave}</span>` : ''}
            <button id="btn-title-hof" class="title-link-btn" title="通關殿堂">${ASTROLABE_ICONS.trophy}<span>殿堂</span></button>
            <span class="title-link-sep">·</span>
            <button id="btn-title-settings" class="title-link-btn" title="遊戲設定">${ASTROLABE_ICONS.settings}<span>設定</span></button>
          </div>
        </nav>
      </div>
    </div>

    <div id="lord-select-overlay" class="lord-select-overlay ${selectOpen ? '' : 'hidden'}" role="dialog" aria-modal="true" aria-label="學派">
      <div class="lord-select-shell">
        <div class="lord-select-head">
          <h2 class="title-heading-serif ui-btn-inline">${ASTROLABE_ICONS.crown}<span>學派</span></h2>
          <button id="btn-close-lord-select" class="btn-ctrl ui-icon-btn" title="返回" aria-label="返回">${ASTROLABE_ICONS.close}</button>
        </div>
        <div id="lord-selector" class="lord-showcase-grid">${lordCardsHtml}</div>
        <div class="lord-select-footer">
          <div class="lord-asc-wrap">
            <div id="ascension-selector" class="asc-row">${ascPillsHtml}</div>
          </div>
          <div class="lord-seed-wrap">
            <input id="input-seed" type="text" placeholder="種子碼" title="種子碼（選填，留空隨機）" value="${initialSeedInput ? initialSeedInput.replace(/"/g, '&quot;') : ''}" autocomplete="off" />
            <button id="btn-confirm-lord-start" class="btn-primary ui-btn-inline" title="${escAttr(`以「${selectedSchool.name}」A${selectedAsc} 啟程`)}">${ASTROLABE_ICONS.play}<span>啟程</span></button>
          </div>
        </div>
        ${statsHtml}
      </div>
    </div>
  `;

  const setSelectOpen = (open: boolean): void => {
    container.dataset.lordSelectOpen = open ? '1' : '0';
    document.getElementById('lord-select-overlay')?.classList.toggle('hidden', !open);
  };

  const lordOverlay = document.getElementById('lord-select-overlay');
  document.getElementById('btn-open-lord-select')?.addEventListener('click', () => setSelectOpen(true));
  document.getElementById('btn-close-lord-select')?.addEventListener('click', () => setSelectOpen(false));
  lordOverlay?.addEventListener('click', (e) => {
    if (e.target === lordOverlay) setSelectOpen(false);
  });
  if (activeSchoolEscHandler) {
    document.removeEventListener('keydown', activeSchoolEscHandler);
  }
  activeSchoolEscHandler = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && !lordOverlay?.classList.contains('hidden')) {
      setSelectOpen(false);
    }
  };
  document.addEventListener('keydown', activeSchoolEscHandler);

  container.querySelectorAll<HTMLButtonElement>('[data-school-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sid = btn.dataset.schoolId as SchoolId | undefined;
      const lid = btn.dataset.lordId as LordId | undefined;
      if (sid && callbacks.onSelectSchool) {
        container.dataset.lordSelectOpen = '1';
        callbacks.onSelectSchool(sid);
      } else if (lid) {
        container.dataset.lordSelectOpen = '1';
        callbacks.onSelectLord(lid);
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-asc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.asc);
      if (Number.isInteger(val) && val >= 0 && val <= 10) {
        container.dataset.lordSelectOpen = '1';
        callbacks.onSelectAscension(val);
      }
    });
  });

  const launchRun = (): void => {
    const input = document.getElementById('input-seed') as HTMLInputElement | null;
    const payload = parseSeedShareInput(input?.value ?? '');
    container.dataset.lordSelectOpen = '0';
    callbacks.onStartSpire(payload);
  };

  document.getElementById('btn-title-continue')?.addEventListener('click', () => {
    container.dataset.lordSelectOpen = '0';
    callbacks.onContinue();
  });
  document.getElementById('btn-title-spire')?.addEventListener('click', launchRun);
  document.getElementById('btn-confirm-lord-start')?.addEventListener('click', launchRun);
  document.getElementById('btn-title-hof')?.addEventListener('click', () => {
    callbacks.onOpenHallOfFame();
  });
  document.getElementById('btn-title-settings')?.addEventListener('click', () => {
    callbacks.onOpenSettings();
  });
}

export function renderSettingsModal(
  container: HTMLElement,
  settings: UserSettings,
  confirmingClear: boolean,
  callbacks: SettingsModalCallbacks,
): void {
  // Mutable live copy so in-place volume dragging never causes stale closures on mute/speed clicks
  let liveSettings: UserSettings = { ...settings };
  const speeds: readonly BattleSpeed[] = [1, 2, 4];
  const speedBtns = speeds
    .map(
      (sp) =>
        `<button data-default-speed="${sp}" class="${liveSettings.defaultSpeed === sp ? 'btn-active' : ''}">${sp}x</button>`,
    )
    .join('');

  const volPct = Math.round(liveSettings.volume * 100);
  const bgmPct = Math.round(liveSettings.bgmVolume * 100);
  container.innerHTML = `
    <h2 class="ui-btn-inline">${ASTROLABE_ICONS.settings}<span>設定</span></h2>
    <div class="settings-list settings-list-compact">
      <div class="settings-row" title="關閉所有音效與動態背景音樂">
        <span class="settings-label">${liveSettings.muted ? ASTROLABE_ICONS.soundOff : ASTROLABE_ICONS.soundOn}<strong>靜音</strong></span>
        <button id="set-muted" class="ui-btn-inline ${liveSettings.muted ? 'btn-active' : ''}" aria-label="靜音">${liveSettings.muted ? `${ASTROLABE_ICONS.soundOff}<span>關</span>` : `${ASTROLABE_ICONS.soundOn}<span>開</span>`}</button>
      </div>

      <div class="settings-row" title="SFX 音效音量">
        <span class="settings-label">${ASTROLABE_ICONS.soundOn}<strong>音效</strong><span id="set-vol-label" class="ui-num-muted">${volPct}%</span></span>
        <input id="set-volume" type="range" min="0" max="100" step="5" value="${volPct}" aria-label="音效音量" />
      </div>

      <div class="settings-row" title="BGM 氛圍音樂音量">
        <span class="settings-label">${ASTROLABE_ICONS.waves}<strong>音樂</strong><span id="set-bgm-label" class="ui-num-muted">${bgmPct}%</span></span>
        <input id="set-bgm-volume" type="range" min="0" max="100" step="5" value="${bgmPct}" aria-label="音樂音量" />
      </div>

      <div class="settings-row" title="暴擊、合成與 Boss 轉階段鏡頭震動">
        <span class="settings-label">${ASTROLABE_ICONS.shake}<strong>震動</strong></span>
        <button id="set-screen-shake" class="ui-btn-inline ${liveSettings.screenShake ? 'btn-active' : ''}" aria-label="螢幕震動">${liveSettings.screenShake ? `${ASTROLABE_ICONS.check}<span>開</span>` : `${ASTROLABE_ICONS.close}<span>關</span>`}</button>
      </div>

      <div class="settings-row" title="關閉飄字、粒子與光暈以提升清晰度">
        <span class="settings-label">${liveSettings.minimalVisual ? ASTROLABE_ICONS.eye : ASTROLABE_ICONS.sparkles}<strong>特效</strong></span>
        <button id="set-minimal-visual" class="ui-btn-inline ${liveSettings.minimalVisual ? 'btn-active' : ''}" aria-label="特效模式">${liveSettings.minimalVisual ? `${ASTROLABE_ICONS.eye}<span>極簡</span>` : `${ASTROLABE_ICONS.sparkles}<span>標準</span>`}</button>
      </div>

      <div class="settings-row" title="預設戰鬥倍速">
        <span class="settings-label">${ASTROLABE_ICONS.speed}<strong>倍速</strong></span>
        <div class="action-row" style="margin-top:0;width:148px">${speedBtns}</div>
      </div>

      <div class="settings-row" title="棋盤視角模式（快捷鍵 V）">
        <span class="settings-label">${liveSettings.viewMode === '2.5d' ? ASTROLABE_ICONS.cube : ASTROLABE_ICONS.mapFlat}<strong>視角</strong></span>
        <button id="set-view-mode" class="ui-btn-inline ${liveSettings.viewMode === '2.5d' ? 'btn-active' : ''}" aria-label="棋盤視角">${liveSettings.viewMode === '2.5d' ? `${ASTROLABE_ICONS.cube}<span>2.5D</span>` : `${ASTROLABE_ICONS.mapFlat}<span>2D</span>`}</button>
      </div>

      <div class="settings-row" title="手機觸控落子模式">
        <span class="settings-label">${ASTROLABE_ICONS.touch}<strong>觸控</strong></span>
        <button id="set-touch-mode" class="ui-btn-inline ${liveSettings.touchConfirmMode === 'preview' ? 'btn-active' : ''}" aria-label="觸控模式">${liveSettings.touchConfirmMode === 'preview' ? `${ASTROLABE_ICONS.touch}<span>預覽</span>` : `${ASTROLABE_ICONS.action}<span>直放</span>`}</button>
      </div>

      <div class="settings-row" title="五色寶石標記專屬幾何符號（▲紅 ◆藍 ●黃 ■綠 ✦紫）">
        <span class="settings-label">${ASTROLABE_ICONS.palette}<strong>色盲</strong></span>
        <button id="set-colorblind-mode" class="ui-btn-inline ${liveSettings.colorblindMode ? 'btn-active' : ''}" aria-label="色盲符號">${liveSettings.colorblindMode ? `${ASTROLABE_ICONS.check}<span>開</span>` : `${ASTROLABE_ICONS.close}<span>關</span>`}</button>
      </div>

      <div class="settings-row" title="脈衝高亮指引（無文字橫幅）">
        <span class="settings-label">${ASTROLABE_ICONS.hint}<strong>引導</strong></span>
        <button id="set-tutorial-guide" class="ui-btn-inline ${!liveSettings.tutorialDismissed ? 'btn-active' : ''}" aria-label="操作引導">${!liveSettings.tutorialDismissed ? `${ASTROLABE_ICONS.check}<span>開</span>` : `${ASTROLABE_ICONS.close}<span>關</span>`}</button>
      </div>

      ${
        callbacks.onCopyRunReport
          ? `<div class="settings-row" title="複製目前盤面的迷宮圖、塔位、石板與遺物戰報">
        <span class="settings-label">${ASTROLABE_ICONS.copy}<strong>戰報</strong></span>
        <button id="set-copy-run-report" class="ui-btn-inline" aria-label="複製盤面戰報">${ASTROLABE_ICONS.copy}<span>複製</span></button>
      </div>`
          : ''
      }

      <div class="settings-row settings-danger" title="永久移除存檔、殿堂與統計">
        <span class="settings-label">${ASTROLABE_ICONS.trash}<strong>存檔</strong></span>
        <button id="set-clear-data" class="ui-btn-inline ${confirmingClear ? 'btn-danger' : ''}" aria-label="清除存檔">${confirmingClear ? `${ASTROLABE_ICONS.warning}<span>確認</span>` : `${ASTROLABE_ICONS.trash}<span>清除</span>`}</button>
      </div>
    </div>

    <div class="action-row" style="margin-top:14px">
      <button id="set-close" class="btn-primary ui-btn-inline">${ASTROLABE_ICONS.check}<span>完成</span></button>
    </div>
  `;

  document.getElementById('set-muted')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, muted: !liveSettings.muted };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-screen-shake')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, screenShake: !liveSettings.screenShake };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-minimal-visual')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, minimalVisual: !liveSettings.minimalVisual };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-view-mode')?.addEventListener('click', () => {
    liveSettings = {
      ...liveSettings,
      viewMode: liveSettings.viewMode === '2.5d' ? '2d' : '2.5d',
    };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-touch-mode')?.addEventListener('click', () => {
    liveSettings = {
      ...liveSettings,
      touchConfirmMode: liveSettings.touchConfirmMode === 'preview' ? 'instant' : 'preview',
    };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-colorblind-mode')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, colorblindMode: !liveSettings.colorblindMode };
    callbacks.onChange(liveSettings, true);
  });

  document.getElementById('set-tutorial-guide')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, tutorialDismissed: !liveSettings.tutorialDismissed };
    callbacks.onChange(liveSettings, true);
  });

  const volSlider = document.getElementById('set-volume') as HTMLInputElement | null;
  volSlider?.addEventListener('input', () => {
    const val = Number(volSlider.value);
    const lbl = document.getElementById('set-vol-label');
    if (lbl) lbl.textContent = `${val}%`;
    liveSettings = { ...liveSettings, volume: val / 100 };
    // Keep slider DOM node alive during continuous drag / keyboard adjustment!
    callbacks.onChange(liveSettings, false);
  });

  const bgmSlider = document.getElementById('set-bgm-volume') as HTMLInputElement | null;
  bgmSlider?.addEventListener('input', () => {
    const val = Number(bgmSlider.value);
    const lbl = document.getElementById('set-bgm-label');
    if (lbl) lbl.textContent = `${val}%`;
    liveSettings = { ...liveSettings, bgmVolume: val / 100 };
    callbacks.onChange(liveSettings, false);
  });

  container.querySelectorAll<HTMLButtonElement>('[data-default-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sp = Number(btn.dataset.defaultSpeed) as BattleSpeed;
      liveSettings = { ...liveSettings, defaultSpeed: sp };
      callbacks.onChange(liveSettings, true);
    });
  });

  document.getElementById('set-copy-run-report')?.addEventListener('click', async (ev) => {
    if (!callbacks.onCopyRunReport) return;
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await callbacks.onCopyRunReport();
    btn.innerHTML = ok
      ? `${ASTROLABE_ICONS.check}<span>已複製</span>`
      : `${ASTROLABE_ICONS.warning}<span>失敗</span>`;
  });

  document.getElementById('set-clear-data')?.addEventListener('click', () => {
    callbacks.onClearAllData();
  });

  document.getElementById('set-close')?.addEventListener('click', () => {
    callbacks.onClose();
  });
}

export function renderSummaryModal(
  container: HTMLElement,
  state: GameState,
  stats: RunStats,
  _stardustReward: RunStardustReward | null,
  callbacks: SummaryModalCallbacks,
  endlessSummary: EndlessSummaryInfo | null = null,
  campaignSummary: CampaignSummaryInfo | null = null,
): void {
  const won = state.phase === 'VICTORY';
  const isEndlessDefeat = Boolean(state.endlessMode && state.phase === 'DEFEAT');
  const earnedStars = campaignSummary?.earnedStars ?? (won ? computeStageStars(state.hp, state.maxHp) : 0);
  const newlyUnlockedMap =
    campaignSummary?.newlyUnlockedStage != null
      ? MAPS.find((m) => m.stageNumber === campaignSummary.newlyUnlockedStage) ?? null
      : null;

  const victoryStarsHtml = won
    ? `
      <div id="victory-stars-box" class="summary-stars-box" title="血量 ≥ 50% 獲 ★★，滿血獲 ★★★">
        <span class="summary-stars">${formatStars(earnedStars)}</span>
        ${newlyUnlockedMap ? `<span class="ui-badge" style="color:#38bdf8">Stage ${newlyUnlockedMap.stageNumber}</span>` : ''}
      </div>
    `
    : '';

  const endlessHtml = isEndlessDefeat
    ? `
      <div id="endless-summary-box" class="summary-stars-box" style="border-color:rgba(192,132,252,0.55);color:#e9d5ff">
        ${statChip('infinity', `W${state.wave}`, '止步波次')}
        ${statChip('plus', Math.max(0, state.wave - 1 - state.map.waves.length), '完成無盡波數')}
        ${endlessSummary?.isNewRecord ? `<span class="ui-badge" style="color:#fde047">${ASTROLABE_ICONS.trophy} NEW</span>` : ''}
      </div>
    `
    : '';

  const shareCode = formatSeedShareCode(state.seed, state.runConfig.lordId, state.runConfig.ascension);
  const progressChips = state.spire
    ? `${statChip('layer', `${state.spire.totalFloorsCleared}/${SPIRE2_FLOORS_PER_ACT * 3}`, '層數')}${statChip('heart', `${state.hp}/${state.maxHp}`, '生命')}`
    : `${statChip('layer', `${state.wave}/${state.map.waves.length}`, '波次')}${statChip('heart', `${state.hp}/${state.maxHp}`, '生命')}`;
  const heading = won
    ? state.spire
      ? `${ASTROLABE_ICONS.trophy}<span>登頂</span>`
      : `${ASTROLABE_ICONS.crown}<span>通關</span>`
    : isEndlessDefeat
      ? `${ASTROLABE_ICONS.infinity}<span>W${state.wave}</span>`
      : `${ASTROLABE_ICONS.skull}<span>失守</span>`;
  const headingTitle = won ? (state.spire ? '稜鏡尖塔登頂勝利' : `Stage ${state.map.stageNumber} 通關`) : isEndlessDefeat ? `無盡止步 W${state.wave}` : '防線失守';
  const headingColor = won ? '#4ade80' : isEndlessDefeat ? '#c084fc' : '#fb7185';

  const nextEndlessWave = state.map.waves.length + 1;
  const enterEndlessBtn =
    won && !state.spire && callbacks.onEnterEndless
      ? `<button id="btn-enter-endless" class="btn-gold ui-btn-inline" title="挑戰無盡模式 W${nextEndlessWave}+">${ASTROLABE_ICONS.infinity}<span>W${nextEndlessWave}+</span></button>`
      : '';

  const summarySchoolId = normalizeSchoolId(state.schoolId ?? state.runConfig.lordId);
  const relicChips = state.relics
    .map((id) => {
      const def = RELICS[id] ?? SPIRE2_RELICS_BY_ID[id];
      return `<span class="ui-badge" title="${escAttr(def?.name ?? id)}">${ASTROLABE_ICONS.relic}${(def?.name ?? id).slice(0, 4)}</span>`;
    })
    .join('');

  container.innerHTML = `
    <div class="summary-heading-row">
      ${renderSchoolAvatarHtml(summarySchoolId, 48)}
      <div>
        <h2 class="ui-btn-inline" style="color:${headingColor}" title="${escAttr(headingTitle)}">${heading}</h2>
        <div class="ui-chip-row" style="margin-top:4px"><span class="ui-badge">A${state.runConfig.ascension}</span>${progressChips}</div>
      </div>
    </div>
    <div id="summary-share-box" class="share-code-box">
      <code class="share-code-val">${shareCode}</code>
      <button id="btn-copy-share-code" class="title-btn-sm ui-icon-btn" title="複製分享碼" aria-label="複製分享碼">${ASTROLABE_ICONS.copy}</button>
      <button id="btn-copy-share-url" class="title-btn-sm ui-icon-btn" title="複製連結" aria-label="複製連結">${ASTROLABE_ICONS.link}</button>
      <button id="btn-copy-run-report" class="title-btn-sm ui-btn-inline" title="複製完整戰報與迷宮圖" aria-label="複製戰報與迷宮">${ASTROLABE_ICONS.copy}<span>戰報</span></button>
    </div>
    <div class="summary-stat-grid">
      <div class="summary-stat-tile" title="總擊殺">${ASTROLABE_ICONS.sword}<strong>${state.totalKills}</strong></div>
      <div class="summary-stat-tile" title="總漏怪">${ASTROLABE_ICONS.skull}<strong>${state.totalLeaks}</strong></div>
      <div class="summary-stat-tile" title="合成次數">${ASTROLABE_ICONS.merge}<strong>${state.totalMerges}</strong></div>
      <div class="summary-stat-tile" title="鑲嵌次數">${ASTROLABE_ICONS.pool}<strong>${state.totalSockets}</strong></div>
    </div>
    ${relicChips ? `<div class="ui-chip-row" style="margin-top:8px;flex-wrap:wrap">${relicChips}</div>` : ''}
    ${victoryStarsHtml}
    ${endlessHtml}
    <div class="ui-chip-row" style="margin-top:10px;justify-content:center;opacity:0.78">
      ${statChip('layer', stats.totalRuns, '總局數')}
      ${statChip('trophy', stats.victories, '通關')}
    </div>
    <div class="action-row" style="margin-top:14px">
      ${enterEndlessBtn}
      <button id="btn-retry-seed" class="ui-btn-inline" title="同種子重挑 (#${state.seed})">${ASTROLABE_ICONS.restart}<span>#${state.seed}</span></button>
      <button id="btn-play-again" class="btn-primary ui-btn-inline" title="換新種子再戰">${ASTROLABE_ICONS.sparkles}<span>新局</span></button>
      <button id="btn-back-title" class="ui-btn-inline" title="返回主選單">${ASTROLABE_ICONS.menu}<span>選單</span></button>
    </div>
  `;

  document.getElementById('btn-copy-share-code')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await copyTextWithFallback(shareCode);
    btn.innerHTML = ok ? ASTROLABE_ICONS.check : ASTROLABE_ICONS.warning;
  });
  document.getElementById('btn-copy-share-url')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await copyTextWithFallback(buildShareUrl(shareCode));
    btn.innerHTML = ok ? ASTROLABE_ICONS.check : ASTROLABE_ICONS.warning;
  });
  document.getElementById('btn-copy-run-report')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await copyTextWithFallback(formatSpireRunReport(state));
    btn.innerHTML = ok
      ? `${ASTROLABE_ICONS.check}<span>已複製</span>`
      : `${ASTROLABE_ICONS.warning}<span>失敗</span>`;
  });
  document.getElementById('btn-enter-endless')?.addEventListener('click', () => callbacks.onEnterEndless?.());
  document.getElementById('btn-retry-seed')?.addEventListener('click', () => callbacks.onRetrySameSeed());
  document.getElementById('btn-play-again')?.addEventListener('click', () => callbacks.onPlayNewSeed());
  document.getElementById('btn-back-title')?.addEventListener('click', () => callbacks.onReturnTitle());
}

export function renderHallOfFameModal(
  container: HTMLElement,
  entries: readonly HallOfFameEntry[],
  callbacks: HallOfFameModalCallbacks,
  victoriesOnly = false,
  colorblindMode = false,
): void {
  const totalWins = entries.filter((e) => e.victory).length;
  const bestAsc = entries.reduce((acc, e) => (e.victory && e.ascension > acc ? e.ascension : acc), -1);
  const bestFloors = entries.reduce((acc, e) => Math.max(acc, e.floorsCleared), 0);
  const visible = victoriesOnly ? entries.filter((e) => e.victory) : entries;

  const cardsHtml =
    visible.length === 0
      ? `<div class="empty-icon-state" title="尚無符合條件的尖塔紀錄">${ASTROLABE_ICONS.trophy}<span>—</span></div>`
      : visible
          .map((e, idx) => {
            const schoolId = normalizeSchoolId(e.schoolId ?? e.lordId);
            const school = SCHOOL_DEFS[schoolId];
            const gem = GEM_SPECS[e.primaryColor];
            const badge = e.victory
              ? `<span class="hof-badge hof-win" title="登頂">${ASTROLABE_ICONS.trophy}</span>`
              : `<span class="hof-badge hof-loss" title="止步">${ASTROLABE_ICONS.skull}</span>`;
            const dateStr = e.recordedAt.slice(0, 10);
            return `
              <div class="hof-card ${e.victory ? 'is-win' : ''}">
                <div class="hof-card-top">
                  <div class="hof-card-title">
                    ${renderSchoolAvatarHtml(schoolId, 28)}
                    ${badge}
                    <strong>${school.name}</strong>
                    <span class="hof-asc">A${e.ascension}</span>
                    <span class="ui-badge">A${e.actReached} · ${e.floorsCleared}/27</span>
                  </div>
                  <span class="muted hof-date">${dateStr}</span>
                </div>
                <div class="hof-card-meta ui-chip-row">
                  ${statChip('heart', `${e.hpRemaining}/${e.maxHp}`, '剩餘生命')}
                  <span class="ui-stat-chip" style="color:${gem.hexFill}" title="${gem.name}">${formatGemSymbol(e.primaryColor, colorblindMode)}</span>
                  ${statChip('tower', e.towerCount, '塔數')}
                  ${statChip('relic', e.relicCount, '遺物')}
                  ${statChip('slate', e.slatesPlaced, '石板')}
                  ${statChip('checkpoint', e.checkpointsPlaced, '中繼點')}
                  ${statChip('sword', e.totalKills, '擊殺')}
                </div>
                <div class="hof-card-actions">
                  <code class="share-code-val">${e.shareCode}</code>
                  <button class="title-btn-sm ui-icon-btn" data-hof-copy="${idx}" title="複製分享碼" aria-label="複製分享碼">${ASTROLABE_ICONS.copy}</button>
                  ${e.reportText ? `<button class="title-btn-sm ui-btn-inline" data-hof-report="${idx}" title="複製戰報與迷宮圖" aria-label="複製戰報與迷宮">${ASTROLABE_ICONS.copy}<span>戰報</span></button>` : ''}
                  <button class="title-btn-sm btn-primary ui-btn-inline" data-hof-replay="${idx}" title="復盤此局">${ASTROLABE_ICONS.play}<span>復盤</span></button>
                </div>
              </div>
            `;
          })
          .join('');

  container.innerHTML = `
    <div class="hof-header">
      <h2 class="ui-btn-inline">${ASTROLABE_ICONS.trophy}<span>殿堂</span></h2>
      <div class="hof-filter-row">
        <button id="btn-hof-all" class="title-btn-sm ${!victoriesOnly ? 'btn-primary' : ''}">全部 ${entries.length}</button>
        <button id="btn-hof-wins" class="title-btn-sm ${victoriesOnly ? 'btn-primary' : ''}">通關 ${totalWins}</button>
      </div>
    </div>
    <div class="hof-stats-bar ui-chip-row">
      ${statChip('layer', `${entries.length}/30`, '總收錄')}
      ${statChip('trophy', totalWins, '登頂次數')}
      ${statChip('crown', bestAsc >= 0 ? `A${bestAsc}` : '—', '最高通關進階')}
      ${statChip('path', `${bestFloors}/27`, '最高層數')}
    </div>
    <div class="hof-list">${cardsHtml}</div>
    <div class="action-row" style="margin-top:12px">
      <button id="btn-hof-close" class="btn-primary ui-btn-inline">${ASTROLABE_ICONS.close}<span>關閉</span></button>
    </div>
  `;

  document.getElementById('btn-hof-all')?.addEventListener('click', () => {
    renderHallOfFameModal(container, entries, callbacks, false, colorblindMode);
  });
  document.getElementById('btn-hof-wins')?.addEventListener('click', () => {
    renderHallOfFameModal(container, entries, callbacks, true, colorblindMode);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hof-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.hofCopy);
      const item = visible[idx];
      if (!item) return;
      const ok = await copyTextWithFallback(item.shareCode);
      btn.innerHTML = ok ? ASTROLABE_ICONS.check : ASTROLABE_ICONS.warning;
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hof-report]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.hofReport);
      const item = visible[idx];
      if (!item?.reportText) return;
      const ok = await copyTextWithFallback(item.reportText);
      btn.innerHTML = ok
        ? `${ASTROLABE_ICONS.check}<span>已複製</span>`
        : `${ASTROLABE_ICONS.warning}<span>失敗</span>`;
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hof-replay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.hofReplay);
      const item = visible[idx];
      if (item) callbacks.onReplayEntry(item);
    });
  });
  document.getElementById('btn-hof-close')?.addEventListener('click', () => callbacks.onClose());
}

export interface AwakeningRecipesCallbacks {
  onAwakenTower?: (towerId: number, awakeningId: string) => void;
  onClose(): void;
}

export function renderAwakeningRecipesModal(
  container: HTMLElement,
  state: GameState,
  selectedTower: Tower | null,
  callbacks: AwakeningRecipesCallbacks,
): void {
  const isActionablePhase =
    state.phase !== 'VICTORY' && state.phase !== 'DEFEAT' && state.phase !== 'REWARD';

  const towerContextHtml = selectedTower
    ? (() => {
        const spec = GEM_SPECS[selectedTower.color];
        const socks = selectedTower.elementSockets
          .map((s) => `<span class="recipe-color-chip"><i style="background:${GEM_SPECS[s.color].hexFill}"></i>T${s.tier}</span>`)
          .join('');
        return `
          <div class="ui-chip-row" style="margin-bottom:10px">
            <span class="recipe-color-chip" style="border-color:${spec.hexFill}"><i style="background:${spec.hexFill}"></i>T${selectedTower.tier}</span>
            ${socks}
            ${statChip('coin', state.gold, '金幣')}
          </div>
        `;
      })()
    : '';

  if (state.spire2Mode) {
    const activeForm = selectedTower
      ? resolveRefractionForm(getTowerDistinctColors(selectedTower), selectedTower.tier)
      : null;
    const towerColors = selectedTower ? new Set(getTowerDistinctColors(selectedTower)) : null;
    const spire2Groups: Array<{ count: number; label: string }> = [
      { count: 2, label: '2色 · ≥T3' },
      { count: 3, label: '3色 · ≥T4' },
    ];
    const spire2Sections = spire2Groups
      .map(({ count, label }) => {
        const defs = REFRACTION_RECIPES.filter((r) => r.requiredPrimaries.length === count);
        if (defs.length === 0) return '';
        const cards = defs
          .map((rec) => {
            const isActive = activeForm?.id === rec.id;
            const tierOk = selectedTower ? selectedTower.tier >= rec.minTier : false;
            const colorChips = rec.requiredPrimaries
              .map((c) => {
                const g = GEM_SPECS[c];
                const hasColor = towerColors ? towerColors.has(c) : false;
                const statusCls = !selectedTower
                  ? 'recipe-chip-neutral'
                  : hasColor && tierOk
                    ? 'recipe-chip-ok'
                    : hasColor
                      ? 'recipe-chip-low'
                      : 'recipe-chip-miss';
                const statusTxt = !selectedTower ? '' : hasColor ? '✓' : `≥T${rec.minTier}`;
                return `<span class="recipe-color-chip ${statusCls}" title="${g.name}"><i style="background:${g.hexFill}"></i>${statusTxt}</span>`;
              })
              .join('');
            const statusHtml = isActive
              ? `<span class="recipe-status-done ui-btn-inline" title="已啟動">${ASTROLABE_ICONS.check}</span>`
              : `<span class="ui-badge">免費</span>`;
            return `
              <div class="recipe-card ${isActive ? 'recipe-card-done' : ''}" style="border-color:${isActive ? rec.colorHex : 'rgba(148,163,184,0.22)'}" title="${escAttr(`${rec.name}｜主色或鑲嵌湊齊並達 T${rec.minTier} 自動生效｜${rec.summary}`)}">
                <div class="recipe-card-head">
                  <strong style="color:${rec.colorHex}">✦ ${rec.name}</strong>
                  ${statusHtml}
                </div>
                <div class="recipe-chip-row">${colorChips}</div>
                <div class="recipe-short-tag">${rec.summary}</div>
              </div>
            `;
          })
          .join('');
        return `
          <div class="recipe-group">
            <div class="recipe-group-title">${label}</div>
            <div class="recipe-grid">${cards}</div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="hof-header">
        <h2 class="ui-btn-inline">${ASTROLABE_ICONS.recipe}<span>配方</span></h2>
        <span class="ui-badge">${REFRACTION_RECIPES.length}</span>
      </div>
      ${towerContextHtml}
      <div class="recipe-scroll">${spire2Sections}</div>
      <div class="action-row" style="margin-top:12px">
        <button id="recipes-close" class="btn-primary ui-btn-inline">${ASTROLABE_ICONS.close}<span>關閉</span></button>
      </div>
    `;
    document.getElementById('recipes-close')?.addEventListener('click', () => {
      callbacks.onClose();
    });
    return;
  }

  const groups: Array<{ count: number; label: string }> = [
    { count: 2, label: '2色 · ≥T2' },
    { count: 3, label: '3色 · ≥T3' },
    { count: 4, label: '4色 · ≥T4/T3' },
    { count: 5, label: '5色 · ≥T4/T3' },
  ];

  const sectionsHtml = groups
    .map(({ count, label }) => {
      const defs = AWAKENINGS.filter((a) => a.colors.length === count);
      if (defs.length === 0) return '';
      const cards = defs
        .map((def) => {
          const isCurrent = selectedTower?.awakeningId === def.id;
          const upgradeCost = selectedTower ? getAwakeningUpgradeCost(selectedTower, def.id, state) : null;
          const isEligible = upgradeCost !== null;
          const carrierOk = selectedTower ? selectedTower.tier >= def.minCarrierTier : false;

          const colorChips = def.colors
            .map((c) => {
              const g = GEM_SPECS[c];
              let statusCls = 'recipe-chip-neutral';
              let statusTxt = '';
              if (selectedTower) {
                if (selectedTower.overcharge >= 2) {
                  statusCls = 'recipe-chip-ok';
                  statusTxt = '✓';
                } else if (c === selectedTower.color) {
                  statusCls = carrierOk ? 'recipe-chip-ok' : 'recipe-chip-low';
                  statusTxt = `T${selectedTower.tier}`;
                } else {
                  const sock = selectedTower.elementSockets.find((s) => s.color === c);
                  if (sock && sock.tier >= def.minSocketTier) {
                    statusCls = 'recipe-chip-ok';
                    statusTxt = `T${sock.tier}`;
                  } else if (sock) {
                    statusCls = 'recipe-chip-low';
                    statusTxt = `T${sock.tier}`;
                  } else {
                    statusCls = 'recipe-chip-miss';
                    statusTxt = `≥T${def.minSocketTier}`;
                  }
                }
              }
              return `<span class="recipe-color-chip ${statusCls}" title="${g.name}"><i style="background:${g.hexFill}"></i>${statusTxt}</span>`;
            })
            .join('');

          let badgeActionHtml = `<span class="recipe-cost ui-btn-inline">${ASTROLABE_ICONS.coin}${def.cost}</span>`;
          if (isCurrent) {
            badgeActionHtml = `<span class="recipe-status-done ui-btn-inline" title="已覺醒">${ASTROLABE_ICONS.check}</span>`;
          } else if (isEligible && selectedTower && callbacks.onAwakenTower) {
            const canAfford = isActionablePhase && state.gold >= upgradeCost;
            badgeActionHtml = `<button class="btn-mini btn-gold ui-btn-inline" data-codex-awaken="${def.id}" ${canAfford ? '' : 'disabled'} title="覺醒">${ASTROLABE_ICONS.sparkles}${upgradeCost}</button>`;
          }

          return `
            <div class="recipe-card ${isCurrent ? 'recipe-card-done' : isEligible ? 'recipe-card-ready' : ''}" style="border-color:${isEligible || isCurrent ? def.primaryColor : 'rgba(148,163,184,0.22)'}" title="${escAttr(`${def.name}｜基底≥T${def.minCarrierTier} 輔助≥T${def.minSocketTier}｜${def.description}`)}">
              <div class="recipe-card-head">
                <strong style="color:${def.secondaryColor}">${def.badge} ${def.name}</strong>
                ${badgeActionHtml}
              </div>
              <div class="recipe-chip-row">${colorChips}</div>
              <div class="recipe-short-tag">${def.shortTag}</div>
            </div>
          `;
        })
        .join('');

      return `
        <div class="recipe-group">
          <div class="recipe-group-title">${label}</div>
          <div class="recipe-grid">${cards}</div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="hof-header">
      <h2 class="ui-btn-inline">${ASTROLABE_ICONS.recipe}<span>配方</span></h2>
      <span class="ui-badge">${AWAKENINGS.length}</span>
    </div>
    ${towerContextHtml}
    <div class="recipe-scroll">${sectionsHtml}</div>
    <div class="action-row" style="margin-top:12px">
      <button id="recipes-close" class="btn-primary ui-btn-inline">${ASTROLABE_ICONS.close}<span>關閉</span></button>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-codex-awaken]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedTower && callbacks.onAwakenTower) {
        callbacks.onAwakenTower(selectedTower.id, btn.dataset.codexAwaken!);
      }
    });
  });

  document.getElementById('recipes-close')?.addEventListener('click', () => {
    callbacks.onClose();
  });
}
