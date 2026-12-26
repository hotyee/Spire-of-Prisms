import { sound } from '../audio';
import { hexEquals, hexKey, isInBounds } from '../core/hex';
import {
  canMoveSchoolFixture,
  canMoveSlate,
  countWalls,
  getDirectionIndexFromTowerToPixel,
  isMovableSchoolFixture,
  WALL_DEMOLISH_COST,
  type GameCommand,
} from '../core/simulation';
import type { GameState, HexCoord } from '../core/types';
import type { UserSettings } from '../platform/storage';
import {
  screenToHex,
  screenToUnit,
  type BoardTransform,
  type RenderInteraction,
} from '../render/board-geometry';
import type { TouchConfirmAction } from './touch-preview';

export interface BoardActionsDeps {
  getState: () => GameState;
  getTransform: () => BoardTransform;
  getUserSettings: () => UserSettings;
  interaction: RenderInteraction;
  getPendingTouchHex: () => HexCoord | null;
  getPendingTouchDir: () => number | null;
  setPendingTouch: (hex: HexCoord | null, dir: number | null) => void;
  clearTouchPreview: () => void;
  resolveTouchAction: (h: HexCoord, dirOverride: number | null) => TouchConfirmAction | null;
  renderTouchActionBar: () => void;
  isCompactMobileViewport: () => boolean;
  setMobileTab: (tab: 'action' | 'inspector' | 'inventory' | 'waves', expand?: boolean) => void;
  setMode: (mode: RenderInteraction['mode']) => void;
  dispatch: (cmd: GameCommand) => boolean;
  onFlushIfTestMode: () => void;
}

