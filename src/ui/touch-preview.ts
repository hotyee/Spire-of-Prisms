import { sound } from '../audio';
import { ECONOMY, GEM_SPECS } from '../core/data';
import { HEX_DIR_LABELS, hexDistance, hexEquals, hexKey, isInBounds } from '../core/hex';
import {
  canPlaceTerraformCard,
  countWalls,
  getTowerEffectiveRange,
  previewCandidatePlacement,
  previewDemolishWall,
  previewSculptorWall,
  WALL_DEMOLISH_COST,
  type GameCommand,
} from '../core/simulation';
import type { GameState, HexCoord } from '../core/types';
import type { RenderInteraction } from '../render/canvas2d';
import { getTileHoverHint } from '../render/renderer';

export interface TouchConfirmAction {
  text: string;
  confirmLabel?: string;
  confirmClass?: string;
  onConfirm?: () => void;
}

export interface ResolveTouchActionDeps {
  getState: () => GameState;
  interaction: RenderInteraction;
  dispatch: (cmd: GameCommand) => boolean;
  setMode: (mode: RenderInteraction['mode']) => void;
}

export interface TouchActionBarDeps extends ResolveTouchActionDeps {
  touchActionBar: HTMLElement;
  isVisible: boolean;
  getPendingHex: () => HexCoord | null;
  getPendingDir: () => number | null;
  lastKey: string;
  clearTouchPreview: () => void;
  onFlushIfTestMode: () => void;
}

