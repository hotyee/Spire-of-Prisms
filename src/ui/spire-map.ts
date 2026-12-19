import {
  SPIRE_AFFIX_META,
  SPIRE_EVENTS_BY_ID,
  SPIRE_FLOORS_PER_ACT,
  computeSpireShapeAddition,
  getSelectableSpireNodeIds,
  getSpireShapeMeta,
  type GameCommand,
} from '../core/simulation';
import { renderSpireShapePreviewSvg } from './spire-shape-preview';
import type { GameState, SpireCampfireChoice, SpireNode, SpireShapeId } from '../core/types';

export interface SpireMapUiCallbacks {
  dispatch: (cmd: GameCommand) => void;
  onPeekBoard: () => void;
}

const NODE_KIND_ICON: Record<SpireNode['kind'], string> = {
  combat: '⚔️',
  elite: '💀',
  shrine: '⛰',
  shop: '🛒',
  event: '❓',
  campfire: '🔥',
  boss: '👑',
};

const NODE_KIND_TITLE: Record<SpireNode['kind'], string> = {
  combat: '普通戰鬥',
  elite: '菁英強敵',
  shrine: '地貌祭壇',
  shop: '稜鏡黑市',
  event: '星界奇遇',
  campfire: '星火營地',
  boss: '章節首領',
};

