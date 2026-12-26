import { sound } from '../audio';
import { ECONOMY, GEM_SPECS } from '../core/data';
import { HEX_DIR_LABELS, hexDistance, hexEquals, hexKey, isInBounds } from '../core/hex';
import {
  canMoveSchoolFixture,
  canMoveSlate,
  canPlaceTerraformCard,
  countWalls,
  getTowerEffectiveRange,
  getTowerMaxElementSockets,
  previewCandidatePlacement,
  previewDemolishWall,
  WALL_DEMOLISH_COST,
  type GameCommand,
} from '../core/simulation';
import type { GameState, HexCoord } from '../core/types';
import type { RenderInteraction } from '../render/board-geometry';
import { getTileHoverHint } from '../render/renderer';
import { ASTROLABE_ICONS } from './icons';

export interface TouchConfirmAction {
  text: string;
  confirmLabel?: string;
  confirmClass?: string;
  onConfirm?: () => void;
  secondaryLabel?: string;
  secondaryClass?: string;
  onSecondary?: () => void;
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
        text: `${ASTROLABE_ICONS.ray}<span>60° · ${HEX_DIR_LABELS[dir]}</span>`,
        confirmLabel: `${ASTROLABE_ICONS.check}<span>鎖定</span>`,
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
      return { text: `${ASTROLABE_ICONS.warning}<span>超距</span>` };
    }
    return {
      text: `${ASTROLABE_ICONS.poison}<span>毒池</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>確認</span>`,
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
      return { text: `${ASTROLABE_ICONS.warning}<span>${prev.reason ?? '×'}</span>` };
    }
    const lenNote = prev.newPathLength !== undefined ? ` · ${prev.newPathLength}` : '';
    return {
      text: `${ASTROLABE_ICONS.slate}<span>${card.name}${lenNote}</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>鋪設</span>`,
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

  if (interaction.mode === 'move_slate') {
    if (!interaction.movingSlateFrom) {
      if (state.slates?.[hk]) {
        return {
          text: `${ASTROLABE_ICONS.slate}<span>石板</span>`,
          confirmLabel: `${ASTROLABE_ICONS.check}<span>選取</span>`,
          confirmClass: 'btn-gold',
          onConfirm: () => {
            interaction.movingSlateFrom = h;
            setMode('move_slate');
          },
        };
      }
      return { text: `${ASTROLABE_ICONS.warning}<span>點選石板</span>` };
    }
    const from = interaction.movingSlateFrom;
    if (hexEquals(h, from)) {
      return { text: `${ASTROLABE_ICONS.rotate}<span>點目標格搬移</span>` };
    }
    const prev = canMoveSlate(state, from, h);
    if (!prev.valid) {
      return { text: `${ASTROLABE_ICONS.warning}<span>${prev.reason ?? '×'}</span>` };
    }
    return {
      text: `${ASTROLABE_ICONS.rotate}<span>免費搬移石板</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>搬移</span>`,
      confirmClass: 'btn-gold',
      onConfirm: () => {
        if (dispatch({ type: 'MOVE_SLATE', from, to: h })) {
          setMode('normal');
        }
      },
    };
  }

  if (interaction.mode === 'demolish_wall') {
    const prev = previewDemolishWall(state, h);
    if (!prev.valid) {
      return { text: `${ASTROLABE_ICONS.warning}<span>${prev.reason ?? '×'}</span>` };
    }
    const delta = prev.deltaSteps >= 0 ? `+${prev.deltaSteps}` : `${prev.deltaSteps}`;
    return {
      text: `${ASTROLABE_ICONS.trash}<span>${WALL_DEMOLISH_COST}G · ${delta}</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>${WALL_DEMOLISH_COST}G</span>`,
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

  if (interaction.mode === 'move_fixture' && interaction.movingFixtureFrom) {
    const from = interaction.movingFixtureFrom;
    if (hexEquals(h, from)) {
      if (state.tiles[hk] === 'ancient_prism' && state.schoolId === 'prism_lens') {
        return {
          text: `${ASTROLABE_ICONS.prism}<span>旋轉</span>`,
          confirmLabel: `${ASTROLABE_ICONS.rotate}<span>60°</span>`,
          confirmClass: 'btn-primary',
          onConfirm: () => {
            dispatch({ type: 'ROTATE_PRISM', coord: h });
          },
        };
      }
      return { text: `${ASTROLABE_ICONS.rotate}<span>點空地搬移</span>` };
    }
    const prev = canMoveSchoolFixture(state, from, h);
    if (!prev.valid) {
      return { text: `${ASTROLABE_ICONS.warning}<span>${prev.reason ?? '×'}</span>` };
    }
    const lenNote = prev.newPathLength !== undefined ? ` · ${prev.newPathLength}` : '';
    return {
      text: `${ASTROLABE_ICONS.rotate}<span>搬移${lenNote}</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>搬移</span>`,
      confirmClass: 'btn-gold',
      onConfirm: () => {
        if (dispatch({ type: 'MOVE_SCHOOL_FIXTURE', from, to: h })) {
          setMode('normal');
        }
      },
    };
  }

  if (interaction.mode === 'socket_target' && state.selectedCandidateIndex !== null) {
    const clickedTower = state.towers.find((t) => hexEquals(t.coord, h));
    if (!clickedTower) {
      return { text: `${ASTROLABE_ICONS.warning}<span>選塔</span>` };
    }
    if (getTowerMaxElementSockets(clickedTower, state) <= 0) {
      return { text: `${ASTROLABE_ICONS.warning}<span>需 T3+ 塔</span>` };
    }
    const spec = GEM_SPECS[clickedTower.color];
    const candIdx = state.selectedCandidateIndex;
    return {
      text: `${ASTROLABE_ICONS.pool}<span>${spec.name} T${clickedTower.tier}</span>`,
      confirmLabel: `${ASTROLABE_ICONS.check}<span>鑲嵌</span>`,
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

  if (state.phase === 'PLACE_5' || state.phase === 'PREP') {
    if (state.tiles[hk] === 'mine') {
      if (state.gold >= ECONOMY.excavateMineCost) {
        return {
          text: `${ASTROLABE_ICONS.slate}<span>${ECONOMY.excavateMineCost}G → +1↻/+1色</span>`,
          confirmLabel: `${ASTROLABE_ICONS.check}<span>${ECONOMY.excavateMineCost}G</span>`,
          confirmClass: 'btn-gold',
          onConfirm: () => {
            dispatch({ type: 'EXCAVATE_MINE', coord: h });
          },
        };
      }
      return { text: `${ASTROLABE_ICONS.slate}<span>${ECONOMY.excavateMineCost}G</span>` };
    }
    if (state.tiles[hk] === 'ancient_prism') {
      if (!state.restoredPrisms.includes(hk)) {
        if (state.gold >= ECONOMY.restorePrismCost) {
          return {
            text: `${ASTROLABE_ICONS.prism}<span>${ECONOMY.restorePrismCost}G → +15%/+1</span>`,
            confirmLabel: `${ASTROLABE_ICONS.check}<span>${ECONOMY.restorePrismCost}G</span>`,
            confirmClass: 'btn-primary',
            onConfirm: () => {
              dispatch({ type: 'RESTORE_PRISM', coord: h });
            },
          };
        }
        return { text: `${ASTROLABE_ICONS.prism}<span>${ECONOMY.restorePrismCost}G</span>` };
      }
      if (state.schoolId === 'prism_lens') {
        const curDir = state.prismDirs?.[hk];
        const dirLabel = curDir !== undefined ? `${curDir * 60}°` : '+60°';
        return {
          text: `${ASTROLABE_ICONS.prism}<span>${dirLabel}</span>`,
          confirmLabel: `${ASTROLABE_ICONS.rotate}<span>60°</span>`,
          confirmClass: 'btn-primary',
          onConfirm: () => {
            dispatch({ type: 'ROTATE_PRISM', coord: h });
          },
          ...(state.spire
            ? {
                secondaryLabel: `<span>搬移</span>`,
                secondaryClass: 'btn-gold',
                onSecondary: () => {
                  interaction.movingFixtureFrom = h;
                  setMode('move_fixture');
                },
              }
            : {}),
        };
      }
      if (state.spire) {
        return {
          text: `${ASTROLABE_ICONS.prism}<span>稜鏡</span>`,
          confirmLabel: `<span>搬移</span>`,
          confirmClass: 'btn-gold',
          onConfirm: () => {
            interaction.movingFixtureFrom = h;
            setMode('move_fixture');
          },
        };
      }
    }
    if (state.tiles[hk] === 'ember_crucible' || state.tiles[hk] === 'arc_pylon') {
      const label = state.tiles[hk] === 'ember_crucible' ? '🔥 炎心爐' : '⚡ 導雷樁';
      return {
        text: `<span>${label}</span>`,
        confirmLabel: `<span>搬移</span>`,
        confirmClass: 'btn-gold',
        onConfirm: () => {
          interaction.movingFixtureFrom = h;
          setMode('move_fixture');
        },
      };
    }
    if (
      state.phase === 'PREP' &&
      state.schoolId === 'sculptor' &&
      state.slates?.[hk] &&
      !state.towers.some((t) => hexEquals(t.coord, h))
    ) {
      return {
        text: `${ASTROLABE_ICONS.slate}<span>石板</span>`,
        confirmLabel: `${ASTROLABE_ICONS.rotate}<span>搬移石板</span>`,
        confirmClass: 'btn-gold',
        onConfirm: () => {
          interaction.movingSlateFrom = h;
          setMode('move_slate');
        },
      };
    }
  }

  if (state.phase === 'PLACE_5' && state.candidates.length < 5) {
    const prev = previewCandidatePlacement(state, h);
    if (prev.valid) {
      const nextNum = state.candidates.length + 1;
      if (prev.onExistingWall) {
        return {
          text: `${ASTROLABE_ICONS.sparkles}<span>#${nextNum}</span>`,
          confirmLabel: `${ASTROLABE_ICONS.check}<span>放置</span>`,
          confirmClass: 'btn-gold',
          onConfirm: () => {
            if (dispatch({ type: 'PLACE_CANDIDATE', coord: h })) {
              dispatch({ type: 'SELECT_TOWER', towerId: null });
            }
          },
        };
      }
      const veinTag = state.terrain[hk] === 'vein' ? ' · ✦' : '';
      const deltaText =
        prev.deltaSteps > 0 ? `+${prev.deltaSteps} (+${prev.deltaSeconds.toFixed(1)}s)` : '+0';
      return {
        text: `${ASTROLABE_ICONS.dice}<span>#${nextNum} ${deltaText}${veinTag}</span>`,
        confirmLabel: `${ASTROLABE_ICONS.check}<span>放置</span>`,
        confirmClass: 'btn-primary',
        onConfirm: () => {
          if (dispatch({ type: 'PLACE_CANDIDATE', coord: h })) {
            dispatch({ type: 'SELECT_TOWER', towerId: null });
          }
        },
      };
    }
    if (prev.reason === '會封死怪物路徑！') {
      return { text: `${ASTROLABE_ICONS.warning}<span>堵死</span>` };
    }
  }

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
  const hasSecondary = Boolean(action.secondaryLabel && action.onSecondary);
  const nextKey = `${action.text}|${hasConfirm ? action.confirmLabel : ''}|${action.confirmClass ?? ''}|${hasSecondary ? action.secondaryLabel : ''}|${action.secondaryClass ?? ''}`;
  touchActionBar.classList.remove('hidden');
  if (nextKey === lastKey) return lastKey;

  touchActionBar.innerHTML = `
    <span class="touch-action-text ui-btn-inline">${action.text}</span>
    <span class="touch-action-btns">
      ${
        hasConfirm
          ? `<button id="btn-touch-confirm" class="ui-btn-inline ${action.confirmClass ?? 'btn-primary'}">${action.confirmLabel}</button>`
          : ''
      }
      ${
        hasSecondary
          ? `<button id="btn-touch-secondary" class="ui-btn-inline ${action.secondaryClass ?? 'btn-gold'}">${action.secondaryLabel}</button>`
          : ''
      }
      <button id="btn-touch-cancel" class="touch-action-cancel ui-icon-btn" aria-label="取消預覽">${ASTROLABE_ICONS.close}</button>
    </span>
  `;
  document.getElementById('btn-touch-confirm')?.addEventListener('click', () => {
    const curHex = getPendingHex();
    const act = curHex ? resolveTouchActionForHex(deps, curHex, getPendingDir()) : null;
    clearTouchPreview();
    act?.onConfirm?.();
    onFlushIfTestMode();
  });
  document.getElementById('btn-touch-secondary')?.addEventListener('click', () => {
    const curHex = getPendingHex();
    const act = curHex ? resolveTouchActionForHex(deps, curHex, getPendingDir()) : null;
    clearTouchPreview();
    act?.onSecondary?.();
    onFlushIfTestMode();
  });
  document.getElementById('btn-touch-cancel')?.addEventListener('click', () => {
    clearTouchPreview();
    onFlushIfTestMode();
  });
  return nextKey;
}