export function resolveTouchActionForHex(
  deps: ResolveTouchActionDeps,
  h: HexCoord,
  dirOverride: number | null,
): TouchConfirmAction | null {
  const { interaction, dispatch, setMode } = deps;
  const state = deps.getState();

  if (!isInBounds(h, state.map.cols, state.map.rows)) return null;
  const hk = hexKey(h);
  if (state.tiles[hk] === 'void') return null;

  if (interaction.mode === 'pin_dir' && state.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === state.selectedTowerId);
    const dir = dirOverride ?? interaction.hoverDirPreview;
    if (tower && dir !== null) {
      return {
        text: `🎯 藍塔鎖定 ${HEX_DIR_LABELS[dir]} 射線方向`,
        confirmLabel: '✓ 鎖定方向',
        confirmClass: 'btn-primary',
        onConfirm: () => {
          dispatch({ type: 'PIN_TOWER_DIR', towerId: tower.id, dir });
          sound.play('click');
          setMode('normal');
        },
      };
    }
    return null;
  }

  if (interaction.mode === 'pin_hex' && state.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === state.selectedTowerId);
    if (!tower) return null;
    const inRange = hexDistance(tower.coord, h) <= getTowerEffectiveRange(tower, state);
    if (!inRange) {
      return { text: '⛔ 超出綠塔射程，請點選射程內格位' };
    }
    return {
      text: '🎯 綠塔毒池將釘選於此格',
      confirmLabel: '✓ 確認釘選',
      confirmClass: 'btn-primary',
      onConfirm: () => {
        if (dispatch({ type: 'PIN_TOWER_HEX', towerId: tower.id, coord: h })) {
          sound.play('click');
          setMode('normal');
        }
      },
    };
  }

  if (interaction.mode === 'terraform' && interaction.activeTerraformCardUid) {
    const cardUid = interaction.activeTerraformCardUid;
    const card = state.spire?.terraformHand.find((c) => c.uid === cardUid);
    if (!card) return null;
    const prev = canPlaceTerraformCard(state, cardUid, h);
    if (!prev.valid) {
      return { text: `⛔ ${prev.reason ?? '此格無法鋪設這張卡'}` };
    }
    const lenNote =
      prev.newPathLength !== undefined ? ` · 新路徑 ${prev.newPathLength} 格` : '';
    return {
      text: `${card.badge} 鋪設「${card.name}」${lenNote}`,
      confirmLabel: '✓ 確認鋪設',
      confirmClass: 'btn-gold',
      onConfirm: () => {
        if (dispatch({ type: 'APPLY_TERRAFORM_CARD', cardUid, coord: h })) {
          const curState = deps.getState();
          const stillInHand = curState.spire?.terraformHand.some((c) => c.uid === cardUid);
          if (!stillInHand) {
            interaction.activeTerraformCardUid = null;
            setMode('normal');
          }
        }
      },
    };
  }

  if (interaction.mode === 'place_wall') {
    const prev = previewSculptorWall(state, h);
    if (!prev.valid) {
      return { text: `⛔ ${prev.reason ?? '無法於此格建立石牆'}` };
    }
    const rem = state.spire?.sculptorWallsRemaining ?? 0;
    return {
      text: `🧱 建立免費石牆（剩 ${rem}）· 路徑 ${prev.deltaSteps >= 0 ? `+${prev.deltaSteps}` : prev.deltaSteps} 格`,
      confirmLabel: '✓ 確認建牆',
      confirmClass: 'btn-gold',
      onConfirm: () => {
        if (dispatch({ type: 'PLACE_SCULPTOR_WALL', coord: h })) {
          const curState = deps.getState();
          if ((curState.spire?.sculptorWallsRemaining ?? 0) <= 0) {
            setMode('normal');
          }
        }
      },
    };
  }

  if (interaction.mode === 'demolish_wall') {
    const prev = previewDemolishWall(state, h);
    if (!prev.valid) {
      return { text: `⛔ ${prev.reason ?? '僅可拆除玩家建造的石牆'}` };
    }
    return {
      text: `⛏️ 拆除此石牆 (${WALL_DEMOLISH_COST}G) · 路徑 ${prev.deltaSteps >= 0 ? `+${prev.deltaSteps}` : prev.deltaSteps} 格`,
      confirmLabel: `✓ 拆除 (${WALL_DEMOLISH_COST}G)`,
      confirmClass: 'btn-gold',
      onConfirm: () => {
        if (dispatch({ type: 'DEMOLISH_WALL', coord: h })) {
          const curState = deps.getState();
          if (curState.gold < WALL_DEMOLISH_COST || countWalls(curState) === 0) {
            setMode('normal');
          }
        }
      },
    };
  }

  if (interaction.mode === 'socket_target' && state.selectedCandidateIndex !== null) {
    const clickedTower = state.towers.find((t) => hexEquals(t.coord, h));
    if (!clickedTower) {
      return { text: '⛔ 請點擊地圖上既有寶石塔進行鑲嵌' };
    }
    const spec = GEM_SPECS[clickedTower.color];
    const candIdx = state.selectedCandidateIndex;
    return {
      text: `💎 鑲嵌至 ${spec.name} T${clickedTower.tier}`,
      confirmLabel: '✓ 確認鑲嵌',
      confirmClass: 'btn-socket',
      onConfirm: () => {
        dispatch({
          type: 'CONFIRM_SOCKET_TOWER',
          candidateIndex: candIdx,
          targetTowerId: clickedTower.id,
        });
        setMode('normal');
      },
    };
  }

  // Normal mode: Interactive Ancient Landmarks
  if (state.phase === 'PLACE_5' || state.phase === 'PREP') {
    if (state.tiles[hk] === 'mine') {
      if (state.gold >= ECONOMY.excavateMineCost) {
        return {
          text: `⛏ 封印晶礦 (${ECONOMY.excavateMineCost}G) → 靈脈 +1重抽 +1變色`,
          confirmLabel: `⛏ 開採 (${ECONOMY.excavateMineCost}G)`,
          confirmClass: 'btn-gold',
          onConfirm: () => {
            dispatch({ type: 'EXCAVATE_MINE', coord: h });
          },
        };
      }
      return { text: `⛏ 封印晶礦（需 ${ECONOMY.excavateMineCost}G 可開採 → 靈脈 +1重抽 +1變色）` };
    }
    if (state.tiles[hk] === 'ancient_prism') {
      if (!state.restoredPrisms.includes(hk)) {
        if (state.gold >= ECONOMY.restorePrismCost) {
          return {
            text: `◇ 古代稜鏡 (${ECONOMY.restorePrismCost}G) → 2格 +15%傷/+1射程`,
            confirmLabel: `◇ 修復 (${ECONOMY.restorePrismCost}G)`,
            confirmClass: 'btn-primary',
            onConfirm: () => {
              dispatch({ type: 'RESTORE_PRISM', coord: h });
            },
          };
        }
        return { text: `◇ 古代稜鏡（需 ${ECONOMY.restorePrismCost}G 可修復 → 2格 +15%傷/+1射程）` };
      }
      if (state.schoolId === 'prism_lens') {
        const curDir = state.prismDirs?.[hk];
        const dirLabel = curDir !== undefined ? `${curDir * 60}°` : '自動順轉 +60°';
        return {
          text: `🔷 折光稜鏡（出射：${dirLabel}）`,
          confirmLabel: '↻ 旋轉方向（免費）',
          confirmClass: 'btn-primary',
          onConfirm: () => {
            dispatch({ type: 'ROTATE_PRISM', coord: h });
          },
        };
      }
    }
  }

  // Normal mode: Placing 5 candidate gems during PLACE_5
  if (state.phase === 'PLACE_5' && state.candidates.length < 5) {
    const prev = previewCandidatePlacement(state, h);
    if (prev.valid) {
      const nextNum = state.candidates.length + 1;
      if (prev.onExistingWall) {
        return {
          text: `💎 點石成寶（重抽成候選 #${nextNum}）`,
          confirmLabel: '✓ 放置',
          confirmClass: 'btn-gold',
          onConfirm: () => {
            if (dispatch({ type: 'PLACE_CANDIDATE', coord: h })) {
              dispatch({ type: 'SELECT_TOWER', towerId: null });
            }
          },
        };
      }
      const veinTag = state.terrain[hk] === 'vein' ? ' · ✨靈脈' : '';
      const deltaText =
        prev.deltaSteps > 0 ? `+${prev.deltaSteps}格 (+${prev.deltaSeconds.toFixed(1)}s)` : '+0格';
      return {
        text: `🎲 預覽 #${nextNum}：${deltaText}${veinTag}`,
        confirmLabel: '✓ 放置',
        confirmClass: 'btn-primary',
        onConfirm: () => {
          if (dispatch({ type: 'PLACE_CANDIDATE', coord: h })) {
            dispatch({ type: 'SELECT_TOWER', towerId: null });
          }
        },
      };
    }
    if (prev.reason === '會封死怪物路徑！') {
      return { text: '⛔ 此格會封死怪物路徑，無法放置' };
    }
  }

  // Pure informational terrain/landmark tooltip (chasm, lava, mire, ice_slide, warp, restored prism)
  const hint = getTileHoverHint(state, h);
  if (hint) {
    return { text: hint.label };
  }
  return null;
}

