import { sound } from '../audio';
import { ECONOMY, GEM_SPECS } from '../core/data';
import { HEX_DIR_LABELS, hexKey } from '../core/hex';
import {
  countLockedCandidates,
  countWalls,
  getMergeOutcome,
  getRerollCost,
  getTowerMaxElementSockets,
  getTransmuteCost,
  getWaveDefForState,
  hasFeature,
  MAX_LOCKED_CANDIDATES,
  RUNIC_SLATE_META,
  SPIRE2_MELT_GOLD_PER_GEM,
  WALL_DEMOLISH_COST,
  type GameCommand,
} from '../core/simulation';
import type { GameState } from '../core/types';
import type { RenderInteraction } from '../render/board-geometry';
import { ASTROLABE_ICONS } from './icons';

function escAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

export interface ModeBannerDeps {
  modeBanner: HTMLElement;
  state: GameState;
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
  let content: string;
  let tip: string;
  if (interaction.mode === 'socket_target') {
    content = `${ASTROLABE_ICONS.pool}<span>鑲嵌</span>`;
    tip = '點擊藍色脈衝光圈的現有塔進行鑲嵌（5格全變石牆）';
  } else if (interaction.mode === 'move_slate') {
    if (!interaction.movingSlateFrom) {
      content = `${ASTROLABE_ICONS.rotate}<span>選取石板</span>`;
      tip = '點擊棋盤上任一石板，再點目標格免費搬移';
    } else {
      content = `${ASTROLABE_ICONS.rotate}<span>搬移石板</span>`;
      tip = '點擊合法目標格免費搬移石板（再點原格取消）';
    }
  } else if (interaction.mode === 'demolish_wall') {
    content = `${ASTROLABE_ICONS.trash}<span>${WALL_DEMOLISH_COST}G</span>`;
    tip = `拆牆模式（${WALL_DEMOLISH_COST}G/格）：點黃框石牆還原`;
  } else if (interaction.mode === 'terraform') {
    content = `${ASTROLABE_ICONS.slate}<span>石板</span>`;
    tip = '點合法六角格鋪設空間石板、中繼點或建築';
  } else if (interaction.mode === 'pin_dir') {
    const dirLabel = interaction.hoverDirPreview !== null ? HEX_DIR_LABELS[interaction.hoverDirPreview] : '—';
    content = `${ASTROLABE_ICONS.ray}<span>60° · ${dirLabel}</span>`;
    tip = '點擊選擇 60° 貫穿固定方向';
  } else if (interaction.mode === 'pin_hex') {
    content = `${ASTROLABE_ICONS.poison}<span>毒池</span>`;
    tip = '點擊射程內任一六角格作為固定毒池格';
  } else if (interaction.mode === 'move_fixture') {
    const from = interaction.movingFixtureFrom;
    const isPrismLensPrism =
      from &&
      deps.state.schoolId === 'prism_lens' &&
      deps.state.tiles[hexKey(from)] === 'ancient_prism';
    if (isPrismLensPrism) {
      content = `${ASTROLABE_ICONS.prism}<span>搬移 / 旋轉</span>`;
      tip = '點空地免費搬移；再點此稜鏡旋轉 60°';
    } else {
      content = `${ASTROLABE_ICONS.rotate}<span>搬移建築</span>`;
      tip = '點擊空地免費搬移建築（防堵死）';
    }
  } else {
    modeBanner.classList.add('hidden');
    return;
  }
  modeBanner.classList.remove('hidden');
  modeBanner.innerHTML = `
    <span class="ui-btn-inline" title="${escAttr(tip)}">${content}</span>
    <button id="btn-cancel-mode" class="ui-icon-btn" title="取消 (Esc)" aria-label="取消">${ASTROLABE_ICONS.close}</button>
  `;
  document.getElementById('btn-cancel-mode')?.addEventListener('click', () => {
    interaction.activeTerraformCardUid = null;
    interaction.movingSlateFrom = null;
    setMode('normal');
  });
}

