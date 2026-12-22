import { sound } from '../audio';
import { ECONOMY, GEM_SPECS, TIER_NAMES } from '../core/data';
import { HEX_DIR_LABELS, hexKey } from '../core/hex';
import {
  countLockedCandidates,
  countWalls,
  getMergeOutcome,
  getRerollCost,
  getTerrainCoreUpgradeCost,
  getTransmuteCost,
  getWaveDefForState,
  hasFeature,
  MAX_LOCKED_CANDIDATES,
  SCULPTOR_FREE_WALLS_PER_FLOOR,
  SPIRE2_MELT_GOLD_PER_GEM,
  WALL_DEMOLISH_COST,
  type GameCommand,
} from '../core/simulation';
import type { GameState } from '../core/types';
import type { RenderInteraction } from '../render/canvas2d';

export interface ModeBannerDeps {
  modeBanner: HTMLElement;
  interaction: RenderInteraction;
  setMode: (mode: RenderInteraction['mode']) => void;
}

export interface ActionPanelDeps {
  panelAction: HTMLElement;
  state: GameState;
  interaction: RenderInteraction;
  dispatch: (cmd: GameCommand) => boolean;
  setMode: (mode: RenderInteraction['mode']) => void;
}

export function renderModeBannerPanel(deps: ModeBannerDeps): void {
  const { modeBanner, interaction, setMode } = deps;
  if (interaction.mode === 'socket_target') {
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>💎 請點擊地圖上「藍色脈衝光圈」的現有塔，將候選寶石鑲嵌進去（5 格全變石牆）</span>
      <button id="btn-cancel-mode">取消 (Esc)</button>
    `;
  } else if (interaction.mode === 'place_wall') {
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>🧱 建牆模式：點空地免費造牆（防堵死）</span>
      <button id="btn-cancel-mode">結束 (Esc)</button>
    `;
  } else if (interaction.mode === 'demolish_wall') {
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>⛏️ 拆牆模式（${WALL_DEMOLISH_COST}G/格）：點黃框石牆還原</span>
      <button id="btn-cancel-mode">結束 (Esc)</button>
    `;
  } else if (interaction.mode === 'terraform') {
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>🪨 雕塑／石板模式：點合法六角格鋪設</span>
      <button id="btn-cancel-mode">取消 (Esc)</button>
    `;
  } else if (interaction.mode === 'pin_dir') {
    const dirLabel = interaction.hoverDirPreview !== null ? HEX_DIR_LABELS[interaction.hoverDirPreview] : '移動滑鼠選擇';
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>📌 點擊選擇 60° 貫穿固定方向：<strong>${dirLabel}</strong></span>
      <button id="btn-cancel-mode">取消 (Esc)</button>
    `;
  } else if (interaction.mode === 'pin_hex') {
    modeBanner.classList.remove('hidden');
    modeBanner.innerHTML = `
      <span>📌 請點擊射程內任一六角格作為固定毒池瓶頸格</span>
      <button id="btn-cancel-mode">取消 (Esc)</button>
    `;
  } else {
    modeBanner.classList.add('hidden');
    return;
  }
  document.getElementById('btn-cancel-mode')?.addEventListener('click', () => {
    interaction.activeTerraformCardUid = null;
    setMode('normal');
  });
}

function appendCheckpointUpgradeSection(
  panelAction: HTMLElement,
  state: GameState,
  dispatch: (cmd: GameCommand) => boolean,
): void {
  if (state.phase === 'COMBAT' || state.map.checkpoints.length === 0) return;
  const box = document.createElement('div');
  box.className = 'info-box';
  box.style.marginTop = '8px';
  const rows = state.map.checkpoints
    .map((cp, idx) => {
      const k = hexKey(cp);
      const lvl = state.checkpointLevels?.[k] ?? 1;
      const badge = lvl >= 3 ? '★★' : lvl === 2 ? '★+' : '★';
      const maxed = lvl >= 3;
      return `
        <button class="btn-ctrl" data-upg-cp="${cp.q},${cp.r}" ${maxed || state.gold < 35 ? 'disabled' : ''} style="width:100%;text-align:left;margin-top:4px;padding:5px 8px">
          ${badge} 中繼點 #${idx + 1} (${cp.q},${cp.r}) ${maxed ? '· 已滿階' : '· 升級 35G'}
        </button>
      `;
    })
    .join('');
  box.innerHTML = `<div style="font-weight:700;color:#fde047;margin-bottom:2px">★ 中繼點升階</div>${rows}`;
  panelAction.appendChild(box);
  box.querySelectorAll<HTMLButtonElement>('[data-upg-cp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [q, r] = btn.dataset.upgCp!.split(',').map(Number);
      dispatch({ type: 'UPGRADE_CHECKPOINT', coord: { q: q!, r: r! } });
    });
  });
}

function appendTerraformHandSection(
  panelAction: HTMLElement,
  state: GameState,
  interaction: RenderInteraction,
  setMode: (mode: RenderInteraction['mode']) => void,
  dispatch?: (cmd: GameCommand) => boolean,
): void {
  if (dispatch) appendCheckpointUpgradeSection(panelAction, state, dispatch);
  const hand = state.spire?.terraformHand;
  if (!hand || hand.length === 0) return;

  const box = document.createElement('div');
  box.className = 'info-box';
  box.style.marginTop = '8px';
  const cardsHtml = hand
    .map((card) => {
      const active =
        interaction.mode === 'terraform' && interaction.activeTerraformCardUid === card.uid;
      return `
        <button class="${active ? 'btn-gold' : 'btn-ctrl'}" data-terraform-uid="${card.uid}" title="${card.description}" style="width:100%;text-align:left;margin-top:4px;padding:6px 8px">
          <strong>${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</strong>
          <div class="muted" style="font-size:11px;margin-top:2px">${card.description}</div>
        </button>
      `;
    })
    .join('');

  box.innerHTML = `
    <div style="font-weight:700;color:#e2e8f0;margin-bottom:2px">🪨 地貌／中繼點／石板手牌 (${hand.length})</div>
    ${cardsHtml}
  `;
  panelAction.appendChild(box);
  box.querySelectorAll<HTMLButtonElement>('[data-terraform-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.terraformUid!;
      if (interaction.mode === 'terraform' && interaction.activeTerraformCardUid === uid) {
        interaction.activeTerraformCardUid = null;
        setMode('normal');
      } else {
        interaction.activeTerraformCardUid = uid;
        setMode('terraform');
      }
      sound.play('click');
    });
  });
}

export function renderActionPanelView(deps: ActionPanelDeps): void {
  const { panelAction, state, interaction, dispatch, setMode } = deps;
  const wallsCount = countWalls(state);
  const canDemolish = wallsCount > 0 && state.gold >= WALL_DEMOLISH_COST;

  if (state.phase === 'SPIRE_MAP') {
    panelAction.innerHTML = `
      <div class="card-title">
        <span>🌌 尖塔整備 · Act ${state.spire?.act ?? 1}</span>
        <span class="muted">可隨時雕塑地形與石板</span>
      </div>
      <div class="muted">點擊下方手牌直接在棋盤上鋪設地貌、中繼點或法則石板，完成後可切回星圖選擇下一層。</div>
    `;
    appendTerraformHandSection(panelAction, state, interaction, setMode, dispatch);
    return;
  }

  if (state.phase === 'PLACE_5') {
    const placed = state.candidates.length;
    const drawTag =
      state.drawsRemainingThisWave > 1
        ? (state.spire?.totalFloorsCleared ?? 0) === 0
          ? `（開局保底・本戰剩 ${state.drawsRemainingThisWave} 次立塔）`
          : `（擴張獎勵・本戰剩 ${state.drawsRemainingThisWave} 次立塔）`
        : '';

    const hasAlchemy = hasFeature(state, 'alchemy_workshop');

    if (placed < 5) {
      const placeTargetHint = hasAlchemy
        ? '點擊<strong>空地</strong>或<strong>既有石牆（💎 點石成寶）</strong>'
        : '點擊<strong>空地</strong>';
      panelAction.innerHTML = `
        <div class="card-title">
          <span>🎲 五選一造迷宮 ${placed} / 5</span>
          <span class="muted">${drawTag}</span>
        </div>
        <div class="muted">
          ${placeTargetHint}放置 5 顆候選寶石；懸停即時預覽路徑 <strong>+格數 / +秒數</strong>，右鍵可撤銷。
        </div>
        <div class="action-row">
          <button id="btn-undo" ${placed === 0 ? 'disabled' : ''}>↩ 撤銷上顆 (Z)</button>
          <button id="btn-clear" ${placed === 0 ? 'disabled' : ''}>✕ 清空重擺</button>
        </div>
        ${
          wallsCount > 0
            ? `<div class="action-row">
                <button id="btn-demolish-wall" class="${interaction.mode === 'demolish_wall' ? 'btn-gold' : ''}" ${canDemolish ? '' : 'disabled'}>
                  ${interaction.mode === 'demolish_wall' ? '⛏️ 結束拆牆 (Esc)' : `⛏️ 拆石牆改迷宮 (${WALL_DEMOLISH_COST}G · D)`}
                </button>
              </div>`
            : ''
        }
      `;
      document.getElementById('btn-undo')?.addEventListener('click', () => {
        dispatch({ type: 'UNDO_LAST_CANDIDATE' });
      });
      document.getElementById('btn-clear')?.addEventListener('click', () => {
        dispatch({ type: 'CLEAR_CANDIDATES' });
      });
      document.getElementById('btn-demolish-wall')?.addEventListener('click', () => {
        setMode(interaction.mode === 'demolish_wall' ? 'normal' : 'demolish_wall');
      });
      appendTerraformHandSection(panelAction, state, interaction, setMode, dispatch);
      return;
    }

    // All 5 placed: choose Build Tower OR Socket into Existing Tower!
    const selIdx = state.selectedCandidateIndex ?? 0;
    const sel = state.candidates[selIdx]!;
    const merge = getMergeOutcome(state, selIdx);
    const spec = GEM_SPECS[sel.color];
    const lockedCount = countLockedCandidates(state);
    const selLocked = Boolean(sel.locked);
    const canLockSel = selLocked || lockedCount < MAX_LOCKED_CANDIDATES;
    const rerollCost = getRerollCost(state);
    const transmuteCost = getTransmuteCost(state);
    const canSocket = state.towers.length > 0;

    const candButtons = state.candidates
      .map((c) => {
        const m = getMergeOutcome(state, c.index);
        const cls = [
          'cand-btn',
          c.index === selIdx ? 'selected' : '',
          m.didUpgrade ? 'mergeable' : '',
          c.locked ? 'locked' : '',
        ].join(' ');
        const baseTag = m.didUpgrade
          ? m.overcharge > 0
            ? `超T${m.mergedTier}+${m.overcharge}`
            : `合T${m.mergedTier}`
          : `#${c.index + 1}`;
        const tag = c.locked ? `🔒${baseTag}` : baseTag;
        return `
          <button class="${cls}" data-cand="${c.index}">
            <span class="cand-dot" style="background:${GEM_SPECS[c.color].hexFill}"></span>
            <strong>T${c.tier}</strong>
            <span style="font-size:10px;color:${m.overcharge > 0 ? '#f472b6' : c.locked ? '#fde047' : '#94a3b8'}">${tag}</span>
          </button>
        `;
      })
      .join('');

    const canUpgradeSel = merge.didUpgrade;
    const tierSuffix = merge.overcharge > 0 ? ` ★超載+${merge.overcharge}` : '';
    const tierShort = merge.overcharge > 0 ? `T${merge.mergedTier}+${merge.overcharge}` : `T${merge.mergedTier}`;
    const overchargePerk =
      merge.overcharge >= 2
        ? '（傷害 ×4 ＋ 全 5 元素稜鏡共鳴！）'
        : merge.overcharge === 1
          ? '（傷害 ×2！）'
          : '';
    const mergeBanner = canUpgradeSel
      ? `<div style="color:${merge.overcharge >= 2 ? '#f0abfc' : '#fde047'};font-weight:700;margin-bottom:4px">${merge.overcharge >= 2 ? '🌈' : '★'} 抽中 ${merge.matchCount} 顆同色同階！直接跳階為 ${TIER_NAMES[merge.mergedTier]}${tierSuffix} ${overchargePerk}</div>`
      : '';
    const rerollLabel =
      lockedCount > 0
        ? `🎲 鎖${lockedCount}珠重骰 (${rerollCost}G)`
        : `🎲 重骰 (${rerollCost === 0 ? '免費' : `${rerollCost}G`})`;
    const lockBtnLabel = selLocked
      ? '🔓 解鎖此珠 (L)'
      : `🔒 鎖定此珠 (+${ECONOMY.lockRerollSurchargePerGem}G)`;
    const lockBtnHtml = hasAlchemy
      ? `<button id="btn-lock-candidate" class="${selLocked ? 'btn-gold' : ''}" ${canLockSel ? '' : 'disabled'} title="鎖定此珠後重骰會保留它的顏色與階數（最多鎖 ${MAX_LOCKED_CANDIDATES} 顆，每鎖 1 顆重骰加收 ${ECONOMY.lockRerollSurchargePerGem}G）">${lockBtnLabel}</button>`
      : '';
    const transmuteBtnHtml = hasAlchemy
      ? `<button id="btn-transmute" ${state.gold < transmuteCost ? 'disabled' : ''}>🎨 換此色 (${transmuteCost === 0 ? '免費' : `${transmuteCost}G`})</button>`
      : '';

    panelAction.innerHTML = `
      <div class="card-title">
        <span>✨ 選擇保留或鑲嵌（設計 1.5）</span>
        <span class="muted">${drawTag}</span>
      </div>
      <div class="cand-grid">${candButtons}</div>
      <div class="info-box">
        ${mergeBanner}
        <div><strong style="color:${spec.hexGlow}">${spec.name}（${TIER_NAMES[merge.mergedTier]}${tierSuffix}）</strong></div>
        <div class="muted"><strong>落地成塔：</strong>${spec.shapeName} — ${spec.chassisSummary}</div>
        <div class="muted"><strong>異色輔助：</strong>${spec.socketSummary}</div>
        <div class="muted"><strong>同色強化：</strong>${spec.sameColorSummary}</div>
      </div>
      <div class="action-row">
        <button id="btn-confirm-build" class="${canUpgradeSel ? 'btn-gold' : 'btn-primary'}">
          ${canUpgradeSel ? `★ 跳階落地 ${tierShort}` : '🏰 落地成塔 (4變牆)'}
        </button>
        <button id="btn-confirm-melt" class="btn-ctrl" title="保留此塔，其餘 4 顆熔解為金幣而非築牆">🔥 熔解餘珠 (+${4 * SPIRE2_MELT_GOLD_PER_GEM}G)</button>
        <button id="btn-confirm-socket" class="btn-socket" ${canSocket ? '' : 'disabled'} title="${canSocket ? '將這顆寶石鑲進場上現有塔，5格全變石牆' : '場上尚無現有塔可鑲嵌'}">
          ${canUpgradeSel ? `💎 跳階鑲嵌 ${tierShort}` : '💎 鑲嵌他塔 (5全牆)'}
        </button>
      </div>
      <div class="action-row">
        ${lockBtnHtml}
        <button id="btn-reroll" ${state.gold < rerollCost ? 'disabled' : ''}>${rerollLabel}</button>
        ${transmuteBtnHtml}
      </div>
    `;

    panelAction.querySelectorAll<HTMLButtonElement>('[data-cand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dispatch({ type: 'SELECT_CANDIDATE', index: Number(btn.dataset.cand) });
        dispatch({ type: 'SELECT_TOWER', towerId: null });
        sound.play('click');
      });
    });
    document.getElementById('btn-confirm-build')?.addEventListener('click', () => {
      if (dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: selIdx })) {
        setMode('normal');
      }
    });
    document.getElementById('btn-confirm-melt')?.addEventListener('click', () => {
      if (dispatch({ type: 'CONFIRM_BUILD_TOWER', candidateIndex: selIdx, meltUnused: true })) {
        setMode('normal');
      }
    });
    document.getElementById('btn-confirm-socket')?.addEventListener('click', () => {
      setMode('socket_target');
    });
    document.getElementById('btn-lock-candidate')?.addEventListener('click', () => {
      dispatch({ type: 'TOGGLE_CANDIDATE_LOCK', candidateIndex: selIdx });
    });
    document.getElementById('btn-reroll')?.addEventListener('click', () => {
      dispatch({ type: 'REROLL_CANDIDATES' });
    });
    document.getElementById('btn-transmute')?.addEventListener('click', () => {
      dispatch({ type: 'TRANSMUTE_CANDIDATE', candidateIndex: selIdx });
    });
    return;
  }

  if (state.phase === 'PREP') {
    const waveDef = getWaveDefForState(state)!;
    panelAction.innerHTML = `
      <div class="card-title">
        <span>⚔️ 開波準備 · ${state.endlessMode ? `♾️ 無盡 W${state.wave}` : `第 ${state.wave} 波`}</span>
        <span class="muted">${waveDef.title}</span>
      </div>
      <div class="muted" style="margin-bottom:8px">
        本波預告：<strong style="color:#f8fafc">${waveDef.summaryTag}</strong><br/>
        開波前可調整鎖敵、釘選 60° 射線，或花 ${WALL_DEMOLISH_COST}G 拆石牆微調迷宮。
      </div>
      <div class="action-row">
        <button id="btn-start-wave" class="btn-primary">⚔️ 開始第 ${state.wave} 波 (Space)</button>
        ${
          state.schoolId === 'sculptor'
            ? (() => {
                const lvl = state.terrainCoreLevel ?? 1;
                const cost = getTerrainCoreUpgradeCost(state);
                const wallsRem = state.spire?.sculptorWallsRemaining ?? 0;
                const wallBtn = `<button id="btn-place-wall" class="${interaction.mode === 'place_wall' ? 'btn-gold' : 'btn-ctrl'}" ${wallsRem <= 0 ? 'disabled' : ''}>
                  ${interaction.mode === 'place_wall' ? `🧱 結束建牆 (${wallsRem}/${SCULPTOR_FREE_WALLS_PER_FLOOR})` : `🧱 建牆造迷宮 (${wallsRem}/${SCULPTOR_FREE_WALLS_PER_FLOOR})`}
                </button>`;
                const curMult = (1 + Math.max(0, lvl - 1) * 0.2).toFixed(1);
                const nextMult = (1 + Math.max(0, lvl) * 0.2).toFixed(1);
                const coreTitle = '提升所有地貌／石板／中繼點踩踏真傷（含 % 最大血量燃燒），每級 +20%（Lv.4 最高 ×1.6）';
                const coreBtn =
                  cost === null
                    ? `<button id="btn-upgrade-terrain-core" class="btn-ctrl" title="${coreTitle}" disabled>🪨 地貌爐心 Lv.${lvl} MAX (真傷×${curMult})</button>`
                    : `<button id="btn-upgrade-terrain-core" class="btn-gold" title="${coreTitle}" ${state.gold < cost ? 'disabled' : ''}>🪨 地貌爐心 Lv.${lvl}→${lvl + 1} (${cost}G · ×${nextMult})</button>`;
                return `${wallBtn}${coreBtn}`;
              })()
            : ''
        }
        ${
          wallsCount > 0
            ? `<button id="btn-demolish-wall" class="${interaction.mode === 'demolish_wall' ? 'btn-gold' : ''}" ${canDemolish ? '' : 'disabled'}>
                ${interaction.mode === 'demolish_wall' ? '⛏️ 結束拆牆' : `⛏️ 拆牆 (${WALL_DEMOLISH_COST}G)`}
              </button>`
            : ''
        }
      </div>
    `;
    document.getElementById('btn-start-wave')?.addEventListener('click', () => {
      setMode('normal');
      dispatch({ type: 'START_WAVE' });
    });
    document.getElementById('btn-place-wall')?.addEventListener('click', () => {
      setMode(interaction.mode === 'place_wall' ? 'normal' : 'place_wall');
    });
    document.getElementById('btn-upgrade-terrain-core')?.addEventListener('click', () => {
      dispatch({ type: 'UPGRADE_TERRAIN_CORE' });
    });
    document.getElementById('btn-demolish-wall')?.addEventListener('click', () => {
      setMode(interaction.mode === 'demolish_wall' ? 'normal' : 'demolish_wall');
    });
    appendTerraformHandSection(panelAction, state, interaction, setMode, dispatch);
    return;
  }

  if (state.phase === 'COMBAT') {
    const rem = state.spawnQueue.length + state.enemies.length;
    const waveDef = getWaveDefForState(state)!;
    panelAction.innerHTML = `
      <div class="card-title">
        <span>🔥 戰鬥中 · ${state.endlessMode ? `♾️ 無盡 W${state.wave}` : `第 ${state.wave} 波`}</span>
        <span style="color:#fb923c">剩餘敵人 ${rem}</span>
      </div>
      <div class="muted">
        ${waveDef.summaryTag}<br/>
        隨時可按 <strong>Space 暫停</strong>微調塔的鎖敵優先序與釘選方向。
      </div>
    `;
  }
}