export function executeBoardClickAction(
  deps: BoardActionsDeps,
  h: HexCoord,
  pt: { x: number; y: number },
): void {
  const { interaction, dispatch, setMode } = deps;
  const state = deps.getState();

  if (!isInBounds(h, state.map.cols, state.map.rows)) return;
  const hk = hexKey(h);
  if (state.tiles[hk] === 'void') return;

  // Mode: Pin 60° Beam Direction (Blue)
  if (interaction.mode === 'pin_dir' && state.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === state.selectedTowerId);
    if (tower) {
      const u = screenToUnit(pt.x, pt.y, deps.getTransform());
      const dir = getDirectionIndexFromTowerToPixel(tower.coord, u.x, u.y);
      dispatch({ type: 'PIN_TOWER_DIR', towerId: tower.id, dir });
      sound.play('click');
      setMode('normal');
      return;
    }
  }

  // Mode: Pin Chokepoint Hex (Green)
  if (interaction.mode === 'pin_hex' && state.selectedTowerId !== null) {
    if (dispatch({ type: 'PIN_TOWER_HEX', towerId: state.selectedTowerId, coord: h })) {
      sound.play('click');
      setMode('normal');
    }
    return;
  }

  // Mode: Place Terraform / Checkpoint / Runic Slate card on board
  if (interaction.mode === 'terraform' && interaction.activeTerraformCardUid) {
    const cardUid = interaction.activeTerraformCardUid;
    if (dispatch({ type: 'APPLY_TERRAFORM_CARD', cardUid, coord: h })) {
      const curState = deps.getState();
      const stillInHand = curState.spire?.terraformHand.some((c) => c.uid === cardUid);
      if (!stillInHand) {
        interaction.activeTerraformCardUid = null;
        setMode('normal');
      }
    }
    return;
  }

  // Mode: Sculptor free relocation of spatial slates
  if (interaction.mode === 'move_slate') {
    if (!interaction.movingSlateFrom) {
      if (state.slates?.[hk]) {
        interaction.movingSlateFrom = h;
        sound.play('click');
      } else {
        setMode('normal');
      }
      return;
    }
    const from = interaction.movingSlateFrom;
    if (hexEquals(h, from)) {
      setMode('normal');
      return;
    }
    if (canMoveSlate(state, from, h).valid) {
      dispatch({ type: 'MOVE_SLATE', from, to: h });
      setMode('normal');
      return;
    }
    if (state.slates?.[hk]) {
      interaction.movingSlateFrom = h;
      sound.play('click');
      return;
    }
    setMode('normal');
    return;
  }

  // Mode: Demolish player-built stone wall (10G)
  if (interaction.mode === 'demolish_wall') {
    if (dispatch({ type: 'DEMOLISH_WALL', coord: h })) {
      const curState = deps.getState();
      if (curState.gold < WALL_DEMOLISH_COST || countWalls(curState) === 0) {
        setMode('normal');
      }
    }
    return;
  }

  // Mode: Pick existing tower to Socket candidate into!
  if (interaction.mode === 'socket_target' && state.selectedCandidateIndex !== null) {
    const clickedTower = state.towers.find((t) => hexEquals(t.coord, h));
    if (clickedTower) {
      dispatch({
        type: 'CONFIRM_SOCKET_TOWER',
        candidateIndex: state.selectedCandidateIndex,
        targetTowerId: clickedTower.id,
      });
      setMode('normal');
    }
    return;
  }

  // Mode: Free move of school fixtures (ember_crucible / arc_pylon / restored Spire ancient_prism)
  if (interaction.mode === 'move_fixture' && interaction.movingFixtureFrom) {
    const from = interaction.movingFixtureFrom;
    if (hexEquals(h, from)) {
      if (state.tiles[hk] === 'ancient_prism' && state.schoolId === 'prism_lens') {
        dispatch({ type: 'ROTATE_PRISM', coord: h });
        sound.play('click');
      } else {
        setMode('normal');
      }
      return;
    }
    if (canMoveSchoolFixture(state, from, h).valid) {
      dispatch({ type: 'MOVE_SCHOOL_FIXTURE', from, to: h });
      setMode('normal');
      return;
    }
    if (isMovableSchoolFixture(state, h)) {
      interaction.movingFixtureFrom = h;
      if (state.tiles[hk] === 'ancient_prism' && state.schoolId === 'prism_lens') {
        dispatch({ type: 'ROTATE_PRISM', coord: h });
      }
      sound.play('click');
      return;
    }
    setMode('normal');
    return;
  }

  // Interactive Ancient Landmarks & School Fixtures
  if (state.phase === 'PLACE_5' || state.phase === 'PREP') {
    if (state.tiles[hk] === 'mine') {
      dispatch({ type: 'EXCAVATE_MINE', coord: h });
      return;
    }
    if (state.tiles[hk] === 'ancient_prism') {
      if (!state.restoredPrisms.includes(hk)) {
        dispatch({ type: 'RESTORE_PRISM', coord: h });
        return;
      }
      if (state.schoolId === 'prism_lens') {
        dispatch({ type: 'ROTATE_PRISM', coord: h });
      }
      if (state.spire) {
        interaction.movingFixtureFrom = h;
        setMode('move_fixture');
      }
      sound.play('click');
      return;
    }
    if (isMovableSchoolFixture(state, h)) {
      interaction.movingFixtureFrom = h;
      setMode('move_fixture');
      sound.play('click');
      return;
    }
  }

  // Clicking an existing tower selects it
  const clickedTower = state.towers.find((t) => hexEquals(t.coord, h));
  if (clickedTower) {
    dispatch({ type: 'SELECT_TOWER', towerId: clickedTower.id });
    if (deps.isCompactMobileViewport()) {
      deps.setMobileTab('inspector', true);
    }
    sound.play('click');
    return;
  }

  // Plan B Sculptor: clicking a placed spatial slate during PREP starts free relocation
  if (state.phase === 'PREP' && state.schoolId === 'sculptor' && state.slates?.[hk]) {
    interaction.movingSlateFrom = h;
    setMode('move_slate');
    sound.play('click');
    return;
  }

  // Clicking an already placed candidate selects it
  const clickedCand = state.candidates.find((c) => hexEquals(c.coord, h));
  if (clickedCand) {
    dispatch({ type: 'SELECT_CANDIDATE', index: clickedCand.index });
    dispatch({ type: 'SELECT_TOWER', towerId: null });
    if (deps.isCompactMobileViewport()) {
      deps.setMobileTab('action', true);
    }
    sound.play('click');
    return;
  }

  // Otherwise during PLACE_5 with < 5 candidates, place a candidate gem!
  if (state.phase === 'PLACE_5' && state.candidates.length < 5) {
    if (dispatch({ type: 'PLACE_CANDIDATE', coord: h })) {
      dispatch({ type: 'SELECT_TOWER', towerId: null });
    }
  } else {
    dispatch({ type: 'SELECT_TOWER', towerId: null });
  }
}

