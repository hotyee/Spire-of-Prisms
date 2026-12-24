import type { GameState, GemColor } from '../core/types';

export type FtueStepId = 'pick_node' | 'place_5' | 'start_wave' | 'use_terraform';

export interface FtueStepDef {
  id: FtueStepId;
  badge: string;
  title: string;
  body: string;
}

export const COLORBLIND_SYMBOLS: Record<GemColor, string> = {
  red: '▲',
  blue: '◆',
  yellow: '●',
  green: '■',
  purple: '✦',
};

export function formatGemSymbol(color: GemColor, colorblindMode: boolean): string {
  return colorblindMode ? COLORBLIND_SYMBOLS[color] : '◆';
}

const FTUE_COPY: Record<FtueStepId, FtueStepDef> = {
  pick_node: {
    id: 'pick_node',
    badge: '引導 1/4',
    title: '挑選第 1 層路線',
    body: '每個戰鬥節點都會預覽敵軍與獎勵；點擊高亮節點進入空白星盤。',
  },
  place_5: {
    id: 'place_5',
    badge: '引導 2/4',
    title: '放滿 5 顆候選珠拉長迷宮',
    body: '先在虛線路徑上放珠折返拉長路線，最後從 5 顆中擇一建塔或鑲嵌進既有塔。',
  },
  start_wave: {
    id: 'start_wave',
    badge: '引導 3/4',
    title: '準備發動戰鬥',
    body: '點擊「開始戰鬥」迎戰敵軍；戰鬥中可隨時暫停或切換 1x / 2x / 4x 速度。',
  },
  use_terraform: {
    id: 'use_terraform',
    badge: '引導 4/4',
    title: '雕塑星盤：空間石板與中繼點',
    body: '你獲得了空間石板／中繼點！在非戰鬥期間點擊卡片即可即時預覽路徑並鋪設。',
  },
};

/**
 * Pure, deterministic resolver for the non-intrusive FTUE guide banner shown during a player's
 * first 3 cleared Spire floors (or until dismissed).
 */
export function resolveFtueStep(
  state: GameState,
  tutorialDismissed: boolean,
): FtueStepDef | null {
  if (tutorialDismissed || !state.spire) return null;
  if (state.phase === 'VICTORY' || state.phase === 'DEFEAT') return null;

  const sp = state.spire;
  const hasModal =
    sp.pendingCampfire ||
    Boolean(sp.pendingExpansion) ||
    Boolean(sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) ||
    Boolean(sp.pendingEventId) ||
    Boolean(sp.pendingSpire2EventId);
  if (hasModal) return null;

  if (state.phase === 'SPIRE_MAP' && sp.totalFloorsCleared === 0) {
    return FTUE_COPY.pick_node;
  }

  // Show terraform hint as soon as the player holds a terraform card early on
  if (
    sp.terraformHand.length > 0 &&
    sp.totalFloorsCleared > 0 &&
    sp.totalFloorsCleared < 5 &&
    (state.phase === 'SPIRE_MAP' || state.phase === 'PREP')
  ) {
    return FTUE_COPY.use_terraform;
  }

  if (sp.totalFloorsCleared >= 3) return null;

  if (state.phase === 'PLACE_5') {
    return FTUE_COPY.place_5;
  }
  if (state.phase === 'PREP') {
    return FTUE_COPY.start_wave;
  }
  return null;
}

export function renderFtueGuide(
  container: HTMLElement,
  step: FtueStepDef | null,
  onDismiss: () => void,
): void {
  if (!step) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }
  container.classList.remove('hidden');
  container.innerHTML = `
    <div class="ftue-inner">
      <div class="ftue-copy">
        <span class="ftue-badge">${step.badge}</span>
        <strong>${step.title}</strong>
        <span class="ftue-body">${step.body}</span>
      </div>
      <button id="btn-ftue-dismiss" class="ftue-dismiss" title="之後可在遊戲設定重新開啟">不再顯示</button>
    </div>
  `;
  container.querySelector('#btn-ftue-dismiss')?.addEventListener('click', onDismiss);
}