export function renderSpireMapOverlay(
  container: HTMLElement,
  state: GameState,
  peekingBoard: boolean,
  callbacks: SpireMapUiCallbacks,
): void {
  const sp = state.spire;
  if (!sp || state.phase !== 'SPIRE_MAP' || peekingBoard) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  container.classList.remove('hidden');

  // M5-E2: post-Boss board expansion choice (E4 upgrades this to shape previews)
  if (sp.pendingExpansion) {
    const tagLabel = { path: '路徑型', space: '空間型', uniform: '均勻型' } as const;
    const cardsHtml = sp.pendingExpansion.options
      .map((id) => {
        const meta = getSpireShapeMeta(id);
        const gain = computeSpireShapeAddition(sp.shapeCells, id).length;
        return `
          <button class="spire-choice-btn spire-expansion-btn" data-expansion="${id}">
            ${renderSpireShapePreviewSvg(sp.shapeCells, id)}
            <strong>${meta.name} · ${tagLabel[meta.tag]} · +${gain} 格</strong>
            <span class="muted">${meta.description}</span>
          </button>`;
      })
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>🌌 星盤擴張 · Act ${sp.act} → Act ${sp.act + 1}</h2>
        <p class="muted">選擇一種擴張方式（原有迷宮、塔與地形完整保留；選定後下一場戰鬥多一輪五選一）：</p>
        <p class="muted spire-preview-legend">■ 灰：現有星盤 ｜ ■ 金：新增區域 ｜ ■ 綠：入口 ｜ ■ 紅：出口</p>
        <div class="spire-campfire-grid spire-expansion-grid">${cardsHtml}</div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-expansion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({ type: 'CHOOSE_SPIRE_EXPANSION', shapeId: btn.dataset.expansion as SpireShapeId });
      });
    });
    return;
  }

  // If currently resolving a Campfire node, render the 3-choice Campfire card
  if (sp.pendingCampfire) {
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>🔥 星火營地 · Act ${sp.act}</h2>
        <p class="muted">在迎戰下一層強敵前，選擇一項星火整備：</p>
        <div class="spire-campfire-grid">
          <button class="spire-choice-btn" data-campfire="heal">
            <strong>❤️ 恢復生命 +6 HP</strong>
            <span class="muted">目前 ${state.hp} / ${state.maxHp} HP</span>
          </button>
          <button class="spire-choice-btn" data-campfire="upgrade_pool">
            <strong>💎 免費升級抽池</strong>
            <span class="muted">${state.poolLevel < 8 ? `抽池 Lv.${state.poolLevel} → Lv.${state.poolLevel + 1}` : '已滿級，改領 +50G'}</span>
          </button>
          <button class="spire-choice-btn" data-campfire="haste_tower">
            <strong>⚒️ 鍛造主力塔 +10% 攻速</strong>
            <span class="muted">${state.towers.length > 0 ? '永久強化場上最強寶石塔' : '尚無寶石塔，改領 +40G'}</span>
          </button>
        </div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-campfire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({
          type: 'RESOLVE_SPIRE_CAMPFIRE',
          choice: btn.dataset.campfire as SpireCampfireChoice,
        });
      });
    });
    return;
  }

  // If currently resolving a Shrine node, render the 3-choice Terraform/Slate draft modal
  if (sp.pendingShrineChoices && sp.pendingShrineChoices.length > 0) {
    const cardsHtml = sp.pendingShrineChoices
      .map(
        (card, idx) => `
          <button class="spire-choice-btn" data-shrine-idx="${idx}">
            <strong>${card.name}${(card.charges ?? 1) > 1 ? ` ×${card.charges}` : ''}</strong>
            <span class="muted">${card.description}</span>
          </button>
        `,
      )
      .join('');
    container.innerHTML = `
      <div class="spire-card spire-campfire-card">
        <h2>⛰ 地貌祭壇 · Act ${sp.act}</h2>
        <p class="muted">從以下 3 張地貌／中繼點／法則石板卡中挑選 1 張加入手牌（非戰鬥期可隨時鋪設）：</p>
        <div class="spire-campfire-grid">
          ${cardsHtml}
        </div>
      </div>
    `;
    container.querySelectorAll<HTMLButtonElement>('[data-shrine-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.dispatch({
          type: 'PICK_SPIRE_SHRINE_CARD',
          choiceIndex: Number(btn.dataset.shrineIdx),
        });
      });
    });
    return;
  }

  // If currently resolving an Astral Narrative Event, render the interactive Event modal
  if (sp.pendingEventId) {
    const ev = SPIRE_EVENTS_BY_ID[sp.pendingEventId];
    if (ev) {
      const choicesHtml = ev.choices
        .map((c, idx) => {
          const allowed = !c.canSelect || c.canSelect(state);
          return `
            <button class="spire-choice-btn" data-event-idx="${idx}" ${allowed ? '' : 'disabled'}>
              <strong>${c.label}</strong>
              <span class="muted">${c.detail}${allowed ? '' : '（條件不足）'}</span>
            </button>
          `;
        })
        .join('');
      container.innerHTML = `
        <div class="spire-card spire-campfire-card">
          <h2>${ev.icon} 星界奇遇 · ${ev.title}</h2>
          <p class="muted">${ev.description}</p>
          <div class="spire-campfire-grid">
            ${choicesHtml}
          </div>
        </div>
      `;
      container.querySelectorAll<HTMLButtonElement>('[data-event-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          callbacks.dispatch({
            type: 'RESOLVE_SPIRE_EVENT',
            choiceIndex: Number(btn.dataset.eventIdx),
          });
        });
      });
      return;
    }
  }

  const selectable = new Set(getSelectableSpireNodeIds(state));
  const visited = new Set(sp.visitedNodeIds);
  const actSizeLabel = sp.act === 1 ? '11×9' : sp.act === 2 ? '13×11' : '15×13';

  // Render floors from Top (Boss = floor 8) down to Bottom (floor 0) like Slay the Spire
  const floorsHtml: string[] = [];
  for (let f = SPIRE_FLOORS_PER_ACT - 1; f >= 0; f--) {
    const rowNodes = sp.graph.filter((n) => n.floor === f);
    const cardsHtml = rowNodes
      .map((n) => {
        const isSelectable = selectable.has(n.id);
        const isVisited = visited.has(n.id);
        const isCurrent = sp.currentNodeId === n.id;
        const affixBadges = (n.affixes ?? [])
          .map((a) => `<span class="spire-affix">${SPIRE_AFFIX_META[a].label}</span>`)
          .join('');
        const cls = [
          'spire-node',
          `spire-node-${n.kind}`,
          isSelectable ? 'spire-node-selectable' : '',
          isVisited ? 'spire-node-visited' : '',
          isCurrent ? 'spire-node-current' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const title = n.legionName ?? `${NODE_KIND_ICON[n.kind]} ${NODE_KIND_TITLE[n.kind]}`;
        return `
          <button class="${cls}" data-spire-node="${n.id}" ${isSelectable ? '' : 'disabled'}>
            <div class="spire-node-head">
              <span class="spire-node-kind">${NODE_KIND_ICON[n.kind]} ${NODE_KIND_TITLE[n.kind]}</span>
              ${isVisited ? '<span class="spire-node-done">✓</span>' : ''}
            </div>
            <div class="spire-node-title">${title}</div>
            ${affixBadges ? `<div class="spire-node-affixes">${affixBadges}</div>` : ''}
            ${n.rewardLabel ? `<div class="spire-node-reward">${n.rewardLabel}</div>` : ''}
          </button>
        `;
      })
      .join('');

    floorsHtml.push(`
      <div class="spire-floor-row" data-floor="${f}">
        <div class="spire-floor-label">F${f + 1}</div>
        <div class="spire-floor-nodes">${cardsHtml}</div>
      </div>
    `);
  }

  container.innerHTML = `
    <div class="spire-card spire-map-card">
      <div class="spire-map-header">
        <div>
          <h2>🌌 稜鏡尖塔 · Act ${sp.act} / 3 <span class="badge-proto">星盤 ${actSizeLabel}</span></h2>
          <div class="muted">已推進 ${sp.totalFloorsCleared} / 27 層 ｜ 種子 <code>${state.seed}</code> ｜ 請選擇下一層路線</div>
        </div>
        <button id="btn-spire-peek-board" class="btn-ctrl">🗺️ 檢視目前棋盤</button>
      </div>
      <div class="spire-floors-scroll">
        ${floorsHtml.join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-spire-peek-board')?.addEventListener('click', () => {
    callbacks.onPeekBoard();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-spire-node]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.dispatch({ type: 'SELECT_SPIRE_NODE', nodeId: btn.dataset.spireNode! });
    });
  });
}