export function renderTouchActionBarView(deps: TouchActionBarDeps): string {
  const {
    touchActionBar,
    isVisible,
    getPendingHex,
    getPendingDir,
    lastKey,
    clearTouchPreview,
    onFlushIfTestMode,
  } = deps;

  const pendingHex = getPendingHex();
  if (!pendingHex || !isVisible) {
    if (!touchActionBar.classList.contains('hidden')) {
      touchActionBar.classList.add('hidden');
      touchActionBar.innerHTML = '';
      return '';
    }
    return lastKey;
  }

  const action = resolveTouchActionForHex(deps, pendingHex, getPendingDir());
  if (!action) {
    clearTouchPreview();
    return '';
  }

  const hasConfirm = Boolean(action.confirmLabel && action.onConfirm);
  const nextKey = `${action.text}|${hasConfirm ? action.confirmLabel : ''}|${action.confirmClass ?? ''}`;
  touchActionBar.classList.remove('hidden');
  if (nextKey === lastKey) return lastKey;

  touchActionBar.innerHTML = `
    <span class="touch-action-text">${action.text}</span>
    <span class="touch-action-btns">
      ${
        hasConfirm
          ? `<button id="btn-touch-confirm" class="${action.confirmClass ?? 'btn-primary'}">${action.confirmLabel}</button>`
          : ''
      }
      <button id="btn-touch-cancel" class="touch-action-cancel" aria-label="取消預覽">✕</button>
    </span>
  `;
  document.getElementById('btn-touch-confirm')?.addEventListener('click', () => {
    const curHex = getPendingHex();
    const act = curHex ? resolveTouchActionForHex(deps, curHex, getPendingDir()) : null;
    clearTouchPreview();
    act?.onConfirm?.();
    onFlushIfTestMode();
  });
  document.getElementById('btn-touch-cancel')?.addEventListener('click', () => {
    clearTouchPreview();
    onFlushIfTestMode();
  });
  return nextKey;
}
