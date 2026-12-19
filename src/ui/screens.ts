import { AWAKENINGS, GEM_SPECS, LORDS_BY_ID, MAPS, MAPS_BY_ID, RELICS, TIER_NAMES } from '../core/data';
import {
  computeStageStars,
  isStageUnlocked,
  type MetaProgression,
  type RunStardustReward,
} from '../core/meta';
import {
  formatSeedShareCode,
  getAwakeningUpgradeCost,
  parseSeedShareInput,
  type SeedSharePayload,
} from '../core/simulation';
import type { GameState, Tower } from '../core/types';
import type { BattleSpeed, HallOfFameEntry, RunStats, UserSettings } from '../platform/storage';

async function copyTextWithFallback(text: string): Promise<boolean> {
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
  onStartNew(seed: number | null): void;
  onSelectMap(mapId: string): void;
  onStartSpire?(payload?: SeedSharePayload | null): void;
  onOpenHallOfFame?(): void;
  onOpenSettings(): void;
}

export interface HallOfFameModalCallbacks {
  onReplayEntry(entry: HallOfFameEntry): void;
  onClose(): void;
}

export interface SettingsModalCallbacks {
  onChange(next: UserSettings, rerender: boolean): void;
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
  unlockAllStages: boolean,
  noticeMessage: string | null,
  callbacks: TitleScreenCallbacks,
  initialSeedInput: string | null = null,
): void {
  const noticeHtml = noticeMessage
    ? `<div id="title-notice" class="title-notice">⚠️ ${noticeMessage}</div>`
    : '';

  const stageRecords = meta.stageRecords ?? {};
  const totalStars = MAPS.reduce((sum, m) => sum + (stageRecords[m.id]?.stars ?? 0), 0);
  const maxStars = MAPS.length * 3;
  const clearedStages = MAPS.filter((m) => (stageRecords[m.id]?.stars ?? 0) > 0).length;

  const requestedMap = meta.selectedMapId ? MAPS_BY_ID[meta.selectedMapId] : undefined;
  const selectedMap =
    requestedMap && isStageUnlocked(requestedMap.stageNumber, meta, unlockAllStages)
      ? requestedMap
      : MAPS[0]!;

  const renderStageCards = (mapsSlice: readonly (typeof MAPS)[number][]): string =>
    mapsSlice
      .map((m) => {
        const unlocked = isStageUnlocked(m.stageNumber, meta, unlockAllStages);
        const selected = unlocked && selectedMap.id === m.id;
        const rec = stageRecords[m.id];
        const bestStars = rec?.stars ?? 0;
        const endlessBest = rec?.highestEndlessWave ?? 0;
        const tagText = m.modifier ? m.modifier.tag : m.subtitle;

        const statusBadge = selected
          ? '<span class="stage-selected-tag">✓ 出征中</span>'
          : !unlocked
            ? '<span class="stage-lock-tag">🔒 未解鎖</span>'
            : `<span class="stage-stars ${bestStars > 0 ? 'earned' : ''}">${formatStars(bestStars)}</span>`;

        const subMeta = unlocked
          ? `<span class="stage-stars-inline ${bestStars > 0 ? 'earned' : ''}">${selected ? formatStars(bestStars) : ''}</span>${
              endlessBest > m.waves.length ? `<span class="stage-endless-tag">♾️ W${endlessBest}</span>` : ''
            }`
          : `<span class="muted">通關 Stage ${m.stageNumber - 1} 解鎖</span>`;

        return `
          <button
            type="button"
            class="lord-card stage-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}"
            data-map-id="${m.id}"
            ${unlocked ? '' : 'disabled'}
          >
            <div class="lord-card-head">
              <span>Stage ${m.stageNumber} · ${m.name}</span>
              <span class="stage-wave-pill">${m.waves.length}W</span>
              ${statusBadge}
            </div>
            <div class="lord-card-perk stage-card-desc">${tagText}</div>
            <div class="stage-card-meta">${subMeta}</div>
          </button>
        `;
      })
      .join('');

  const ch1Maps = MAPS.filter((m) => m.stageNumber <= 7);
  const ch2Maps = MAPS.filter((m) => m.stageNumber > 7);
  const ch1Html = renderStageCards(ch1Maps);
  const ch2Html = renderStageCards(ch2Maps);

  const continueHtml = savedRun
    ? `
      <button id="btn-title-continue" class="btn-primary title-btn-lg">
        <span>▶ 繼續上次進度</span>
        <span class="title-btn-sub">Stage ${savedRun.map.stageNumber} · ${savedRun.map.name} · ${savedRun.endlessMode ? `♾️ 無盡 W${savedRun.wave}` : `第 ${savedRun.wave}/${savedRun.map.waves.length} 波`} · ❤️ ${savedRun.hp}/${savedRun.maxHp} · 💰 ${savedRun.gold}G</span>
      </button>
    `
    : '';

  const statsHtml =
    stats.totalRuns > 0
      ? `
        <div id="title-stats" class="info-box title-stats">
          <div class="card-title" style="margin-bottom:3px"><span>📊 戰役紀錄</span></div>
          <div>
            已通關關卡 <strong>${clearedStages}/${MAPS.length}</strong> ｜ 總星數 <strong>⭐ ${totalStars}/${maxStars}</strong> ｜
            總局數 <strong>${stats.totalRuns}</strong>（勝 <strong>${stats.victories}</strong>）
          </div>
          <div class="muted">
            累計擊殺 ${stats.totalKills} ｜ 跳階合成 ${stats.totalMerges} 次 ｜ 寶石鑲嵌 ${stats.totalSockets} 次
          </div>
        </div>
      `
      : `
        <div id="title-stats" class="info-box title-stats muted">
          12 道精雕六角迷宮關卡（晶脈遠征 1–7 ＋ 星界禁域 8–12）· 16 組全雙色／多色煉晶覺醒 · 16 種遺物自由構築！
        </div>
      `;

  const unlockAllBadge = unlockAllStages
    ? '<span class="codex-full-badge">🔓 全部關卡開放</span>'
    : '';

  container.innerHTML = `
    <div class="title-card">
      <div class="title-header">
        <div class="title-header-main">
          <span class="title-gem">◆</span>
          <div>
            <h1>稜鏡尖塔 <span class="badge-proto">Spire M2</span> ${unlockAllBadge}</h1>
            <div class="muted">Spire of Prisms · 殺戮尖塔路線抉擇 × 動態擴張空白星盤 × 16 覺醒 × 24 遺物</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end">
          ${(meta.highestEndlessWave ?? 0) > 10 ? `<div id="title-endless-pill" class="stardust-pill" style="border-color:rgba(192,132,252,0.55);color:#e9d5ff">♾️ 無盡最高 W${meta.highestEndlessWave}</div>` : ''}
          <div id="title-stars-pill" class="stardust-pill">⭐ ${totalStars} / ${maxStars}</div>
        </div>
      </div>
      ${noticeHtml}
      <div class="title-actions" style="margin-bottom:10px">
        ${continueHtml}
        ${
          callbacks.onStartSpire
            ? `<button id="btn-title-spire" class="btn-primary title-btn-lg" style="border-color:#fde047">
                <span>🌌 啟動稜鏡尖塔（Spire Run · 3 章動態擴張星盤）</span>
                <span class="title-btn-sub">空白起終點起步 · 11×9 → 13×11 → 15×13 外環解封 · 自選難度詞綴與獎勵路線</span>
              </button>`
            : ''
        }
      </div>
      <div>
        <div class="title-section-lbl">
          <span>🗺️ 第一章：晶脈遠征（Stage 1–7 · 已開放 ${unlockAllStages ? MAPS.length : Math.min(MAPS.length, meta.unlockedStageIndex ?? 1)}/${MAPS.length}）</span>
          <span class="muted">已選：Stage ${selectedMap.stageNumber} · ${selectedMap.name}（${selectedMap.waves.length} 波）</span>
        </div>
        <div id="stage-selector" class="stage-grid">${ch1Html}</div>
        ${
          ch2Maps.length > 0
            ? `
              <div class="title-section-lbl" style="margin-top:10px">
                <span style="color:#c084fc">🌌 第二章：星界禁域（Stage 8–12 · 進階拓撲與主題波次）</span>
                <span class="muted">可在設定開啟「全部關卡開放」搶先挑戰</span>
              </div>
              <div id="stage-selector-ch2" class="stage-grid">${ch2Html}</div>
            `
            : ''
        }
      </div>
      <div class="title-actions">
        <button id="btn-title-new" class="title-btn-lg">
          <span>✨ 經典關卡模式：Stage ${selectedMap.stageNumber} · ${selectedMap.name}</span>
          <span class="title-btn-sub">${savedRun ? `覆寫目前進度，重新挑戰 ${selectedMap.waves.length} 波戰役` : `共 ${selectedMap.waves.length} 波 · 跨幕保留迷宮與防禦塔 · 滿血通關獲得 ★★★`}</span>
        </button>
        <div class="seed-row">
          <label for="input-seed" class="muted">自訂種子 / 分享碼（選填）</label>
          <input id="input-seed" type="text" placeholder="留空隨機，或貼上 SOP-A0-ARC-..." value="${initialSeedInput ? initialSeedInput.replace(/"/g, '&quot;') : ''}" autocomplete="off" />
        </div>
        <div class="title-sub-actions">
          <button id="btn-title-hof" class="title-btn-sm">🏆 歷史通關殿堂</button>
          <button id="btn-title-settings" class="title-btn-sm">⚙ 遊戲設定（音量 / 視角 / 極簡視覺 / 存檔）</button>
        </div>
      </div>
      ${statsHtml}
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-map-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const id = btn.dataset.mapId;
      if (id) callbacks.onSelectMap(id);
    });
  });

  document.getElementById('btn-title-continue')?.addEventListener('click', () => {
    callbacks.onContinue();
  });
  document.getElementById('btn-title-spire')?.addEventListener('click', () => {
    const input = document.getElementById('input-seed') as HTMLInputElement | null;
    const payload = parseSeedShareInput(input?.value ?? '');
    callbacks.onStartSpire?.(payload);
  });
  document.getElementById('btn-title-new')?.addEventListener('click', () => {
    const input = document.getElementById('input-seed') as HTMLInputElement | null;
    const payload = parseSeedShareInput(input?.value ?? '');
    callbacks.onStartNew(payload?.seed ?? null);
  });
  document.getElementById('btn-title-hof')?.addEventListener('click', () => {
    callbacks.onOpenHallOfFame?.();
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
    <h2>⚙ 遊戲設定</h2>
    <p class="muted" style="margin-bottom:12px">所有設定會即時透過 PlatformAdapter 儲存於本機。</p>

    <div class="settings-list">
      <div class="settings-row">
        <div>
          <strong>音效與音樂靜音</strong>
          <div class="muted">關閉所有 Web Audio 合成音效與動態氛圍 BGM</div>
        </div>
        <button id="set-muted" class="${liveSettings.muted ? 'btn-active' : ''}">
          ${liveSettings.muted ? '🔇 已靜音' : '🔊 開啟中'}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>SFX 音效音量 (<span id="set-vol-label">${volPct}%</span>)</strong>
          <div class="muted">調整戰鬥、合成與技能音效音量（含空間殘響）</div>
        </div>
        <input id="set-volume" type="range" min="0" max="100" step="5" value="${volPct}" />
      </div>

      <div class="settings-row">
        <div>
          <strong>BGM 氛圍音樂 (<span id="set-bgm-label">${bgmPct}%</span>)</strong>
          <div class="muted">依主選單／建置／戰鬥／Boss 戰自動切換深空星象稜鏡動態配樂</div>
        </div>
        <input id="set-bgm-volume" type="range" min="0" max="100" step="5" value="${bgmPct}" />
      </div>

      <div class="settings-row">
        <div>
          <strong>螢幕震動（Screen Shake）</strong>
          <div class="muted">暴擊、跳階合成、引爆與 Boss 轉階段時的微幅鏡頭震動回饋</div>
        </div>
        <button id="set-screen-shake" class="${liveSettings.screenShake ? 'btn-active' : ''}">
          ${liveSettings.screenShake ? '📳 開啟中' : '⬜ 已關閉'}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>✨ 極簡視覺模式（低特效／關閉飄字）</strong>
          <div class="muted">關閉戰鬥飄字、塔光暈、粒子與路徑動態箭頭，讓迷宮與怪物血條極致清晰</div>
        </div>
        <button id="set-minimal-visual" class="${liveSettings.minimalVisual ? 'btn-active' : ''}">
          ${liveSettings.minimalVisual ? '🧘 極簡模式' : '✨ 標準特效'}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>預設戰鬥倍速</strong>
          <div class="muted">開始新局或續玩時的預設模擬速度</div>
        </div>
        <div class="action-row" style="margin-top:0;width:165px">${speedBtns}</div>
      </div>

      <div class="settings-row">
        <div>
          <strong>棋盤視角模式（快捷鍵 V）</strong>
          <div class="muted">2.5D 立體斜俯視呈現立體石牆與高度差；2D 平面提供經典正俯視精準佈局</div>
        </div>
        <button id="set-view-mode" class="${liveSettings.viewMode === '2.5d' ? 'btn-active' : ''}">
          ${liveSettings.viewMode === '2.5d' ? '🧊 2.5D 立體' : '🗺️ 2D 平面'}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>手機觸控落子模式</strong>
          <div class="muted">預覽模式：點一下看路徑＋地形，再點同格或按確認鈕放置（防誤觸）</div>
        </div>
        <button id="set-touch-mode" class="${liveSettings.touchConfirmMode === 'preview' ? 'btn-active' : ''}">
          ${liveSettings.touchConfirmMode === 'preview' ? '👆 預覽確認' : '⚡ 單點直放'}
        </button>
      </div>

      <div class="settings-row">
        <div>
          <strong>🔓 全部關卡開放</strong>
          <div class="muted">立即開放全部 12 道戰役關卡（Stage 1–12，含第二章星界禁域）自由選關練習與測試，不影響既有星等與通關紀錄</div>
        </div>
        <button id="set-unlock-all-stages" class="${liveSettings.unlockAllStages ? 'btn-active' : ''}">
          ${liveSettings.unlockAllStages ? '🔓 已全部開放' : '🔒 循序解鎖'}
        </button>
      </div>

      <div class="settings-row settings-danger">
        <div>
          <strong>清除本地存檔與戰績</strong>
          <div class="muted">將永久移除目前續玩存檔、關卡星等紀錄、設定與歷史統計</div>
        </div>
        <button id="set-clear-data" class="${confirmingClear ? 'btn-danger' : ''}">
          ${confirmingClear ? '⚠️ 再次點擊確認清除' : '🗑️ 清除存檔'}
        </button>
      </div>
    </div>

    <div class="action-row" style="margin-top:16px">
      <button id="set-close" class="btn-primary">完成</button>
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

  document.getElementById('set-unlock-all-stages')?.addEventListener('click', () => {
    liveSettings = { ...liveSettings, unlockAllStages: !liveSettings.unlockAllStages };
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

  const starHint =
    earnedStars >= 3
      ? '滿血完美通關！'
      : earnedStars === 2
        ? '剩餘血量 ≥ 50%（滿血通關可拿 ★★★）'
        : '成功通關（血量 ≥ 50% 獲 ★★，滿血獲 ★★★）';

  const victoryStarsHtml = won
    ? `
      <div id="victory-stars-box" class="info-box" style="margin-top:8px;border-color:rgba(250,204,21,0.55);color:#fde047">
        <div style="font-size:18px;letter-spacing:3px;margin-bottom:2px">${formatStars(earnedStars)}</div>
        <div>本關評價：<strong>${earnedStars} 星</strong>（${starHint}）</div>
        ${
          newlyUnlockedMap
            ? `<div style="margin-top:4px;color:#38bdf8">🔓 已解鎖下一關：<strong>Stage ${newlyUnlockedMap.stageNumber} · ${newlyUnlockedMap.name}（${newlyUnlockedMap.waves.length} 波）</strong>！</div>`
            : ''
        }
      </div>
    `
    : '';

  const endlessHtml = isEndlessDefeat
    ? `
      <div id="endless-summary-box" class="info-box" style="margin-top:8px;border-color:rgba(192,132,252,0.55);color:#e9d5ff">
        ♾️ 無盡挑戰成果：止步於 <strong>第 ${state.wave} 波</strong>（完成無盡波數：<strong>${Math.max(0, state.wave - 1 - state.map.waves.length)}</strong> 波）
        ${endlessSummary?.isNewRecord ? ' · <strong style="color:#fde047">🏆 刷新本關無盡最高紀錄！</strong>' : ''}
        ${(endlessSummary?.highestEndlessWave ?? 0) > state.map.waves.length ? `<br/>歷史無盡最高紀錄：<strong>W${endlessSummary!.highestEndlessWave}</strong>（本關星等與解鎖進度已安全保存）` : '<br/>本關星等與解鎖進度已安全保存。'}
      </div>
    `
    : '';

  const shareCode = formatSeedShareCode(state.seed, state.runConfig.lordId, state.runConfig.ascension);
  const progressLabel = state.spire
    ? `稜鏡尖塔 Act ${state.spire.act} · ${state.spire.totalFloorsCleared}/27 層`
    : `Stage ${state.map.stageNumber} · ${state.map.name} · ${state.endlessMode ? `♾️ 無盡 W${state.wave}` : `第 ${state.wave}/${state.map.waves.length} 波`}`;
  const heading = won
    ? state.spire
      ? '🏆 稜鏡尖塔登頂勝利！'
      : `🎉 Stage ${state.map.stageNumber}「${state.map.name}」通關勝利！`
    : isEndlessDefeat
      ? `♾️ 無盡挑戰止步（第 ${state.wave} 波）`
      : '💀 防線失守（Game Over）';
  const headingColor = won ? '#4ade80' : isEndlessDefeat ? '#c084fc' : '#fb7185';

  const nextEndlessWave = state.map.waves.length + 1;
  const enterEndlessBtn =
    won && !state.spire && callbacks.onEnterEndless
      ? `<button id="btn-enter-endless" class="btn-gold">♾️ 繼續挑戰本關無盡模式（W${nextEndlessWave}+）</button>`
      : '';

  container.innerHTML = `
    <h2 style="color:${headingColor}">${heading}</h2>
    <p class="muted" style="margin-bottom:12px">
      ${progressLabel} ｜ 剩餘生命：${state.hp}/${state.maxHp}
    </p>
    <div id="summary-share-box" class="share-code-box">
      <span class="muted">種子分享碼：</span>
      <code class="share-code-val">${shareCode}</code>
      <button id="btn-copy-share-code" class="title-btn-sm">📋 複製分享碼</button>
      <button id="btn-copy-share-url" class="title-btn-sm">🔗 複製連結</button>
    </div>
    <div class="info-box">
      總擊殺：<strong>${state.totalKills}</strong> ｜ 總漏怪：<strong>${state.totalLeaks}</strong> ｜
      同回合跳階合成：<strong>${state.totalMerges} 次</strong> ｜ 寶石鑲嵌融合：<strong>${state.totalSockets} 次</strong><br/>
      持有遺物：${state.relics.map((id) => RELICS[id]!.name).join('、') || '無'}
    </div>
    ${victoryStarsHtml}
    ${endlessHtml}
    <div class="info-box muted" style="margin-top:8px">
      歷史累積：已遊玩 <strong>${stats.totalRuns}</strong> 局 · 通關 <strong>${stats.victories}</strong> 局
    </div>
    <div class="action-row" style="margin-top:14px">
      ${enterEndlessBtn}
      <button id="btn-retry-seed">↻ 同種子重挑 (#${state.seed})</button>
      <button id="btn-play-again" class="btn-primary">✨ 換新種子再戰</button>
      <button id="btn-back-title">☰ 返回主選單</button>
    </div>
  `;

  document.getElementById('btn-copy-share-code')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await copyTextWithFallback(shareCode);
    btn.textContent = ok ? '✅ 已複製分享碼' : '⚠️ 請手動選取複製';
  });
  document.getElementById('btn-copy-share-url')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const ok = await copyTextWithFallback(buildShareUrl(shareCode));
    btn.textContent = ok ? '✅ 已複製連結' : '⚠️ 複製失敗';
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
): void {
  const totalWins = entries.filter((e) => e.victory).length;
  const bestAsc = entries.reduce((acc, e) => (e.victory && e.ascension > acc ? e.ascension : acc), -1);
  const bestFloors = entries.reduce((acc, e) => Math.max(acc, e.floorsCleared), 0);
  const visible = victoriesOnly ? entries.filter((e) => e.victory) : entries;

  const cardsHtml =
    visible.length === 0
      ? `<div class="info-box muted" style="text-align:center;padding:20px">尚無符合條件的尖塔征途紀錄。完成一局稜鏡尖塔後將自動收錄於此！</div>`
      : visible
          .map((e, idx) => {
            const lord = LORDS_BY_ID[e.lordId];
            const gem = GEM_SPECS[e.primaryColor];
            const badge = e.victory
              ? '<span class="hof-badge hof-win">🏆 登頂</span>'
              : '<span class="hof-badge hof-loss">💀 止步</span>';
            const dateStr = e.recordedAt.slice(0, 10);
            return `
              <div class="hof-card ${e.victory ? 'is-win' : ''}">
                <div class="hof-card-top">
                  <div class="hof-card-title">
                    ${badge}
                    <strong>${lord ? lord.name : e.lordId}</strong>
                    <span class="hof-asc">A${e.ascension}</span>
                    <span class="muted">Act ${e.actReached} · ${e.floorsCleared}/27 層</span>
                  </div>
                  <span class="muted hof-date">${dateStr}</span>
                </div>
                <div class="hof-card-meta">
                  <span>❤️ ${e.hpRemaining}/${e.maxHp}</span>
                  <span style="color:${gem.hexFill}">◆ ${gem.name}</span>
                  <span>🗼 ${e.towerCount} 塔</span>
                  <span>🎁 ${e.relicCount} 遺物</span>
                  <span>🪨 ${e.slatesPlaced} 石板</span>
                  <span>★ ${e.checkpointsPlaced} 中繼點</span>
                  <span>⚔ ${e.totalKills} 擊殺</span>
                </div>
                <div class="hof-card-actions">
                  <code class="share-code-val">${e.shareCode}</code>
                  <button class="title-btn-sm" data-hof-copy="${idx}">📋 複製碼</button>
                  <button class="title-btn-sm btn-primary" data-hof-replay="${idx}">▶ 復盤此局</button>
                </div>
              </div>
            `;
          })
          .join('');

  container.innerHTML = `
    <div class="hof-header">
      <h2>🏆 歷史通關殿堂（Hall of Fame）</h2>
      <div class="hof-filter-row">
        <button id="btn-hof-all" class="title-btn-sm ${!victoriesOnly ? 'btn-primary' : ''}">全部 (${entries.length})</button>
        <button id="btn-hof-wins" class="title-btn-sm ${victoriesOnly ? 'btn-primary' : ''}">僅通關 (${totalWins})</button>
      </div>
    </div>
    <div class="info-box hof-stats-bar">
      <span>總收錄：<strong>${entries.length}</strong> / 30</span>
      <span>登頂通關：<strong>${totalWins}</strong> 次</span>
      <span>最高通關進階：<strong>${bestAsc >= 0 ? `A${bestAsc}` : '—'}</strong></span>
      <span>最高層數：<strong>${bestFloors}/27</strong></span>
    </div>
    <div class="hof-list">${cardsHtml}</div>
    <div class="action-row" style="margin-top:12px">
      <button id="btn-hof-close" class="btn-primary">關閉</button>
    </div>
  `;

  document.getElementById('btn-hof-all')?.addEventListener('click', () => {
    renderHallOfFameModal(container, entries, callbacks, false);
  });
  document.getElementById('btn-hof-wins')?.addEventListener('click', () => {
    renderHallOfFameModal(container, entries, callbacks, true);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hof-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.hofCopy);
      const item = visible[idx];
      if (!item) return;
      const ok = await copyTextWithFallback(item.shareCode);
      btn.textContent = ok ? '✅ 已複製' : '⚠️ 失敗';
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

  const groups: Array<{ count: number; label: string }> = [
    { count: 2, label: '雙色覺醒（2 色 · 基底 ≥ T2 · 配方輔助 ≥ T2）' },
    { count: 3, label: '三色覺醒（3 色 · 基底 ≥ T3 · 配方輔助 ≥ T3）' },
    { count: 4, label: '四色覺醒（4 色 · 基底 ≥ T4 · 配方輔助 ≥ T3）' },
    { count: 5, label: '五色終極覺醒（5 色 · 基底 ≥ T4 · 配方輔助 ≥ T3）' },
  ];

  const towerContextHtml = selectedTower
    ? (() => {
        const spec = GEM_SPECS[selectedTower.color];
        const socks = selectedTower.elementSockets
          .map((s) => `${GEM_SPECS[s.color].name.slice(0, 1)}T${s.tier}`)
          .join('、');
        return `
          <div class="info-box" style="margin-bottom:10px;border-color:${spec.hexFill}">
            目前檢視：<strong style="color:${spec.hexGlow}">${spec.name} · ${TIER_NAMES[selectedTower.tier]}</strong>
            ｜ 已鑲嵌：<strong>${socks || '無'}</strong>
            ｜ 金幣：<strong>${state.gold}G</strong>
          </div>
        `;
      })()
    : `<p class="muted" style="margin-bottom:10px">基底塔滿足自身顏色與最低階數，配方其餘顏色須鑲嵌達門檻階數之輔助寶石（不限基底與輔助順序，覺醒後配方寶石鎖定不可卸下）。</p>`;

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
              let statusTxt = g.name.slice(0, 1);
              if (selectedTower) {
                if (selectedTower.overcharge >= 2) {
                  statusCls = 'recipe-chip-ok';
                  statusTxt = `✓ ${g.name.slice(0, 1)}`;
                } else if (c === selectedTower.color) {
                  statusCls = carrierOk ? 'recipe-chip-ok' : 'recipe-chip-low';
                  statusTxt = carrierOk
                    ? `✓ ${g.name.slice(0, 1)}T${selectedTower.tier}`
                    : `⚠ ${g.name.slice(0, 1)}T${selectedTower.tier}<T${def.minCarrierTier}`;
                } else {
                  const sock = selectedTower.elementSockets.find((s) => s.color === c);
                  if (sock && sock.tier >= def.minSocketTier) {
                    statusCls = 'recipe-chip-ok';
                    statusTxt = `✓ ${g.name.slice(0, 1)}T${sock.tier}`;
                  } else if (sock) {
                    statusCls = 'recipe-chip-low';
                    statusTxt = `⚠ ${g.name.slice(0, 1)}T${sock.tier}<T${def.minSocketTier}`;
                  } else {
                    statusCls = 'recipe-chip-miss';
                    statusTxt = `○ ${g.name.slice(0, 1)}≥T${def.minSocketTier}`;
                  }
                }
              }
              return `<span class="recipe-color-chip ${statusCls}"><i style="background:${g.hexFill}"></i>${statusTxt}</span>`;
            })
            .join('');

          let badgeActionHtml = `<span class="recipe-cost">${def.cost}G</span>`;
          if (isCurrent) {
            badgeActionHtml = `<span class="recipe-status-done">✅ 已覺醒</span>`;
          } else if (isEligible && selectedTower && callbacks.onAwakenTower) {
            const canAfford = isActionablePhase && state.gold >= upgradeCost;
            badgeActionHtml = `<button class="btn-mini btn-gold" data-codex-awaken="${def.id}" ${canAfford ? '' : 'disabled'}>✨ 覺醒 (${upgradeCost}G)</button>`;
          }

          return `
            <div class="recipe-card ${isCurrent ? 'recipe-card-done' : isEligible ? 'recipe-card-ready' : ''}" style="border-color:${isEligible || isCurrent ? def.primaryColor : 'rgba(148,163,184,0.22)'}">
              <div class="recipe-card-head">
                <strong style="color:${def.secondaryColor}">${def.badge} ${def.name}</strong>
                ${badgeActionHtml}
              </div>
              <div class="recipe-chip-row">${colorChips}</div>
              <div class="recipe-meta muted">基底 ≥ T${def.minCarrierTier} · 輔助 ≥ T${def.minSocketTier} ｜ ${def.shortTag}</div>
              <div class="recipe-desc">${def.description}</div>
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
    <h2>✨ 煉晶覺醒合成表（全部 ${AWAKENINGS.length} 組）</h2>
    ${towerContextHtml}
    <div class="recipe-scroll">${sectionsHtml}</div>
    <div class="action-row" style="margin-top:12px">
      <button id="recipes-close" class="btn-primary">關閉</button>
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