function appendTerraformHandSection(
  panelAction: HTMLElement,
  state: GameState,
  interaction: RenderInteraction,
  setMode: (mode: RenderInteraction['mode']) => void,
  _dispatch?: (cmd: GameCommand) => boolean,
): void {
  const hand = state.spire?.terraformHand;
  if (!hand || hand.length === 0) return;

  const box = document.createElement('div');
  box.className = 'info-box compact-hand-box';
  const cardsHtml = hand
    .map((card) => {
      const active =
        interaction.mode === 'terraform' && interaction.activeTerraformCardUid === card.uid;
      const charges = (card.charges ?? 1) > 1 ? `<span class="ui-badge">×${card.charges}</span>` : '';
      const sMeta = card.kind === 'slate' && card.slateId ? RUNIC_SLATE_META[card.slateId] : null;
      const glyph = sMeta ? sMeta.badge : ASTROLABE_ICONS.slate;
      const tintStyle = !active && sMeta ? ` style="border-color:${sMeta.color}88"` : '';
      return `
        <button class="hand-card-chip ${active ? 'btn-gold' : 'btn-ctrl'}" data-terraform-uid="${card.uid}" title="${escAttr(`${card.name}｜${card.description}`)}"${tintStyle}>
          <span class="ui-btn-inline">${glyph}<strong>${card.name}</strong></span>
          ${charges}
        </button>
      `;
    })
    .join('');

  box.innerHTML = `
    <div class="compact-hand-head">${ASTROLABE_ICONS.slate}<span>${hand.length}</span></div>
    <div class="compact-hand-list">${cardsHtml}</div>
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
        <span class="ui-btn-inline">${ASTROLABE_ICONS.layer}<span>A${state.spire?.act ?? 1}</span></span>
      </div>
    `;
    appendTerraformHandSection(panelAction, state, interaction, setMode, dispatch);
    return;
  }

  if (state.phase === 'PLACE_5') {
    const placed = state.candidates.length;
    const drawBadge =
      state.drawsRemainingThisWave > 1
        ? `<span class="ui-badge" title="本戰剩餘五選一次數">×${state.drawsRemainingThisWave}</span>`
        : '';
    const hasAlchemy = hasFeature(state, 'alchemy_workshop');

    if (placed < 5) {
      const dots = Array.from({ length: 5 }, (_, i) => `<i class="cand-pip ${i < placed ? 'filled' : ''}"></i>`).join('');
      const targetTip = hasAlchemy ? '點擊空地或既有石牆（點石成寶）放置 5 顆候選珠；右鍵撤銷' : '點擊空地放置 5 顆候選珠；右鍵撤銷';
      panelAction.innerHTML = `
        <div class="compact-place5-row" title="${targetTip}">
          <span class="ui-btn-inline compact-place5-count">${ASTROLABE_ICONS.dice}<span>${placed}/5</span></span>
          <span class="ui-chip-row">${drawBadge}<span class="cand-pips">${dots}</span></span>
          <span class="compact-place5-btns">
            <button id="btn-undo" class="ui-btn-inline" ${placed === 0 ? 'disabled' : ''} title="撤銷上顆 (Z)">${ASTROLABE_ICONS.undo}<span>Z</span></button>
            <button id="btn-clear" class="ui-icon-btn" ${placed === 0 ? 'disabled' : ''} title="清空重擺" aria-label="清空重擺">${ASTROLABE_ICONS.close}</button>
            ${
              state.schoolId === 'sculptor'
                ? (() => {
                    const slateCount = Object.keys(state.slates ?? {}).length;
                    return `<button id="btn-move-slate" class="ui-btn-inline ${interaction.mode === 'move_slate' ? 'btn-gold' : 'btn-ctrl'}" ${slateCount === 0 ? 'disabled' : ''} title="免費搬移已鋪設的空間石板">${ASTROLABE_ICONS.rotate}<span>移板${slateCount > 0 ? ` (${slateCount})` : ''}</span></button>`;
                  })()
                : ''
            }
            ${
              wallsCount > 0
                ? `<button id="btn-demolish-wall" class="ui-btn-inline ${interaction.mode === 'demolish_wall' ? 'btn-gold' : ''}" ${canDemolish ? '' : 'disabled'} title="拆石牆 (${WALL_DEMOLISH_COST}G · D)">${ASTROLABE_ICONS.trash}<span>${WALL_DEMOLISH_COST}G</span></button>`
                : ''
            }
          </span>
        </div>
      `;
      document.getElementById('btn-undo')?.addEventListener('click', () => {
        dispatch({ type: 'UNDO_LAST_CANDIDATE' });
      });
      document.getElementById('btn-clear')?.addEventListener('click', () => {
        dispatch({ type: 'CLEAR_CANDIDATES' });
      });
      document.getElementById('btn-move-slate')?.addEventListener('click', () => {
        setMode(interaction.mode === 'move_slate' ? 'normal' : 'move_slate');
      });
      document.getElementById('btn-demolish-wall')?.addEventListener('click', () => {
        setMode(interaction.mode === 'demolish_wall' ? 'normal' : 'demolish_wall');
      });
      appendTerraformHandSection(panelAction, state, interaction, setMode, dispatch);
      return;
    }

    const selIdx = state.selectedCandidateIndex ?? 0;
    const sel = state.candidates[selIdx]!;
    const merge = getMergeOutcome(state, selIdx);
    const spec = GEM_SPECS[sel.color];
    const lockedCount = countLockedCandidates(state);
    const selLocked = Boolean(sel.locked);
    const canLockSel = selLocked || lockedCount < MAX_LOCKED_CANDIDATES;
    const rerollCost = getRerollCost(state);
    const transmuteCost = getTransmuteCost(state);
    const canSocket = state.towers.some((t) => getTowerMaxElementSockets(t, state) > 0);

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
            ? `T${m.mergedTier}+${m.overcharge}`
            : `↑T${m.mergedTier}`
          : `#${c.index + 1}`;
        return `
          <button class="${cls}" data-cand="${c.index}" title="${GEM_SPECS[c.color].name} T${c.tier}">
            <span class="cand-dot" style="background:${GEM_SPECS[c.color].hexFill}"></span>
            <strong>T${c.tier}</strong>
            <span class="cand-sub-tag" style="color:${m.overcharge > 0 ? '#f472b6' : c.locked ? '#fde047' : '#94a3b8'}">${c.locked ? ASTROLABE_ICONS.lock : ''}${baseTag}</span>
          </button>
        `;
      })
      .join('');

    const canUpgradeSel = merge.didUpgrade;
    const tierShort = merge.overcharge > 0 ? `T${merge.mergedTier}+${merge.overcharge}` : `T${merge.mergedTier}`;
    const mergeChip = canUpgradeSel
      ? `<span class="ui-badge" style="color:${merge.overcharge >= 2 ? '#f0abfc' : '#fde047'};border-color:rgba(250,204,21,0.45)">${ASTROLABE_ICONS.merge}${merge.matchCount} → ${tierShort}${merge.overcharge >= 2 ? ' ×4' : merge.overcharge === 1 ? ' ×2' : ''}</span>`
      : '';
    const rerollLabel = rerollCost === 0 ? '0G' : `${rerollCost}G`;
    const lockBtnHtml = hasAlchemy
      ? `<button id="btn-lock-candidate" class="ui-btn-inline ${selLocked ? 'btn-gold' : ''}" ${canLockSel ? '' : 'disabled'} title="${selLocked ? '解鎖此珠 (L)' : `鎖定此珠 (+${ECONOMY.lockRerollSurchargePerGem}G)`}">${selLocked ? ASTROLABE_ICONS.unlock : ASTROLABE_ICONS.lock}<span>${selLocked ? '解鎖' : '鎖定'}</span></button>`
      : '';
    const transmuteBtnHtml = hasAlchemy
      ? `<button id="btn-transmute" class="ui-btn-inline" ${state.gold < transmuteCost ? 'disabled' : ''} title="換此色">${ASTROLABE_ICONS.palette}<span>${transmuteCost === 0 ? '0G' : `${transmuteCost}G`}</span></button>`
      : '';

    panelAction.innerHTML = `
      <div class="card-title">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.sparkles}<span>5 → 1</span></span>
        ${drawBadge}
      </div>
      <div class="cand-grid">${candButtons}</div>
      <div class="info-box compact-gem-info" title="${escAttr(`${spec.chassisSummary}｜異色：${spec.socketSummary}｜同色：${spec.sameColorSummary}`)}">
        <div class="ui-chip-row">
          <i class="gem-dot-sm" style="background:${spec.hexFill}"></i>
          <strong style="color:${spec.hexGlow}">${spec.name}</strong>
          <span class="ui-badge">${tierShort}</span>
          ${mergeChip}
        </div>
        <div class="compact-gem-shape">${spec.shapeName}</div>
      </div>
      <div class="action-row">
        <button id="btn-confirm-build" class="ui-btn-inline ${canUpgradeSel ? 'btn-gold' : 'btn-primary'}" title="落地成塔（其餘 4 顆變石牆）">
          ${ASTROLABE_ICONS.tower}<span>${canUpgradeSel ? tierShort : '落地'}</span>
        </button>
        <button id="btn-confirm-melt" class="btn-ctrl ui-btn-inline" title="保留此塔，其餘 4 顆熔解為金幣">${ASTROLABE_ICONS.coin}<span>+${4 * SPIRE2_MELT_GOLD_PER_GEM}</span></button>
        <button id="btn-confirm-socket" class="btn-socket ui-btn-inline" ${canSocket ? '' : 'disabled'} title="${canSocket ? '鑲嵌進場上現有 T3+ 塔（5格全變石牆）' : '需場上有 T3+ 塔才可鑲嵌（T3 1槽 / T4+ 2槽）'}">
          ${ASTROLABE_ICONS.pool}<span>鑲嵌</span>
        </button>
      </div>
      <div class="action-row">
        ${lockBtnHtml}
        <button id="btn-reroll" class="ui-btn-inline" ${state.gold < rerollCost ? 'disabled' : ''} title="${lockedCount > 0 ? `鎖${lockedCount}珠重骰` : '重骰候選珠'}">${ASTROLABE_ICONS.dice}<span>${lockedCount > 0 ? `${lockedCount} · ` : ''}${rerollLabel}</span></button>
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
    const waveChip = state.endlessMode ? `${ASTROLABE_ICONS.infinity}W${state.wave}` : `W${state.wave}`;
    panelAction.innerHTML = `
      <div class="card-title" title="${escAttr(`${waveDef.title}｜${waveDef.summaryTag}`)}">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.sword}<span>${waveChip}</span></span>
        <span class="ui-badge">${waveDef.summaryTag.length > 12 ? `${waveDef.summaryTag.slice(0, 11)}…` : waveDef.summaryTag}</span>
      </div>
      <div class="action-row">
        <button id="btn-start-wave" class="btn-primary ui-btn-inline" title="開始第 ${state.wave} 波 (Space)">${ASTROLABE_ICONS.play}<span>開始</span></button>
        ${
          state.schoolId === 'sculptor'
            ? (() => {
                const slateCount = Object.keys(state.slates ?? {}).length;
                const moveBtn = `<button id="btn-move-slate" class="ui-btn-inline ${interaction.mode === 'move_slate' ? 'btn-gold' : 'btn-ctrl'}" ${slateCount === 0 ? 'disabled' : ''} title="免費搬移已鋪設的空間石板">${ASTROLABE_ICONS.rotate}<span>移板${slateCount > 0 ? ` (${slateCount})` : ''}</span></button>`;
                const kitBadge = `<span id="hud-sculptor-kit" class="ui-badge ui-btn-inline" title="方案 B 刻紋師：寶石塔基傷 -12%、祭壇石板 ×1.3、路徑石板施加 4s 空間失衡 +35%，可免費搬移石板">${ASTROLABE_ICONS.slate}<span>祭壇×1.3 · 失衡+35%</span></span>`;
                return `${moveBtn}${kitBadge}`;
              })()
            : ''
        }
        ${
          wallsCount > 0
            ? `<button id="btn-demolish-wall" class="ui-btn-inline ${interaction.mode === 'demolish_wall' ? 'btn-gold' : ''}" ${canDemolish ? '' : 'disabled'} title="拆牆 (${WALL_DEMOLISH_COST}G)">
                ${ASTROLABE_ICONS.trash}<span>${WALL_DEMOLISH_COST}G</span>
              </button>`
            : ''
        }
      </div>
    `;
    document.getElementById('btn-start-wave')?.addEventListener('click', () => {
      setMode('normal');
      dispatch({ type: 'START_WAVE' });
    });
    document.getElementById('btn-move-slate')?.addEventListener('click', () => {
      setMode(interaction.mode === 'move_slate' ? 'normal' : 'move_slate');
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
    const waveChip = state.endlessMode ? `${ASTROLABE_ICONS.infinity}W${state.wave}` : `W${state.wave}`;
    panelAction.innerHTML = `
      <div class="card-title" title="${escAttr(`${waveDef.title}｜${waveDef.summaryTag}｜Space 暫停`)}">
        <span class="ui-btn-inline">${ASTROLABE_ICONS.action}<span>${waveChip}</span></span>
        <span class="ui-badge" style="color:#fb923c">${ASTROLABE_ICONS.skull}${rem}</span>
      </div>
    `;
  }
}