export function handleBoardTouchTap(deps: BoardActionsDeps, pt: { x: number; y: number }): void {
  const { interaction, dispatch } = deps;
  const state = deps.getState();
  const transform = deps.getTransform();

  const h = screenToHex(pt.x, pt.y, transform);
  if (!isInBounds(h, state.map.cols, state.map.rows) || state.tiles[hexKey(h)] === 'void') {
    deps.clearTouchPreview();
    deps.onFlushIfTestMode();
    return;
  }

  // In normal mode, tapping an existing tower or placed candidate immediately selects it & switches dock tab
  if (interaction.mode === 'normal') {
    const clickedTower = state.towers.find((t) => hexEquals(t.coord, h));
    if (clickedTower) {
      deps.clearTouchPreview();
      dispatch({ type: 'SELECT_TOWER', towerId: clickedTower.id });
      if (deps.isCompactMobileViewport()) {
        deps.setMobileTab('inspector', true);
      }
      sound.play('click');
      return;
    }
    const clickedCand = state.candidates.find((c) => hexEquals(c.coord, h));
    if (clickedCand) {
      deps.clearTouchPreview();
      dispatch({ type: 'SELECT_CANDIDATE', index: clickedCand.index });
      dispatch({ type: 'SELECT_TOWER', towerId: null });
      if (deps.isCompactMobileViewport()) {
        deps.setMobileTab('action', true);
      }
      sound.play('click');
      return;
    }
  }

  let dirOverride: number | null = null;
  if (interaction.mode === 'pin_dir' && state.selectedTowerId !== null) {
    const tower = state.towers.find((t) => t.id === state.selectedTowerId);
    if (tower) {
      const u = screenToUnit(pt.x, pt.y, transform);
      dirOverride = getDirectionIndexFromTowerToPixel(tower.coord, u.x, u.y);
    }
  }

  const action = deps.resolveTouchAction(h, dirOverride);

  // Instant touch mode: execute immediately if actionable, otherwise show terrain info bar
  if (deps.getUserSettings().touchConfirmMode === 'instant') {
    if (action?.onConfirm) {
      deps.clearTouchPreview();
      action.onConfirm();
      return;
    }
    if (action) {
      deps.setPendingTouch(h, dirOverride);
      interaction.hoverHex = h;
      interaction.hoverDirPreview = dirOverride;
      deps.renderTouchActionBar();
      deps.onFlushIfTestMode();
      return;
    }
    deps.clearTouchPreview();
    dispatch({ type: 'SELECT_TOWER', towerId: null });
    return;
  }

  // Preview-then-Confirm mode (default): second tap on same hex confirms!
  const pendingHex = deps.getPendingTouchHex();
  if (
    pendingHex &&
    hexEquals(pendingHex, h) &&
    action?.onConfirm &&
    (interaction.mode !== 'pin_dir' || deps.getPendingTouchDir() === dirOverride)
  ) {
    deps.clearTouchPreview();
    action.onConfirm();
    return;
  }

  if (action) {
    deps.setPendingTouch(h, dirOverride);
    interaction.hoverHex = h;
    interaction.hoverDirPreview = dirOverride;
    deps.renderTouchActionBar();
    sound.play('click');
    deps.onFlushIfTestMode();
    return;
  }

  deps.clearTouchPreview();
  dispatch({ type: 'SELECT_TOWER', towerId: null });
}
